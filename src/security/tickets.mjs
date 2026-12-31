import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const MAX_ACTIVE_TICKETS = 20_000;

function sha256B64Url(value) {
  return createHash('sha256').update(String(value)).digest('base64url');
}

/**
 * Serviciu HMAC-SHA256 pentru cookie-uri de sesiune și ticket-uri de redare
 * cu durată scurtă de viață și consum de unică folosință (anti-replay / anti-sharing).
 */
export class TicketService {
  /**
   * @param {{ secret?: string | Buffer, ticketTtlMs?: number }} [opts]
   */
  constructor(opts = {}) {
    if (opts.secret && String(opts.secret).length >= 16) {
      this.secret = Buffer.isBuffer(opts.secret)
        ? opts.secret
        : Buffer.from(String(opts.secret), 'utf8');
      this.isEphemeralSecret = false;
    } else {
      this.secret = randomBytes(32);
      this.isEphemeralSecret = true;
    }
    this.ticketTtlMs = opts.ticketTtlMs ?? 20_000;
    /** @type {Map<string, number>} jti -> expiresAt */
    this.activeTickets = new Map();
  }

  /**
   * Semnează o valoare arbitrară folosind HMAC-SHA256.
   * @param {string} payloadB64
   * @returns {string}
   */
  sign(payloadB64) {
    return createHmac('sha256', this.secret)
      .update(payloadB64)
      .digest('base64url');
  }

  /**
   * Verifică o semnătură în timp constant.
   * @param {string} payloadB64
   * @param {string} signatureB64
   * @returns {boolean}
   */
  verify(payloadB64, signatureB64) {
    if (!payloadB64 || !signatureB64) return false;
    const expected = this.sign(payloadB64);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signatureB64, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  /**
   * Creează un ID de sesiune semnat pentru cookie HttpOnly.
   * @returns {{ sid: string, cookieValue: string }}
   */
  createSignedSession() {
    const sid = randomBytes(24).toString('base64url');
    const sig = this.sign(sid);
    return { sid, cookieValue: `${sid}.${sig}` };
  }

  /**
   * Extrage și validează ID-ul de sesiune din header-ul Cookie.
   * @param {string | undefined} cookieHeader
   * @param {string} cookieName
   * @returns {string | null}
   */
  readVerifiedSession(cookieHeader, cookieName) {
    if (!cookieHeader || typeof cookieHeader !== 'string') return null;
    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const name = part.slice(0, idx).trim();
      if (name !== cookieName) continue;
      const val = part.slice(idx + 1).trim();
      const dotIdx = val.indexOf('.');
      if (dotIdx <= 0) return null;
      const sid = val.slice(0, dotIdx);
      const sig = val.slice(dotIdx + 1);
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(sid)) return null;
      return this.verify(sid, sig) ? sid : null;
    }
    return null;
  }

  /**
   * Elimină ticket-urile expirate și limitează memoria map-ului activ.
   */
  pruneExpired() {
    const now = Date.now();
    for (const [jti, exp] of this.activeTickets) {
      if (exp <= now) {
        this.activeTickets.delete(jti);
      }
    }
    // Evicțiune FIFO dacă există un vârf neobișnuit de cereri valide
    while (this.activeTickets.size >= MAX_ACTIVE_TICKETS) {
      const oldestKey = this.activeTickets.keys().next().value;
      if (!oldestKey) break;
      this.activeTickets.delete(oldestKey);
    }
  }

  /**
   * Emite un ticket de unică folosință, legat de gameId, sesiune și User-Agent.
   * @param {{ gameId: string, sid: string, userAgent?: string }} params
   * @returns {{ ticket: string, expiresAt: number }}
   */
  mintPlaybackTicket({ gameId, sid, userAgent = '' }) {
    this.pruneExpired();
    const jti = randomBytes(16).toString('base64url');
    const exp = Date.now() + this.ticketTtlMs;
    const payload = {
      jti,
      gid: gameId,
      sh: sha256B64Url(sid),
      ua: sha256B64Url(userAgent),
      exp,
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = this.sign(payloadB64);
    this.activeTickets.set(jti, exp);
    return { ticket: `${payloadB64}.${sig}`, expiresAt: exp };
  }

  /**
   * Validează și consumă atomic un ticket de redare (unică folosință).
   * @param {string} ticket
   * @param {{ userAgent?: string }} [ctx]
   * @returns {{ ok: true, gameId: string } | { ok: false, reason: string }}
   */
  consumePlaybackTicket(ticket, ctx = {}) {
    if (!ticket || typeof ticket !== 'string' || ticket.length > 1024) {
      return { ok: false, reason: 'invalid_format' };
    }
    const dotIdx = ticket.indexOf('.');
    if (dotIdx <= 0) {
      return { ok: false, reason: 'invalid_format' };
    }
    const payloadB64 = ticket.slice(0, dotIdx);
    const sigB64 = ticket.slice(dotIdx + 1);

    if (!this.verify(payloadB64, sigB64)) {
      return { ok: false, reason: 'bad_signature' };
    }

    let payload;
    try {
      payload = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8')
      );
    } catch {
      return { ok: false, reason: 'bad_payload' };
    }

    if (
      !payload ||
      typeof payload.jti !== 'string' ||
      typeof payload.gid !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return { ok: false, reason: 'bad_claims' };
    }

    if (payload.exp <= Date.now()) {
      this.activeTickets.delete(payload.jti);
      return { ok: false, reason: 'expired' };
    }

    const uaHash = sha256B64Url(ctx.userAgent ?? '');
    if (payload.ua !== uaHash) {
      return { ok: false, reason: 'client_mismatch' };
    }

    if (!this.activeTickets.has(payload.jti)) {
      return { ok: false, reason: 'already_consumed' };
    }

    // Consumare imediată (single-use)
    this.activeTickets.delete(payload.jti);
    return { ok: true, gameId: payload.gid };
  }
}
