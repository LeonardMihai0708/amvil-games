# AMVIL GAMES — Modul de Jocuri Protejat (Arcade gen Friv)

Portal arcade stil Friv și **modul reutilizabil** (Node.js + adaptor PHP 8.4 / Apache pentru **Suita AMVIL**), construit pentru a fi **public și ușor de clonat** (`git clone`), oferind în același timp **protecție împotriva descărcării directe a fișierelor jocurilor** și separarea pachetelor private față de repository-ul Git.

---

## Cum funcționează protecția fișierelor

1. **Separare Git public vs. jocuri private (`./vault` în `.gitignore`):**
   * Repository-ul public conține motorul portalului, stratul de securitate și 6 mini-jocuri demo deschise (`./games-demo`) astfel încât aplicația să pornească imediat după `git clone`.
   * Jocurile tale proprietare/comerciale se criptează în format `.game.enc` cu **AES-256-GCM** și se pun în `./vault` (Node.js) sau `C:\SuitaVMS\Apps\AMVIL GAMES\fisiere\vault` (Suita AMVIL). Directorul `./vault` este exclus prin `.gitignore`.
   * În producție poți seta `DISABLE_DEMO_GAMES=1` pentru a servi exclusiv jocurile criptate din vault.

2. **Fără endpoint-uri de descărcare și fără fișiere statice expuse:**
   * În Node.js: cererile către `/vault/*`, `/games-demo/*`, `/src/*`, `/.env` primesc `403`.
   * În Apache/PHP (`SuitaVMS`): `cod/.htaccess` și `.htaccess` din subdirectoare blochează accesul direct (`Require all denied`) la `games-demo/`, `src/`, `*.json`, `*.enc`, iar `fisiere/` (vault, chei, SQLite) stă complet în afara directorului web `cod/`.

3. **Ticket-uri HMAC-SHA256 de unică folosință + Fetch Metadata:**
   * La accesarea portalului, utilizatorul primește un cookie de sesiune semnat (`HttpOnly`, `SameSite=Strict`).
   * Lansarea unui joc emite un ticket valabil **20 de secunde**, legat de `User-Agent`.
   * Redarea verifică `Sec-Fetch-Site: same-origin` și `Sec-Fetch-Dest: iframe`, apoi **consumă atomic** ticket-ul. Copierea link-ului într-un tab nou, `curl` sau replay-ul primesc `403 Forbidden`.

4. **Izolare strictă în player (`<iframe sandbox="allow-scripts">`):**
   * Fără `allow-downloads`, fără `allow-same-origin`, fără `allow-popups`, fără `allow-top-navigation`.
   * Antete de răspuns: `Content-Disposition: inline`, `Cache-Control: no-store, no-cache, must-revalidate, private`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex, noarchive`, `CSP` cu nonce per-cerere, `connect-src 'none'` și `require-trusted-types-for 'script'`.

> **Notă tehnică:** Orice joc HTML5 care rulează în browser trebuie transmis către browser pentru execuție (inspecția în DevTools nu poate fi anulată 100% pe client), însă această arhitectură blochează descărcarea directă, hotlinking-ul, indexarea și accesul la fișierele sursă necriptate.

---

## Pornire rapidă (Node.js >= 20, fără `npm install`)

```sh
# Pornește serverul local Node.js
npm start

# Rulează suita de teste automate
npm test
```

Deschide: `http://127.0.0.1:3000`

---

## Instalare în Suita AMVIL (`C:\SuitaVMS\Apps\AMVIL GAMES`)

```powershell
npm run install-suitavms
```

Scriptul [scripts/install-suitavms.ps1](scripts/install-suitavms.ps1) creează structura compatibilă `LayoutVersion: 2` (`aplicatie.json`, `cod/`, `fisiere/`, `copii/`, `jurnale/`), generează `cod/logo.png` și adaugă aplicația **AMVIL GAMES** în `C:\SuitaVMS\Portal\apps.json`. După instalare, apasă **Repornește serverul** în **Suita AMVIL** pentru a genera alias-ul Apache `/AMVIL GAMES/`.

---

## Adăugarea unui joc privat criptat în vault

1. Generează pachetul criptat `.game.enc` (pentru Node.js folosește `GAMES_VAULT_KEY` din `.env`; pentru Suita AMVIL folosește `vault_key` din `C:\SuitaVMS\Apps\AMVIL GAMES\fisiere\config\secrets.json`):
   ```sh
   npm run pack-game -- --input ./cale/catre/joc.json --out "C:\SuitaVMS\Apps\AMVIL GAMES\fisiere\vault\jocul-meu.game.enc" --key "<64-hex>"
   ```
2. Jocul apare automat în portal cu eticheta **Vault criptat**.

---

## Publicare ca repository public pe GitHub / GitLab

```sh
git remote add origin https://github.com/<utilizator>/<repo>.git
git push -u origin main
```
