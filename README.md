# FrivVault — Modul de Jocuri Protejat (Arcade gen Friv)

Portal arcade stil Friv și **modul HTTP reutilizabil** pentru Node.js (fără dependențe externe la runtime), construit pentru a fi **public și ușor de clonat** (`git clone`), oferind în același timp **protecție reală împotriva descărcării directe a jocurilor** de către utilizatorii site-ului și separarea pachetelor private față de repository-ul Git.

---

## Cum funcționează protecția fișierelor

1. **Separare Git public vs. jocuri private (`./vault` în `.gitignore`):**
   * Repository-ul public conține motorul portalului, stratul de securitate și 6 mini-jocuri demo deschise (`./games-demo`) astfel încât aplicația să pornească imediat după `git clone`.
   * Jocurile tale proprietare/comerciale se adaugă în `./vault/*.game.enc` (criptate **AES-256-GCM** cu `GAMES_VAULT_KEY`). Directorul `./vault` este exclus prin `.gitignore`, deci fișierele private nu ajung niciodată în repo-ul Git public.
   * În producție poți seta `DISABLE_DEMO_GAMES=1` pentru a servi exclusiv jocurile din `./vault`.

2. **Fără endpoint-uri de descărcare și fără fișiere statice expuse:**
   * Cererile directe către `/vault/*`, `/games-demo/*`, `/src/*` sau `/.env` sunt respinse cu `403 Forbidden`.
   * API-ul `/api/games` expune doar metadatele cardurilor (titlu, categorie, descriere, pictogramă), niciodată codul jocurilor.

3. **Ticket-uri HMAC-SHA256 de unică folosință + Fetch Metadata:**
   * La accesarea portalului, utilizatorul primește un cookie de sesiune semnat (`HttpOnly`, `SameSite=Strict`, cu prefix `__Host-` pe HTTPS).
   * Lansarea unui joc face `POST /api/games/:id/session`, care validează sesiunea, originea și rate-limit-ul și emite un ticket valabil **20 de secunde**, legat de `User-Agent`.
   * `GET /play/:ticket` verifică `Sec-Fetch-Site: same-origin` și `Sec-Fetch-Dest: iframe`, apoi **consumă atomic** ticket-ul. Copierea link-ului într-un tab nou, `curl` sau reîmprospătarea URL-ului primesc `403 Forbidden`.

4. **Izolare strictă în player (`<iframe sandbox="allow-scripts">`):**
   * Fără `allow-downloads`, fără `allow-same-origin`, fără `allow-popups`, fără `allow-top-navigation`.
   * Antete de răspuns: `Content-Disposition: inline`, `Cache-Control: no-store, no-cache, must-revalidate, private`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex, noarchive`, `CSP` cu nonce per-cerere, `connect-src 'none'` și `require-trusted-types-for 'script'`.

> **Notă tehnică:** Orice joc HTML5 care rulează în browser trebuie transmis către browser pentru execuție (inspecția în DevTools nu poate fi anulată 100% pe client), însă această arhitectură blochează descărcarea directă, hotlinking-ul, indexarea și accesul la fișierele sursă necriptate.

---

## Cerințe & Pornire rapidă

Necesită **Node.js >= 20** (zero `npm install` necesar).

```sh
# 1. Pornește serverul local
npm start

# 2. Rulează suita de teste automate
npm test
```

Deschide în browser: `http://127.0.0.1:3000`

---

## Adăugarea unui joc privat criptat în `./vault`

1. Copiază `.env.example` în `.env` și generează chei secrete:
   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Completează `GAMES_TICKET_SECRET` și `GAMES_VAULT_KEY` în `.env`.
3. Împachetează un joc JSON (sau un folder cu `manifest.json`, `index.html`, `style.css`, `game.js`):
   ```sh
   npm run pack-game -- --input ./cale/catre/joc.json --out ./vault/jocul-meu.game.enc
   ```
4. Repornește serverul (`npm start`). Jocul apare automat în portal cu eticheta **Vault criptat**.

---

## Integrare ca modul în altă aplicație Node.js / Express

```js
import express from 'express';
import { createGamesModule } from './src/index.mjs';

const app = express();

app.use(
  '/arcade',
  createGamesModule({
    basePath: '/arcade',
    ticketSecret: process.env.GAMES_TICKET_SECRET,
    vaultKey: process.env.GAMES_VAULT_KEY,
    includeDemoGames: true,
  })
);

app.listen(3000);
```

---

## Publicare ca repository public pe GitHub / GitLab

1. Creează un repository public nou pe GitHub/GitLab (fără README/gitignore inițial).
2. Conectează remote-ul și trimite branch-ul `main`:
   ```sh
   git remote add origin https://github.com/<utilizator>/<repo>.git
   git push -u origin main
   ```

## Structură proiect

* `src/index.mjs` — entrypoint-ul modulului (`createGamesModule`)
* `src/server.mjs` — server HTTP standalone
* `src/security/` — antete CSP/Fetch Metadata, ticket-uri HMAC, rate limiter, criptare AES-256-GCM
* `src/vault/` — loader catalog și decriptare la cerere
* `src/templates/` — shell HTML portal și wrapper izolat pentru joc
* `src/cli/pack-game.mjs` — utilitar CLI pentru criptarea jocurilor în `./vault`
* `public/` — interfața Friv (`portal.css`, `portal.js`)
* `games-demo/` — 6 mini-jocuri HTML5 jucabile imediat după clonare
* `test/` — teste automate unitare și HTTP
