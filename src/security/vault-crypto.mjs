import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

const MAGIC = Buffer.from('FRIVENC1', 'ascii'); // 8 bytes
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MIN_BUFFER_BYTES = MAGIC.length + IV_BYTES + TAG_BYTES + 1;
const ID_REGEX = /^[a-z0-9][a-z0-9-]{1,47}$/;

/**
 * Parsează și validează cheia AES-256 (32 bytes sau 64 caractere hex).
 * @param {string | Buffer | Uint8Array} rawKey
 * @returns {Buffer}
 */
export function parseVaultKey(rawKey) {
  if (Buffer.isBuffer(rawKey) || rawKey instanceof Uint8Array) {
    if (rawKey.byteLength !== 32) {
      throw new Error('Cheia AES-256 a vault-ului trebuie să aibă exact 32 bytes.');
    }
    return Buffer.from(rawKey);
  }
  if (typeof rawKey === 'string') {
    const cleaned = rawKey.trim();
    if (!/^[0-9a-fA-F]{64}$/.test(cleaned)) {
      throw new Error(
        'GAMES_VAULT_KEY trebuie să fie un șir hex de 64 caractere (32 bytes).'
      );
    }
    return Buffer.from(cleaned, 'hex');
  }
  throw new Error('Cheie vault lipsă sau invalidă.');
}

/**
 * Validează structura unui pachet de joc.
 * @param {unknown} bundle
 */
export function validateGameBundle(bundle) {
  if (!bundle || typeof bundle !== 'object') {
    throw new Error('Pachetul de joc trebuie să fie un obiect JSON.');
  }
  const g = /** @type {Record<string, unknown>} */ (bundle);
  if (typeof g.id !== 'string' || !ID_REGEX.test(g.id)) {
    throw new Error('ID joc invalid (permis: [a-z0-9-], 2-48 caractere).');
  }
  if (typeof g.title !== 'string' || g.title.trim().length < 1 || g.title.length > 80) {
    throw new Error(`Titlu invalid pentru jocul "${g.id}".`);
  }
  if (typeof g.js !== 'string' || g.js.length < 1) {
    throw new Error(`Codul JS lipsește pentru jocul "${g.id}".`);
  }
  const allowedCategories = new Set(['arcade', 'puzzle', 'action', 'reflex']);
  const category =
    typeof g.category === 'string' && allowedCategories.has(g.category)
      ? g.category
      : 'arcade';

  const allowedAccents = new Set([
    'cyan',
    'coral',
    'lime',
    'amber',
    'violet',
    'pink',
  ]);
  const accent =
    typeof g.accent === 'string' && allowedAccents.has(g.accent)
      ? g.accent
      : 'cyan';

  return {
    id: g.id,
    title: g.title.trim(),
    category,
    accent,
    description:
      typeof g.description === 'string' ? g.description.slice(0, 240) : '',
    controls: typeof g.controls === 'string' ? g.controls.slice(0, 140) : '',
    featured: Boolean(g.featured),
    icon: g.icon && typeof g.icon === 'object' ? g.icon : null,
    html: typeof g.html === 'string' ? g.html : '<canvas id="game"></canvas>',
    css: typeof g.css === 'string' ? g.css : '',
    js: g.js,
  };
}

/**
 * Comprimă (gzip) și criptează un pachet de joc cu AES-256-GCM.
 * Format binar: [FRIVENC1 (8B)] [IV (12B)] [AuthTag (16B)] [Ciphertext]
 * @param {Record<string, unknown>} gameBundle
 * @param {string | Buffer | Uint8Array} rawKey
 * @returns {Buffer}
 */
export function encryptGameBundle(gameBundle, rawKey) {
  const key = parseVaultKey(rawKey);
  const validated = validateGameBundle(gameBundle);
  const compressed = gzipSync(Buffer.from(JSON.stringify(validated), 'utf8'));
  const iv = randomBytes(IV_BYTES);
  const aad = Buffer.from(`friv-game-v1:${validated.id}`, 'utf8');

  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([MAGIC, iv, tag, encrypted]);
}

/**
 * Decriptează și verifică integritatea unui pachet .game.enc din vault.
 * @param {Buffer} encryptedBuffer
 * @param {string | Buffer | Uint8Array} rawKey
 * @param {string} expectedId
 */
export function decryptGameBundle(encryptedBuffer, rawKey, expectedId) {
  if (!Buffer.isBuffer(encryptedBuffer) || encryptedBuffer.byteLength < MIN_BUFFER_BYTES) {
    throw new Error('Fișier .game.enc corupt sau trunchiat.');
  }
  if (!ID_REGEX.test(expectedId)) {
    throw new Error('ID joc invalid pentru decriptare.');
  }
  const key = parseVaultKey(rawKey);
  const magic = encryptedBuffer.subarray(0, MAGIC.length);
  if (!magic.equals(MAGIC)) {
    throw new Error('Antet invalid pentru fișierul criptat.');
  }

  const ivStart = MAGIC.length;
  const tagStart = ivStart + IV_BYTES;
  const dataStart = tagStart + TAG_BYTES;

  const iv = encryptedBuffer.subarray(ivStart, tagStart);
  const tag = encryptedBuffer.subarray(tagStart, dataStart);
  const ciphertext = encryptedBuffer.subarray(dataStart);

  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(`friv-game-v1:${expectedId}`, 'utf8'));
  decipher.setAuthTag(tag);

  const compressed = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  const json = gunzipSync(compressed).toString('utf8');
  const parsed = validateGameBundle(JSON.parse(json));
  if (parsed.id !== expectedId) {
    throw new Error('Nepotrivire ID joc în pachetul decriptat.');
  }
  return parsed;
}
