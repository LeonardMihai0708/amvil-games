import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  TicketService,
  decryptGameBundle,
  encryptGameBundle,
  validateGameBundle,
} from '../src/security/index.mjs';

test('AES-256-GCM vault roundtrip and tamper rejection', () => {
  const key = randomBytes(32).toString('hex');
  const sample = {
    id: 'secret-test',
    title: 'Secret Test Game',
    category: 'arcade',
    accent: 'cyan',
    description: 'Joc protejat de test',
    controls: 'Space',
    html: '<canvas id="c"></canvas>',
    css: 'canvas{background:#000}',
    js: 'console.log("ok");',
  };

  const encrypted = encryptGameBundle(sample, key);
  const decrypted = decryptGameBundle(encrypted, key, 'secret-test');
  assert.equal(decrypted.id, 'secret-test');
  assert.equal(decrypted.js, sample.js);

  // Modifică un octet din ciphertext -> AuthTag invalid
  const tampered = Buffer.from(encrypted);
  tampered[tampered.length - 1] ^= 0xff;
  assert.throws(() => decryptGameBundle(tampered, key, 'secret-test'));

  // ID greșit -> AAD mismatch
  assert.throws(() => decryptGameBundle(encrypted, key, 'other-id'));

  // Cheie invalidă
  assert.throws(() => encryptGameBundle(sample, 'short-key'));
});

test('TicketService enforces signed sessions and single-use playback tickets', async () => {
  const svc = new TicketService({
    secret: 'unit-test-super-secret-value-1234',
    ticketTtlMs: 250,
  });

  const { sid, cookieValue } = svc.createSignedSession();
  assert.equal(svc.readVerifiedSession(`games_sid=${cookieValue}`, 'games_sid'), sid);
  assert.equal(svc.readVerifiedSession(`games_sid=${sid}.tampered`, 'games_sid'), null);

  const { ticket } = svc.mintPlaybackTicket({
    gameId: 'neon-snake',
    sid,
    userAgent: 'TestAgent/1.0',
  });

  // Agent diferit -> respins (fără a consuma ticket-ul valid al userului real? Testăm explicit)
  const wrongUa = svc.consumePlaybackTicket(ticket, { userAgent: 'Curl/8.0' });
  assert.equal(wrongUa.ok, false);
  assert.equal(wrongUa.reason, 'client_mismatch');

  // Consum valid o singură dată
  const first = svc.consumePlaybackTicket(ticket, { userAgent: 'TestAgent/1.0' });
  assert.deepEqual(first, { ok: true, gameId: 'neon-snake' });

  // Replay imediat -> respins
  const replay = svc.consumePlaybackTicket(ticket, { userAgent: 'TestAgent/1.0' });
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, 'already_consumed');

  // Expirare TTL
  const { ticket: expTicket } = svc.mintPlaybackTicket({
    gameId: 'neon-snake',
    sid,
    userAgent: 'TestAgent/1.0',
  });
  await new Promise((r) => setTimeout(r, 300));
  const expired = svc.consumePlaybackTicket(expTicket, { userAgent: 'TestAgent/1.0' });
  assert.equal(expired.ok, false);
  assert.equal(expired.reason, 'expired');
});

test('All games-demo bundles have valid schema, syntax, and zero unsafe sinks', async () => {
  const demoDir = join(process.cwd(), 'games-demo');
  const files = (await readdir(demoDir)).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 6);

  for (const file of files) {
    const raw = await readFile(join(demoDir, file), 'utf8');
    const bundle = validateGameBundle(JSON.parse(raw));

    // Verifică sintaxa JS fără execuție
    assert.doesNotThrow(() => new Function(bundle.js), `${file} has syntax error`);

    // Compatibilitate CSP Trusted Types & sandbox fără allow-same-origin
    assert.equal(/\binnerHTML\b|\bouterHTML\b|\bdocument\.write\b|\beval\(/.test(bundle.js), false, `${file} uses unsafe sink`);
    assert.equal(/\blocalStorage\b|\bsessionStorage\b/.test(bundle.js), false, `${file} accesses storage blocked in opaque sandbox`);
  }
});
