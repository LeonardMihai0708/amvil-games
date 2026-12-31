import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  decryptGameBundle,
  validateGameBundle,
} from '../security/vault-crypto.mjs';

const ID_REGEX = /^[a-z0-9][a-z0-9-]{1,47}$/;

/**
 * Gestionează catalogul de jocuri (jocuri demo deschise + jocuri criptate din vault).
 * Expune public doar metadatele; codul jocului este încărcat exclusiv la cerere
 * după validarea unui ticket de redare.
 */
export class GamesVault {
  /**
   * @param {{ demoDir?: string, vaultDir?: string, vaultKey?: string | Buffer, includeDemoGames?: boolean }} [opts]
   */
  constructor(opts = {}) {
    this.demoDir = resolve(opts.demoDir ?? join(process.cwd(), 'games-demo'));
    this.vaultDir = resolve(opts.vaultDir ?? join(process.cwd(), 'vault'));
    this.vaultKey = opts.vaultKey || '';
    this.includeDemoGames = opts.includeDemoGames !== false;

    /** @type {Map<string, { meta: Record<string, unknown>, source: 'demo' | 'vault', filePath: string }>} */
    this.entries = new Map();
  }

  /**
   * Scanează directoarele configurate și construiește indexul sigur de metadate.
   */
  async reload() {
    this.entries.clear();

    if (this.includeDemoGames && existsSync(this.demoDir)) {
      const files = await readdir(this.demoDir);
      for (const file of files.sort()) {
        if (!file.endsWith('.json')) continue;
        const fullPath = resolve(this.demoDir, file);
        if (!fullPath.startsWith(this.demoDir)) continue;
        try {
          const raw = await readFile(fullPath, 'utf8');
          const bundle = validateGameBundle(JSON.parse(raw));
          this.entries.set(bundle.id, {
            meta: this.#pickMetadata(bundle, 'demo'),
            source: 'demo',
            filePath: fullPath,
          });
        } catch (err) {
          console.warn(`[GamesVault] Demo ignorat (${file}): ${err.message}`);
        }
      }
    }

    if (existsSync(this.vaultDir)) {
      const files = await readdir(this.vaultDir);
      const encFiles = files.filter((f) => f.endsWith('.game.enc')).sort();
      if (encFiles.length > 0 && !this.vaultKey) {
        console.warn(
          '[GamesVault] Există fișiere .game.enc în ./vault, dar GAMES_VAULT_KEY nu este setat.'
        );
      }
      if (this.vaultKey) {
        for (const file of encFiles) {
          const id = file.slice(0, -'.game.enc'.length);
          if (!ID_REGEX.test(id)) continue;
          const fullPath = resolve(this.vaultDir, file);
          if (!fullPath.startsWith(this.vaultDir)) continue;
          try {
            const buf = await readFile(fullPath);
            const bundle = decryptGameBundle(buf, this.vaultKey, id);
            // Vault-ul criptat are prioritate dacă ID-ul coincide cu un joc demo
            this.entries.set(bundle.id, {
              meta: this.#pickMetadata(bundle, 'vault'),
              source: 'vault',
              filePath: fullPath,
            });
          } catch (err) {
            console.warn(`[GamesVault] Pachet criptat ignorat (${file}): ${err.message}`);
          }
        }
      }
    }
  }

  /**
   * Returnează lista publică de metadate (fără cod HTML/CSS/JS).
   */
  listCatalog() {
    return Array.from(this.entries.values())
      .map((entry) => entry.meta)
      .sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  }

  /**
   * Verifică existența unui joc după ID.
   * @param {string} id
   * @returns {boolean}
   */
  hasGame(id) {
    return typeof id === 'string' && ID_REGEX.test(id) && this.entries.has(id);
  }

  /**
   * Încarcă conținutul complet al jocului exclusiv pentru redare internă.
   * @param {string} id
   */
  async loadPlayableGame(id) {
    if (!this.hasGame(id)) {
      throw new Error('Joc inexistent.');
    }
    const entry = this.entries.get(id);
    if (!entry) throw new Error('Joc inexistent.');

    if (entry.source === 'vault') {
      const buf = await readFile(entry.filePath);
      return decryptGameBundle(buf, this.vaultKey, id);
    }

    const raw = await readFile(entry.filePath, 'utf8');
    return validateGameBundle(JSON.parse(raw));
  }

  /**
   * Extrage exclusiv metadatele sigure pentru catalogul public.
   * @param {ReturnType<typeof validateGameBundle>} bundle
   * @param {'demo' | 'vault'} source
   */
  #pickMetadata(bundle, source) {
    return {
      id: bundle.id,
      title: bundle.title,
      category: bundle.category,
      accent: bundle.accent,
      description: bundle.description,
      controls: bundle.controls,
      featured: bundle.featured,
      icon: bundle.icon,
      protectedSource: source === 'vault' ? 'encrypted-vault' : 'streamed-module',
    };
  }
}
