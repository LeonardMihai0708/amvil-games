# Vault de jocuri protejate (`./vault`)

Toate fișierele plasate în acest director (cu excepția `.gitkeep` și acestui `README.md`) sunt **ignorate de Git** prin `.gitignore`, astfel încât repository-ul public să poată fi clonat fără a expune jocurile tale comerciale sau private.

## Cum adaugi un joc protejat (criptat AES-256-GCM)

1. Generează o cheie de 32 bytes (64 caractere hex):
   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Pune cheia în `.env` (sau în variabila de mediu `GAMES_VAULT_KEY`).
3. Împachetează un joc JSON sau un folder (`manifest.json` + `index.html` + `style.css` + `game.js`) în format `.game.enc`:
   ```sh
   npm run pack-game -- --input ./cale/catre/joc.json --out ./vault/joc.game.enc
   ```
4. Pornește serverul cu `GAMES_VAULT_KEY` configurat. Jocurile din `./vault/*.game.enc` vor fi decriptate exclusiv în memoria serverului și livrate doar prin ticket-uri de unică folosință în `<iframe sandbox="allow-scripts">`.
