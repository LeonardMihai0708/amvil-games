import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Normalizează un basePath (ex: "/arcade/" -> "/arcade", "/" -> "").
 * @param {string | undefined} raw
 * @returns {string}
 */
export function normalizeBasePath(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (!trimmed || trimmed === '/') return '';
  if (!trimmed.startsWith('/')) trimmed = `/${trimmed}`;
  return trimmed.replace(/\/+$/, '');
}

/**
 * Încarcă variabile de mediu dintr-un fișier .env local (fără dependențe externe),
 * fără a suprascrie variabilele deja definite în process.env.
 * @param {string} envPath
 */
export function loadDotEnv(envPath = resolve(process.cwd(), '.env')) {
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!/^[A-Z0-9_]+$/i.test(key) || Object.hasOwn(process.env, key)) continue;
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

/**
 * Construiește configurația completă pornind de la opțiuni și process.env.
 * @param {Record<string, unknown>} [overrides]
 */
export function resolveConfig(overrides = {}) {
  const port = Number(overrides.port ?? process.env.PORT ?? 3000);
  const host = String(overrides.host ?? process.env.HOST ?? '127.0.0.1');
  const basePath = normalizeBasePath(
    String(overrides.basePath ?? process.env.BASE_PATH ?? '')
  );
  const ticketSecret = overrides.ticketSecret ?? process.env.GAMES_TICKET_SECRET ?? '';
  const vaultKey = overrides.vaultKey ?? process.env.GAMES_VAULT_KEY ?? '';
  const includeDemoGames =
    overrides.includeDemoGames !== undefined
      ? Boolean(overrides.includeDemoGames)
      : process.env.DISABLE_DEMO_GAMES !== '1';
  const trustProxy =
    overrides.trustProxy !== undefined
      ? Boolean(overrides.trustProxy)
      : process.env.TRUST_PROXY === '1';
  const ticketTtlMs = Number(
    overrides.ticketTtlMs ?? process.env.TICKET_TTL_MS ?? 20_000
  );

  return {
    port: Number.isFinite(port) && port >= 0 ? port : 3000,
    host,
    basePath,
    ticketSecret: typeof ticketSecret === 'string' ? ticketSecret.trim() : ticketSecret,
    vaultKey: typeof vaultKey === 'string' ? vaultKey.trim() : vaultKey,
    includeDemoGames,
    trustProxy,
    ticketTtlMs:
      Number.isFinite(ticketTtlMs) && ticketTtlMs >= 2_000 && ticketTtlMs <= 300_000
        ? ticketTtlMs
        : 20_000,
    demoDir: overrides.demoDir ?? resolve(process.cwd(), 'games-demo'),
    vaultDir: overrides.vaultDir ?? resolve(process.cwd(), 'vault'),
    publicDir: overrides.publicDir ?? resolve(process.cwd(), 'public'),
  };
}
