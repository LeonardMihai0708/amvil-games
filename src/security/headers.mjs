import { randomBytes } from 'node:crypto';

/**
 * Generează un nonce criptografic per-cerere pentru CSP.
 * @returns {string}
 */
export function generateNonce() {
  return randomBytes(16).toString('base64');
}

/**
 * Detectează dacă cererea provine printr-o conexiune HTTPS (inclusiv behind proxy dacă trustProxy=true).
 * @param {import('node:http').IncomingMessage} req
 * @param {boolean} trustProxy
 * @returns {boolean}
 */
export function isHttpsRequest(req, trustProxy) {
  if (req.socket && 'encrypted' in req.socket && req.socket.encrypted) {
    return true;
  }
  if (trustProxy) {
    const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
    if (proto.toLowerCase() === 'https') return true;
  }
  return false;
}

/**
 * Aplică antetele de securitate pentru pagina principală a portalului.
 * @param {import('node:http').ServerResponse} res
 * @param {{ nonce: string, reportPath: string, isHttps: boolean }} ctx
 */
export function applyPortalHeaders(res, { nonce, reportPath, isHttps }) {
  const csp = [
    "default-src 'self'",
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'report-sample'`,
    "style-src 'self'",
    "img-src 'self' data:",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "require-trusted-types-for 'script'",
    'report-to csp-endpoint',
  ].join('; ');

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Reporting-Endpoints', `csp-endpoint="${reportPath}"`);
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');
  res.setHeader('Cache-Control', 'no-store');
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=300');
  }
}

/**
 * Aplică antete stricte pentru documentul izolat al jocului (fără descărcare, fără cache, fără rețea).
 * @param {import('node:http').ServerResponse} res
 * @param {{ nonce: string, isHttps: boolean }} ctx
 */
export function applyGameFrameHeaders(res, { nonce, isHttps }) {
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'report-sample'`,
    `style-src 'nonce-${nonce}'`,
    'img-src data:',
    "connect-src 'none'",
    "font-src 'none'",
    "media-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
    "require-trusted-types-for 'script'",
  ].join('; ');

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, noarchive, nosnippet');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(), payment=(), usb=()');
  res.setHeader('Vary', 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=300');
  }
}

/**
 * Aplică antete standard pentru răspunsuri JSON API și asset-uri UI statice.
 * @param {import('node:http').ServerResponse} res
 * @param {string} contentType
 * @param {{ cacheControl?: string }} [opts]
 */
export function applyAssetHeaders(res, contentType, opts = {}) {
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', opts.cacheControl ?? 'no-store');
}

/**
 * Verifică Fetch Metadata (`Sec-Fetch-*`) conform politicii de izolare a resurselor.
 * Blochează cererile cross-site și accesul direct în afara contextului permis.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ allowedSites?: string[], requiredDest?: string | null }} [opts]
 * @returns {boolean} true dacă cererea este permisă
 */
export function checkFetchMetadata(req, res, opts = {}) {
  res.setHeader('Vary', 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
  const site = req.headers['sec-fetch-site'];
  const dest = req.headers['sec-fetch-dest'];

  const allowedSites = opts.allowedSites ?? ['same-origin'];
  if (typeof site === 'string' && !allowedSites.includes(site)) {
    return false;
  }
  if (opts.requiredDest && typeof dest === 'string' && dest !== opts.requiredDest) {
    return false;
  }
  return true;
}

/**
 * Verifică dacă header-ul Origin (sau Referer) al unei cereri POST corespunde host-ului serverului.
 * @param {import('node:http').IncomingMessage} req
 * @returns {boolean}
 */
export function isSameHostOrigin(req) {
  const host = req.headers.host;
  if (!host) return false;
  const origin = req.headers.origin;
  if (typeof origin === 'string') {
    try {
      const parsed = new URL(origin);
      return parsed.host === host;
    } catch {
      return false;
    }
  }
  const referer = req.headers.referer;
  if (typeof referer === 'string') {
    try {
      const parsed = new URL(referer);
      return parsed.host === host;
    } catch {
      return false;
    }
  }
  return true;
}
