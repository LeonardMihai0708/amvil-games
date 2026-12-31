import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { normalizeBasePath, resolveConfig } from './config.mjs';
import {
  applyAssetHeaders,
  applyGameFrameHeaders,
  applyPortalHeaders,
  checkFetchMetadata,
  generateNonce,
  isHttpsRequest,
  isSameHostOrigin,
} from './security/headers.mjs';
import { RateLimiter } from './security/rate-limit.mjs';
import { TicketService } from './security/tickets.mjs';
import { renderPlayerFrameHtml } from './templates/player-frame.mjs';
import { renderPortalHtml } from './templates/portal-html.mjs';
import { GamesVault } from './vault/games-vault.mjs';

export * from './security/index.mjs';
export { GamesVault } from './vault/games-vault.mjs';
export { resolveConfig, loadDotEnv, normalizeBasePath } from './config.mjs';

const STATIC_ALLOWLIST = new Map([
  ['/assets/portal.css', { file: 'portal.css', type: 'text/css; charset=utf-8' }],
  [
    '/assets/portal.js',
    { file: 'portal.js', type: 'application/javascript; charset=utf-8' },
  ],
]);

/**
 * Extrage IP-ul clientului pentru rate limiting.
 * @param {import('node:http').IncomingMessage} req
 * @param {boolean} trustProxy
 * @returns {string}
 */
