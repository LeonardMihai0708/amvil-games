#!/usr/bin/env node
import { readFile, writeFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { loadDotEnv } from '../config.mjs';
import { encryptGameBundle, validateGameBundle } from '../security/vault-crypto.mjs';

loadDotEnv();

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--input' || token === '-i') args.input = argv[++i];
    else if (token === '--out' || token === '-o') args.out = argv[++i];
    else if (token === '--key' || token === '-k') args.key = argv[++i];
    else if (token === '--help' || token === '-h') args.help = true;
  }
  return args;
}

function printHelp() {
  console.log(`Utilizare:
  npm run pack-game -- --input <joc.json | folder-joc> --out ./vault/<id>.game.enc [--key <64-hex>]

Opțiuni:
  -i, --input   Calea către un fișier JSON de joc sau către un folder cu manifest.json, index.html, style.css, game.js
  -o, --out     Calea fișierului criptat de ieșire (implicit ./vault/<id>.game.enc)
  -k, --key     Cheia AES-256 hex (64 caractere); implicit se citește din GAMES_VAULT_KEY`);
}

async function loadInputBundle(inputPath) {
  const abs = resolve(inputPath);
  const info = await stat(abs);
  if (info.isFile()) {
    const raw = await readFile(abs, 'utf8');
    return validateGameBundle(JSON.parse(raw));
  }
  if (info.isDirectory()) {
    const manifest = JSON.parse(await readFile(join(abs, 'manifest.json'), 'utf8'));
    const html = await readFile(join(abs, manifest.htmlFile ?? 'index.html'), 'utf8');
    const css = await readFile(join(abs, manifest.cssFile ?? 'style.css'), 'utf8').catch(() => '');
    const js = await readFile(join(abs, manifest.jsFile ?? 'game.js'), 'utf8');
    return validateGameBundle({
      ...manifest,
      html,
      css,
      js,
    });
  }
  throw new Error('Inputul trebuie să fie un fișier JSON sau un director.');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.input) {
    printHelp();
    process.exit(args.help ? 0 : 1);
  }

  const key = args.key || process.env.GAMES_VAULT_KEY;
  if (!key) {
    console.error('Eroare: setează GAMES_VAULT_KEY în .env / mediu sau pasează --key.');
    process.exit(1);
  }

  const bundle = await loadInputBundle(args.input);
  const encrypted = encryptGameBundle(bundle, key);
  const outPath = resolve(args.out || join(process.cwd(), 'vault', `${bundle.id}.game.enc`));

  await writeFile(outPath, encrypted);
  console.log(`Joc "${bundle.title}" (${bundle.id}) criptat cu succes în ${outPath} (${encrypted.byteLength} bytes).`);
}

main().catch((err) => {
  console.error(`Eroare pack-game: ${err.message}`);
  process.exit(1);
});
