#!/usr/bin/env python3
"""Amvil Games hub: static files + auth, profile and game progress API."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
DB_PATH = DATA_DIR / "coloane.db"
CATALOG_PATH = ROOT / "games" / "catalog.json"
SESSION_COOKIE = "coloane_session"
SESSION_DAYS = 14
PBKDF2_ROUNDS = 200_000
PORT = int(os.environ.get("PORT", "8770"))

USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{3,24}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
GAME_ID_RE = re.compile(r"^[a-z0-9-]{2,48}$")

LOGIN_ATTEMPTS: dict[str, list[float]] = {}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    DATA_DIR.mkdir(exist_ok=True)
    with db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              username TEXT NOT NULL UNIQUE COLLATE NOCASE,
              email TEXT NOT NULL UNIQUE COLLATE NOCASE,
              password_salt TEXT NOT NULL,
              password_hash TEXT NOT NULL,
              display_name TEXT NOT NULL,
              bio TEXT NOT NULL DEFAULT '',
              created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
              token TEXT PRIMARY KEY,
              user_id INTEGER NOT NULL,
              expires_at TEXT NOT NULL,
              FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS progress (
              user_id INTEGER NOT NULL,
              game_id TEXT NOT NULL,
              status TEXT NOT NULL,
              summary TEXT NOT NULL DEFAULT '',
              payload TEXT NOT NULL DEFAULT '{}',
              updated_at TEXT NOT NULL,
              PRIMARY KEY (user_id, game_id),
              FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        )


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ROUNDS
    )
    return salt, digest.hex()


def verify_password(password: str, salt: str, expected: str) -> bool:
    _, digest = hash_password(password, salt)
    return hmac.compare_digest(digest, expected)


def load_catalog() -> dict:
    with CATALOG_PATH.open(encoding="utf-8") as fh:
        return json.load(fh)


def playable_ids() -> set[str]:
    return {g["id"] for g in load_catalog()["games"] if g.get("status") == "playable"}


def public_user(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "username": row["username"],
        "email": row["email"],
        "displayName": row["display_name"],
        "bio": row["bio"],
        "createdAt": row["created_at"],
    }


def too_many_attempts(key: str) -> bool:
    now = time.time()
    window = [t for t in LOGIN_ATTEMPTS.get(key, []) if now - t < 600]
    LOGIN_ATTEMPTS[key] = window
    return len(window) >= 8


def record_attempt(key: str) -> None:
    LOGIN_ATTEMPTS.setdefault(key, []).append(time.time())


class HubHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".glb": "model/gltf-binary",
        ".gltf": "model/gltf+json",
        ".js": "text/javascript",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, fmt: str, *args) -> None:
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api("GET", parsed.path)
            return
        if parsed.path in ("/", "/login", "/register", "/biblioteca", "/profil") or parsed.path.startswith("/joc/"):
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api("POST", parsed.path)
            return
        self.send_error(405)

    def do_PUT(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api("PUT", parsed.path)
            return
        self.send_error(405)

    def do_PATCH(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api("PATCH", parsed.path)
            return
        self.send_error(405)

    def read_json(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        if length > 200_000:
            raise ValueError("Payload prea mare")
        raw = self.rfile.read(length)
        if not raw:
            return {}
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON invalid")
        return data

    def send_json(self, status: int, payload: dict, cookie: str | None = None, clear_cookie: bool = False) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if cookie:
            expires = utcnow() + timedelta(days=SESSION_DAYS)
            self.send_header(
                "Set-Cookie",
                f"{SESSION_COOKIE}={cookie}; Path=/; HttpOnly; SameSite=Lax; Expires={expires.strftime('%a, %d %b %Y %H:%M:%S GMT')}",
            )
        if clear_cookie:
            self.send_header(
                "Set-Cookie",
                f"{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
            )
        self.end_headers()
        self.wfile.write(body)

    def session_user(self) -> sqlite3.Row | None:
        cookie = SimpleCookie(self.headers.get("Cookie", ""))
        morsel = cookie.get(SESSION_COOKIE)
        if not morsel:
            return None
        token = morsel.value
        with db() as conn:
            row = conn.execute(
                """
                SELECT users.* FROM sessions
                JOIN users ON users.id = sessions.user_id
                WHERE sessions.token = ? AND sessions.expires_at > ?
                """,
                (token, utcnow().isoformat()),
            ).fetchone()
        return row

    def require_json(self) -> bool:
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        return ctype == "application/json"

    def handle_api(self, method: str, path: str) -> None:
        try:
            if method in ("POST", "PUT", "PATCH") and path != "/api/auth/logout":
                if not self.require_json():
                    self.send_json(415, {"error": "Trimite datele ca JSON."})
                    return

            if path == "/api/health" and method == "GET":
                self.send_json(200, {"ok": True})
                return
            if path == "/api/catalog" and method == "GET":
                self.send_json(200, load_catalog())
                return
            if path == "/api/auth/me" and method == "GET":
                user = self.session_user()
                self.send_json(200, {"user": public_user(user) if user else None})
                return
            if path == "/api/auth/register" and method == "POST":
                self.api_register()
                return
            if path == "/api/auth/login" and method == "POST":
                self.api_login()
                return
            if path == "/api/auth/logout" and method == "POST":
                self.api_logout()
                return
            if path == "/api/profile" and method == "PATCH":
                self.api_profile()
                return
            if path == "/api/library" and method == "GET":
                self.api_library()
                return
            if path.startswith("/api/progress/") and method == "GET":
                self.api_get_progress(path.split("/")[-1])
                return
            if path.startswith("/api/progress/") and method == "PUT":
                self.api_put_progress(path.split("/")[-1])
                return

            self.send_json(404, {"error": "Ruta API nu există."})
        except json.JSONDecodeError:
            self.send_json(400, {"error": "JSON invalid."})
        except ValueError as exc:
            self.send_json(400, {"error": str(exc)})
        except Exception:
            self.send_json(500, {"error": "Eroare internă de server."})

    def api_register(self) -> None:
        data = self.read_json()
        username = str(data.get("username") or "").strip()
        email = str(data.get("email") or "").strip()
        password = str(data.get("password") or "")
        display_name = str(data.get("displayName") or username).strip() or username

        if not USERNAME_RE.match(username):
            self.send_json(400, {"error": "Username-ul trebuie să aibă 3–24 caractere: litere, cifre sau _."})
            return
        if not EMAIL_RE.match(email):
            self.send_json(400, {"error": "Adresa de email nu este validă."})
            return
        if len(password) < 8:
            self.send_json(400, {"error": "Parola trebuie să aibă cel puțin 8 caractere."})
            return
        if len(display_name) > 40:
            self.send_json(400, {"error": "Numele afișat este prea lung."})
            return

        salt, password_hash = hash_password(password)
        created = utcnow().isoformat()
        try:
            with db() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO users (username, email, password_salt, password_hash, display_name, bio, created_at)
                    VALUES (?, ?, ?, ?, ?, '', ?)
                    """,
                    (username, email, salt, password_hash, display_name, created),
                )
                user_id = cur.lastrowid
                token = self.create_session(conn, user_id)
                user = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        except sqlite3.IntegrityError:
            self.send_json(409, {"error": "Username-ul sau emailul este deja folosit."})
            return

        self.send_json(201, {"user": public_user(user)}, cookie=token)

    def api_login(self) -> None:
        data = self.read_json()
        ident = str(data.get("login") or "").strip()
        password = str(data.get("password") or "")
        ip = self.client_address[0]
        key = f"{ip}:{ident.lower()}"
        if too_many_attempts(key):
            self.send_json(429, {"error": "Prea multe încercări. Așteaptă câteva minute."})
            return

        with db() as conn:
            user = conn.execute(
                "SELECT * FROM users WHERE username = ? OR email = ?",
                (ident, ident),
            ).fetchone()
            if not user or not verify_password(password, user["password_salt"], user["password_hash"]):
                record_attempt(key)
                self.send_json(401, {"error": "Date de autentificare greșite."})
                return
            token = self.create_session(conn, user["id"])

        self.send_json(200, {"user": public_user(user)}, cookie=token)

    def api_logout(self) -> None:
        cookie = SimpleCookie(self.headers.get("Cookie", ""))
        morsel = cookie.get(SESSION_COOKIE)
        if morsel:
            with db() as conn:
                conn.execute("DELETE FROM sessions WHERE token = ?", (morsel.value,))
        self.send_json(200, {"ok": True}, clear_cookie=True)

    def api_profile(self) -> None:
        user = self.session_user()
        if not user:
            self.send_json(401, {"error": "Trebuie să fii autentificat."})
            return
        data = self.read_json()
        display_name = str(data.get("displayName") or user["display_name"]).strip()
        bio = str(data.get("bio") if data.get("bio") is not None else user["bio"]).strip()
        if not display_name or len(display_name) > 40:
            self.send_json(400, {"error": "Numele afișat trebuie să aibă 1–40 caractere."})
            return
        if len(bio) > 280:
            self.send_json(400, {"error": "Bio-ul poate avea cel mult 280 de caractere."})
            return
        with db() as conn:
            conn.execute(
                "UPDATE users SET display_name = ?, bio = ? WHERE id = ?",
                (display_name, bio, user["id"]),
            )
            updated = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
        self.send_json(200, {"user": public_user(updated)})

    def api_library(self) -> None:
        user = self.session_user()
        if not user:
            self.send_json(401, {"error": "Trebuie să fii autentificat."})
            return
        catalog = {g["id"]: g for g in load_catalog()["games"]}
        with db() as conn:
            rows = conn.execute(
                "SELECT * FROM progress WHERE user_id = ? ORDER BY updated_at DESC",
                (user["id"],),
            ).fetchall()
        items = []
        for row in rows:
            game = catalog.get(row["game_id"], {"id": row["game_id"], "title": row["game_id"]})
            items.append(
                {
                    "gameId": row["game_id"],
                    "title": game.get("title"),
                    "status": row["status"],
                    "summary": row["summary"],
                    "payload": json.loads(row["payload"] or "{}"),
                    "updatedAt": row["updated_at"],
                    "path": game.get("path"),
                    "cover": game.get("cover"),
                }
            )
        self.send_json(200, {"items": items})

    def api_get_progress(self, game_id: str) -> None:
        user = self.session_user()
        if not user:
            self.send_json(401, {"error": "Trebuie să fii autentificat."})
            return
        if not GAME_ID_RE.match(game_id):
            self.send_json(400, {"error": "Joc invalid."})
            return
        with db() as conn:
            row = conn.execute(
                "SELECT * FROM progress WHERE user_id = ? AND game_id = ?",
                (user["id"], game_id),
            ).fetchone()
        if not row:
            self.send_json(200, {"progress": None})
            return
        self.send_json(
            200,
            {
                "progress": {
                    "gameId": row["game_id"],
                    "status": row["status"],
                    "summary": row["summary"],
                    "payload": json.loads(row["payload"] or "{}"),
                    "updatedAt": row["updated_at"],
                }
            },
        )

    def api_put_progress(self, game_id: str) -> None:
        user = self.session_user()
        if not user:
            self.send_json(401, {"error": "Trebuie să fii autentificat."})
            return
        if game_id not in playable_ids():
            self.send_json(400, {"error": "Jocul nu este disponibil."})
            return
        data = self.read_json()
        status = str(data.get("status") or "playing")
        if status not in ("playing", "completed", "failed"):
            self.send_json(400, {"error": "Status invalid."})
            return
        summary = str(data.get("summary") or "")[:240]
        payload = data.get("payload") if isinstance(data.get("payload"), dict) else {}
        encoded = json.dumps(payload, ensure_ascii=False)
        if len(encoded) > 50_000:
            self.send_json(400, {"error": "Salvarea este prea mare."})
            return
        now = utcnow().isoformat()
        with db() as conn:
            conn.execute(
                """
                INSERT INTO progress (user_id, game_id, status, summary, payload, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, game_id) DO UPDATE SET
                  status = excluded.status,
                  summary = excluded.summary,
                  payload = excluded.payload,
                  updated_at = excluded.updated_at
                """,
                (user["id"], game_id, status, summary, encoded, now),
            )
        self.send_json(200, {"ok": True, "updatedAt": now})

    def create_session(self, conn: sqlite3.Connection, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        expires = (utcnow() + timedelta(days=SESSION_DAYS)).isoformat()
        conn.execute("DELETE FROM sessions WHERE expires_at <= ?", (utcnow().isoformat(),))
        conn.execute(
            "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
            (token, user_id, expires),
        )
        return token


def main() -> None:
    init_db()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), HubHandler)
    print(f"Amvil Games hub: http://127.0.0.1:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nOprit.")
        server.server_close()


if __name__ == "__main__":
    main()