function getClientIp(req, trustProxy) {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

/**
 * Construiește antetul Set-Cookie securizat pentru cookie-ul de sesiune.
 * Folosește prefixul __Host- peste HTTPS când basePath este gol.
 * @param {string} cookieName
 * @param {string} value
 * @param {string} pathAttr
 * @param {boolean} isHttps
 */
function buildSessionSetCookie(cookieName, value, pathAttr, isHttps) {
  const attrs = [
    `${cookieName}=${value}`,
    `Path=${pathAttr || '/'}`,
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=86400',
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

/**
 * Trimite un răspuns JSON cu antete de securitate.
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} data
 */
function sendJson(res, status, data) {
  res.statusCode = status;
  applyAssetHeaders(res, 'application/json; charset=utf-8', {
    cacheControl: 'no-store',
  });
  res.end(JSON.stringify(data));
}

/**
 * Trimite un răspuns text simplificat fără scurgeri de informații.
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string} message
 */
function sendText(res, status, message) {
  res.statusCode = status;
  applyAssetHeaders(res, 'text/plain; charset=utf-8', {
    cacheControl: 'no-store',
  });
  res.end(message);
}

/**
 * Creează modulul reutilizabil de jocuri (handler HTTP compatibil cu node:http și Express).
 * @param {Record<string, unknown>} [options]
 */
export function createGamesModule(options = {}) {
  const config = resolveConfig(options);
  const vault = new GamesVault({
    demoDir: config.demoDir,
    vaultDir: config.vaultDir,
    vaultKey: config.vaultKey,
    includeDemoGames: config.includeDemoGames,
  });
  const tickets = new TicketService({
    secret: config.ticketSecret,
    ticketTtlMs: config.ticketTtlMs,
  });
  const sessionLimiter = new RateLimiter({
    windowMs: 60_000,
    maxRequests: Number(options.maxLaunchesPerMin ?? 45),
  });

  if (tickets.isEphemeralSecret && process.env.NODE_ENV === 'production') {
    console.warn(
      '[FrivVault] Atenție: GAMES_TICKET_SECRET nu este setat; se folosește un secret efemer.'
    );
  }

  const ready = vault.reload();

  /**
   * Handler HTTP standard (req, res, next).
   * @param {import('node:http').IncomingMessage & { baseUrl?: string }} req
   * @param {import('node:http').ServerResponse} res
   * @param {() => void} [next]
   */
  async function gamesHandler(req, res, next) {
    try {
      await ready;

      let parsedUrl;
      try {
        parsedUrl = new URL(req.url || '/', 'http://localhost');
      } catch {
        return sendText(res, 400, 'URL invalid.');
      }

      const mountBase = normalizeBasePath(
        typeof req.baseUrl === 'string' && req.baseUrl ? req.baseUrl : config.basePath
      );
      let routePath = parsedUrl.pathname;

      // Dacă rulează direct pe node:http cu basePath configurat, eliminăm prefixul
      if (!req.baseUrl && mountBase) {
        if (routePath === mountBase) {
          routePath = '/';
        } else if (routePath.startsWith(`${mountBase}/`)) {
          routePath = routePath.slice(mountBase.length) || '/';
        } else {
          if (typeof next === 'function') return next();
          return sendText(res, 404, 'Resursă inexistentă.');
        }
      }

      const isHttps = isHttpsRequest(req, config.trustProxy);
      const cookieName =
        isHttps && mountBase === '' ? '__Host-games_sid' : 'games_sid';
      const cookiePath = mountBase || '/';

      const ensureSessionCookie = () => {
        const existingSid = tickets.readVerifiedSession(
          req.headers.cookie,
          cookieName
        );
        if (existingSid) return existingSid;
        const { sid, cookieValue } = tickets.createSignedSession();
        res.setHeader(
          'Set-Cookie',
          buildSessionSetCookie(cookieName, cookieValue, cookiePath, isHttps)
        );
        return sid;
      };

      // Blocare explicită a oricărei tentative de acces direct la surse/vault
      if (
        routePath.startsWith('/vault') ||
        routePath.startsWith('/games-demo') ||
        routePath.startsWith('/src') ||
        routePath === '/.env' ||
        routePath.startsWith('/.env.')
      ) {
        return sendText(res, 403, 'Acces interzis la fișierele protejate.');
      }

      // 1. Pagina principală a portalului
      if (req.method === 'GET' && (routePath === '/' || routePath === '')) {
        ensureSessionCookie();
        const nonce = generateNonce();
        const catalog = vault.listCatalog();
        const vaultCount = catalog.filter(
          (g) => g.protectedSource === 'encrypted-vault'
        ).length;
        applyPortalHeaders(res, {
          nonce,
          reportPath: `${mountBase}/api/csp-report`,
          isHttps,
        });
        res.statusCode = 200;
        return res.end(
          renderPortalHtml({
            nonce,
            basePath: mountBase,
            totalGames: catalog.length,
            vaultCount,
          })
        );
      }

      // 2. Asset-uri strict allowlisted pentru interfața portalului
      if (req.method === 'GET' && STATIC_ALLOWLIST.has(routePath)) {
        const asset = STATIC_ALLOWLIST.get(routePath);
        const safePublicDir = resolve(config.publicDir);
        const assetPath = resolve(join(safePublicDir, asset.file));
        if (!assetPath.startsWith(safePublicDir)) {
          return sendText(res, 403, 'Acces interzis.');
        }
        const content = await readFile(assetPath, 'utf8');
        res.statusCode = 200;
        applyAssetHeaders(res, asset.type, {
          cacheControl: 'public, max-age=300',
        });
        return res.end(content);
      }

      // 3. Catalog JSON (exclusiv metadate, fără codul jocurilor)
      if (req.method === 'GET' && routePath === '/api/games') {
        if (
          !checkFetchMetadata(req, res, {
            allowedSites: ['same-origin', 'none'],
          })
        ) {
          return sendJson(res, 403, { error: 'Cerere cross-site blocată.' });
        }
        ensureSessionCookie();
        const q = (parsedUrl.searchParams.get('q') ?? '').trim().toLowerCase();
        const category = (
          parsedUrl.searchParams.get('category') ?? 'all'
        ).toLowerCase();

        const games = vault.listCatalog().filter((g) => {
          const catMatch = category === 'all' || g.category === category;
          const qMatch =
            !q ||
            String(g.title).toLowerCase().includes(q) ||
            String(g.description).toLowerCase().includes(q) ||
            String(g.category).toLowerCase().includes(q);
          return catMatch && qMatch;
        });

        return sendJson(res, 200, { games });
      }

      // 4. Emitere ticket de unică folosință pentru lansarea jocului
      const sessionMatch = routePath.match(/^\/api\/games\/([a-z0-9-]+)\/session$/);
      if (req.method === 'POST' && sessionMatch) {
        if (
          !checkFetchMetadata(req, res, { allowedSites: ['same-origin'] }) ||
          !isSameHostOrigin(req)
        ) {
          return sendJson(res, 403, { error: 'Origine neautorizată.' });
        }

        const sid = tickets.readVerifiedSession(req.headers.cookie, cookieName);
        if (!sid) {
          return sendJson(res, 401, {
            error: 'Sesiune lipsă sau expirată. Reîncarcă pagina portalului.',
          });
        }

        const clientKey = `${sid}:${getClientIp(req, config.trustProxy)}`;
        const limit = sessionLimiter.check(clientKey);
        if (!limit.allowed) {
          res.setHeader('Retry-After', String(limit.retryAfterSec));
          return sendJson(res, 429, {
            error: 'Prea multe lansări rapide. Încearcă din nou în câteva secunde.',
          });
        }

        const gameId = sessionMatch[1];
        if (!vault.hasGame(gameId)) {
          return sendJson(res, 404, { error: 'Jocul nu a fost găsit.' });
        }

        const userAgent = String(req.headers['user-agent'] ?? '');
        const { ticket, expiresAt } = tickets.mintPlaybackTicket({
          gameId,
          sid,
          userAgent,
        });

        return sendJson(res, 200, {
          playUrl: `${mountBase}/play/${ticket}`,
          expiresAt,
          ttlMs: config.ticketTtlMs,
        });
      }

      // 5. Redare protejată în iframe izolat (consumă atomic ticket-ul)
      const playMatch = routePath.match(/^\/play\/([A-Za-z0-9_.-]+)$/);
      if (req.method === 'GET' && playMatch) {
        if (
          !checkFetchMetadata(req, res, {
            allowedSites: ['same-origin'],
            requiredDest: 'iframe',
          })
        ) {
          return sendText(
            res,
            403,
            'Acces direct blocat: jocurile pot fi redate exclusiv în playerul portalului.'
          );
        }

        const ticket = playMatch[1];
        const userAgent = String(req.headers['user-agent'] ?? '');
        const verification = tickets.consumePlaybackTicket(ticket, {
          userAgent,
        });
        if (!verification.ok) {
          return sendText(
            res,
            403,
            'Sesiune de joc expirată, deja utilizată sau neautorizată.'
          );
        }

        const bundle = await vault.loadPlayableGame(verification.gameId);
        const nonce = generateNonce();
        applyGameFrameHeaders(res, { nonce, isHttps });
        res.statusCode = 200;
        return res.end(renderPlayerFrameHtml(bundle, nonce));
      }

      // 6. Endpoint colectare rapoarte CSP (fără stocare PII)
      if (req.method === 'POST' && routePath === '/api/csp-report') {
        req.resume();
        res.statusCode = 204;
        return res.end();
      }

      if (typeof next === 'function') return next();
      return sendText(res, 404, 'Pagina nu există.');
    } catch (err) {
      console.error('[FrivVault] Eroare internă:', err);
      if (!res.headersSent) {
        return sendText(res, 500, 'Eroare internă de server.');
      }
      res.end();
    }
  }

  gamesHandler.vault = vault;
  gamesHandler.tickets = tickets;
  gamesHandler.ready = ready;
  gamesHandler.config = config;

  return gamesHandler;
}
