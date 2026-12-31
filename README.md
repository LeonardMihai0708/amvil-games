# Amvil Games — hub de jocuri web

Hub modern pentru jocuri în browser. Include catalog, register / login, profil, bibliotecă, salvare de progres și temă luminată / întunecată.

Jocurile disponibile acum:

* **Ashen Veil** — RPG tactic 3D, cu tema lui dark-fantasy. Hub-ul rămâne neutru; fiecare joc își va păstra culorile proprii.
* **Dustline** — FPS tactic 3D pe runde, cu site-uri A/B, buy menu și boți.

## Cum se pornește

```bash
cd /Users/constantin/Desktop/Coloane/ashen-veil
python3 server.py
```

Apoi deschide: [http://127.0.0.1:8770](http://127.0.0.1:8770)

Serverul folosește doar biblioteca standard Python. Conturile și progresul se salvează în `data/coloane.db`.

## Cum adaugi un joc nou

1. Pune jocul într-un folder `games/nume-joc/` cu `index.html`.
2. Adaugă o intrare în `games/catalog.json` (`id`, `title`, `path`, `status: "playable"`).
3. Opțional, din joc trimite progresul la `PUT /api/progress/<id>` dacă utilizatorul e autentificat.

## Controale Ashen Veil

* **WASD / Click Stânga pe teren**: Miști eroul activ
* **Click Stânga pe inamic / cristal**: Atacă ținta sau detonează un Cristal de Lyrium
* **SPACE**: Pauză Tactică
* **1 / 2 / 3 / Tab**: Selectează eroul
* **Q / E / R**: Abilități
* **H**: Poțiune
* **F**: Interacțiune
* **Click Dreapta + Drag**: Rotește camera
* **Scroll**: Zoom

## Controale Dustline

* **WASD**: Mișcare
* **Mouse**: Privire, după click pe ecran
* **Click Stânga**: Trage
* **R**: Reîncarcă
* **1 / 2 / 3 / 4**: Cuțit, pistol, armă principală, C4
* **B**: Buy menu în freeze time
* **E**: Plantează sau dezamorsează
* **Shift**: Mers
* **Ctrl**: Crouch
* **Space**: Salt

## API

* `POST /api/auth/register` `POST /api/auth/login` `POST /api/auth/logout` `GET /api/auth/me`
* `PATCH /api/profile`
* `GET /api/library`
* `GET|PUT /api/progress/<gameId>`
* `GET /api/catalog`
