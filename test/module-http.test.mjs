import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGamesModule, encryptGameBundle } from '../src/index.mjs';

async function startTestServer(options = {}) {
  const mod = createGamesModule(options);
  await mod.ready;
  const server = createServer((req, res) => mod(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}${options.basePath || ''}`;
  return { server, baseUrl, mod };
}

test('HTTP security flow: blocks static access, requires session, protects /play/:ticket', async () => {
  const tempVault = await mkdtemp(join(tmpdir(), 'friv-vault-'));
  const vaultKey = randomBytes(32).toString('hex');
  const encrypted = encryptGameBundle(
    {
      id: 'vault-exclusive',
      title: 'Vault Exclusive',
      category: 'arcade',
      accent: 'cyan',
      description: 'Joc privat criptat în vault',
      controls: 'Space',
      html: '<div id="v">Ready</div>',
      css: '',
      js: 'document.getElementById("v").textContent = "Playing Vault";',
    },
    vaultKey
  );
  await writeFile(join(tempVault, 'vault-exclusive.game.enc'), encrypted);

  const { server, baseUrl } = await startTestServer({
    vaultDir: tempVault,
    vaultKey,
    ticketSecret: 'http-test-secret-0123456789abcdef',
  });

  try {
    // 1. Portal root setează cookie HttpOnly și antete CSP stricte
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    assert.match(rootRes.headers.get('content-security-policy') || '', /require-trusted-types-for 'script'/);
    assert.equal(rootRes.headers.get('x-frame-options'), 'DENY');
    const setCookie = rootRes.headers.get('set-cookie') || '';
    assert.match(setCookie, /games_sid=/);
    assert.match(setCookie, /HttpOnly/i);
    const cookiePair = setCookie.split(';')[0];

    // 2. Probing direct spre fișierele interne / vault -> 403
    for (const badPath of [
      '/vault/vault-exclusive.game.enc',
      '/games-demo/neon-snake.json',
      '/src/server.mjs',
      '/.env',
    ]) {
      const probe = await fetch(`${baseUrl}${badPath}`);
      assert.equal(probe.status, 403, `${badPath} must return 403`);
    }

    // 3. /api/games returnează doar metadate (inclusiv jocul din vault), fără cod js/html
    const catRes = await fetch(`${baseUrl}/api/games`, {
      headers: { Cookie: cookiePair, 'Sec-Fetch-Site': 'same-origin' },
    });
    assert.equal(catRes.status, 200);
    const catBody = await catRes.json();
    const vaultEntry = catBody.games.find((g) => g.id === 'vault-exclusive');
    assert.ok(vaultEntry);
    assert.equal(vaultEntry.protectedSource, 'encrypted-vault');
    assert.equal(vaultEntry.js, undefined);
    assert.equal(vaultEntry.html, undefined);

    // 4. POST session fără cookie -> 401
    const noCookieSess = await fetch(`${baseUrl}/api/games/vault-exclusive/session`, {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'same-origin', Origin: baseUrl },
    });
    assert.equal(noCookieSess.status, 401);

    // 5. POST session cross-site -> 403
    const crossSiteSess = await fetch(`${baseUrl}/api/games/vault-exclusive/session`, {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        'Sec-Fetch-Site': 'cross-site',
        Origin: 'https://evil.example',
      },
    });
    assert.equal(crossSiteSess.status, 403);

    // 6. POST session valid -> ticket
    const sessRes = await fetch(`${baseUrl}/api/games/vault-exclusive/session`, {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        'Sec-Fetch-Site': 'same-origin',
        Origin: baseUrl,
        'User-Agent': 'NodeTestBrowser',
      },
    });
    assert.equal(sessRes.status, 200);
    const { playUrl } = await sessRes.json();
    assert.ok(playUrl.startsWith('/play/'));

    // 7. Deschiderea directă în tab (Sec-Fetch-Dest: document) este blocată cu 403
    const directTab = await fetch(`${baseUrl}${playUrl}`, {
      headers: {
        'Sec-Fetch-Site': 'same-origin',
        'Sec-Fetch-Dest': 'document',
        'User-Agent': 'NodeTestBrowser',
      },
    });
    assert.equal(directTab.status, 403);

    // 8. Redarea din iframe (Sec-Fetch-Dest: iframe) reușește și decriptează jocul din vault
    const iframePlay = await fetch(`${baseUrl}${playUrl}`, {
      headers: {
        'Sec-Fetch-Site': 'same-origin',
        'Sec-Fetch-Dest': 'iframe',
        'User-Agent': 'NodeTestBrowser',
      },
    });
    assert.equal(iframePlay.status, 200);
    assert.equal(iframePlay.headers.get('content-disposition'), 'inline');
    assert.match(iframePlay.headers.get('content-security-policy') || '', /connect-src 'none'/);
    assert.equal(iframePlay.headers.get('x-frame-options'), 'SAMEORIGIN');
    const frameHtml = await iframePlay.text();
    assert.match(frameHtml, /Playing Vault/);

    // 9. Refolosirea aceluiași link /play/:ticket -> 403
    const replayPlay = await fetch(`${baseUrl}${playUrl}`, {
      headers: {
        'Sec-Fetch-Site': 'same-origin',
        'Sec-Fetch-Dest': 'iframe',
        'User-Agent': 'NodeTestBrowser',
      },
    });
    assert.equal(replayPlay.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(tempVault, { recursive: true, force: true });
  }
});

test('Supports mounting under a custom basePath (modul integrabil)', async () => {
  const { server, baseUrl } = await startTestServer({
    basePath: '/arcade',
    ticketSecret: 'mounted-secret-0123456789abcdef',
  });
  try {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /content="\/arcade"/);
    assert.match(html, /\/arcade\/assets\/portal\.js/);

    const rootOutside = await fetch(baseUrl.replace('/arcade', '/'));
    assert.equal(rootOutside.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
