import { api } from "./api.js";
import { initTheme } from "./theme.js";

const app = document.getElementById("app");
const authSlot = document.getElementById("auth-slot");
const nav = document.getElementById("main-nav");
const topbar = document.querySelector(".topbar");

const state = {
  user: null,
  catalog: { games: [] },
};

function path() {
  return window.location.pathname.replace(/\/+$/, "") || "/";
}

function navigate(to) {
  window.history.pushState({}, "", to);
  render();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function gameById(id) {
  return state.catalog.games.find((game) => game.id === id);
}

function statusLabel(status) {
  if (status === "completed") return "Terminat";
  if (status === "failed") return "Învins";
  if (status === "playing") return "În curs";
  return status;
}

function renderAuth() {
  if (state.user) {
    authSlot.innerHTML = `
      <a class="user-chip" href="/profil" data-link>${escapeHtml(state.user.displayName)}</a>
      <button class="btn ghost" id="btn-logout" type="button">Ieși</button>
    `;
    document.getElementById("btn-logout").addEventListener("click", async () => {
      await api.logout();
      state.user = null;
      render();
    });
  } else {
    authSlot.innerHTML = `
      <a class="btn ghost" href="/login" data-link>Intră</a>
      <a class="btn" href="/register" data-link>Cont nou</a>
    `;
  }
}

function renderNav() {
  const current = path();
  nav.querySelectorAll("a").forEach((link) => {
    const href = link.getAttribute("href");
    link.classList.toggle("active", href === current || (href !== "/" && current.startsWith(href)));
  });
}

function coverClass(cover) {
  return `cover cover-${cover || "ashen"}`;
}

function renderHome() {
  const featured = state.catalog.games.find((game) => game.featured) || state.catalog.games[0];
  if (!featured) {
    app.innerHTML = `<div class="empty">Catalogul este gol. Adaugă un joc în <code>games/catalog.json</code>.</div>`;
    return;
  }

  const cards = state.catalog.games
    .map((game) => {
      const playable = game.status === "playable";
      return `
        <article class="game-card">
          <div class="${coverClass(game.cover)}">
            <div class="cover-label">${escapeHtml(game.title)}</div>
          </div>
          <div class="body">
            <div class="kicker">${escapeHtml(game.genre)}</div>
            <h3>${escapeHtml(game.title)}</h3>
            <p>${escapeHtml(game.summary)}</p>
            <div class="meta">
              <span class="pill">${escapeHtml(game.duration)}</span>
              ${game.tags.map((tag) => `<span class="pill">${escapeHtml(tag)}</span>`).join("")}
            </div>
            <div class="row-actions">
              <a class="btn ghost" href="/joc/${game.id}" data-link>Detalii</a>
              ${playable ? `<a class="btn" href="${game.path}">Joacă</a>` : ""}
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  app.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <div class="kicker">Catalog</div>
        <h1>Jocuri web, într-un singur loc.</h1>
        <p class="lead">Alege un joc, creează un cont și păstrează progresul. Ashen Veil și Dustline sunt disponibile acum.</p>
        <div class="hero-actions">
          ${featured.path ? `<a class="btn" href="${featured.path}">Joacă ${escapeHtml(featured.title)}</a>` : ""}
          <a class="btn ghost" href="/joc/${featured.id}" data-link>Vezi detalii</a>
        </div>
      </div>
      <a class="featured-cover ${coverClass(featured.cover)}" href="/joc/${featured.id}" data-link>
        <div class="cover-label">${escapeHtml(featured.title)} — ${escapeHtml(featured.subtitle)}</div>
      </a>
    </section>
    <div class="section-head">
      <div>
        <div class="kicker">Disponibil acum</div>
        <h2>Jocuri din hub</h2>
      </div>
    </div>
    <section class="grid ${state.catalog.games.length === 1 ? "single" : ""}">${cards}</section>
  `;
}

async function renderGame(id) {
  const game = gameById(id);
  if (!game) {
    app.innerHTML = `<div class="empty">Jocul cerut nu există în catalog.</div>`;
    return;
  }

  let progressHtml = `<p class="muted">Intră în cont ca progresul să se salveze în bibliotecă.</p>`;
  if (state.user && game.status === "playable") {
    try {
      const { progress } = await api.progress(game.id);
      progressHtml = progress
        ? `<p><strong>${statusLabel(progress.status)}</strong> — ${escapeHtml(progress.summary || "Sesiune salvată.")}</p>`
        : `<p class="muted">Nu ai încă o salvare pentru acest joc.</p>`;
    } catch {
      progressHtml = `<p class="muted">Progresul nu a putut fi citit acum.</p>`;
    }
  }

  app.innerHTML = `
    <section class="detail">
      <div class="${coverClass(game.cover)} featured-cover">
        <div class="cover-label">${escapeHtml(game.subtitle)}</div>
      </div>
      <div class="panel">
        <div class="kicker">${escapeHtml(game.genre)}</div>
        <h1>${escapeHtml(game.title)}</h1>
        <p>${escapeHtml(game.story)}</p>
        <div class="meta">
          <span class="pill">${escapeHtml(game.duration)}</span>
          ${game.tags.map((tag) => `<span class="pill">${escapeHtml(tag)}</span>`).join("")}
        </div>
        ${progressHtml}
        <div class="row-actions">
          ${game.status === "playable" ? `<a class="btn" href="${game.path}">Joacă acum</a>` : ""}
          <a class="btn ghost" href="/" data-link>Înapoi la catalog</a>
        </div>
      </div>
    </section>
  `;
}

function renderAuthForm(mode) {
  const isRegister = mode === "register";
  app.innerHTML = `
    <div class="auth-wrap">
      <form class="auth-card" id="auth-form">
        <div class="kicker">${isRegister ? "Cont nou" : "Autentificare"}</div>
        <h1>${isRegister ? "Creează un cont" : "Intră în Amvil Games"}</h1>
        <p>${isRegister ? "Contul păstrează biblioteca și salvările din jocuri." : "Folosește username-ul sau emailul."}</p>
        ${isRegister ? `
          <label for="username">Username</label>
          <input id="username" name="username" autocomplete="username" required minlength="3" maxlength="24" />
          <label for="email">Email</label>
          <input id="email" name="email" type="email" autocomplete="email" required />
          <label for="displayName">Nume afișat</label>
          <input id="displayName" name="displayName" maxlength="40" />
        ` : `
          <label for="login">Username sau email</label>
          <input id="login" name="login" autocomplete="username" required />
        `}
        <label for="password">Parolă</label>
        <input id="password" name="password" type="password" autocomplete="${isRegister ? "new-password" : "current-password"}" required minlength="8" />
        <div class="form-actions">
          <button class="btn" type="submit">${isRegister ? "Creează contul" : "Intră"}</button>
          <a class="btn ghost" href="${isRegister ? "/login" : "/register"}" data-link>${isRegister ? "Am deja cont" : "Vreau cont nou"}</a>
        </div>
        <div id="form-msg"></div>
      </form>
    </div>
  `;

  document.getElementById("auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const msg = document.getElementById("form-msg");
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    msg.innerHTML = "";
    const fields = Object.fromEntries(new FormData(form).entries());
    try {
      const result = isRegister ? await api.register(fields) : await api.login(fields);
      state.user = result.user;
      navigate("/biblioteca");
    } catch (error) {
      msg.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
    } finally {
      button.disabled = false;
    }
  });
}

async function renderLibrary() {
  if (!state.user) {
    app.innerHTML = `
      <div class="empty">
        Biblioteca se deschide după autentificare.
        <div class="row-actions">
          <a class="btn" href="/login" data-link>Intră</a>
          <a class="btn ghost" href="/register" data-link>Cont nou</a>
        </div>
      </div>
    `;
    return;
  }

  const catalogIds = new Set(state.catalog.games.map((game) => game.id));
  const { items } = await api.library();
  const visible = items.filter((item) => catalogIds.has(item.gameId));

  if (!visible.length) {
    app.innerHTML = `
      <div class="section-head"><div><div class="kicker">Progres</div><h1>Bibliotecă</h1></div></div>
      <div class="empty">
        Nu ai început încă niciun joc pe acest cont.
        <div class="row-actions"><a class="btn" href="/" data-link>Deschide catalogul</a></div>
      </div>
    `;
    return;
  }

  app.innerHTML = `
    <div class="section-head"><div><div class="kicker">Progres</div><h1>Bibliotecă</h1></div></div>
    <div class="library-list">
      ${visible
        .map(
          (item) => `
        <article class="library-item">
          <div class="${coverClass(item.cover)}"></div>
          <div>
            <h3>${escapeHtml(item.title)}</h3>
            <p class="muted">${escapeHtml(statusLabel(item.status))} · ${escapeHtml(item.summary || "Sesiune salvată")}</p>
          </div>
          ${item.path ? `<a class="btn" href="${item.path}">Continuă</a>` : ""}
        </article>`
        )
        .join("")}
    </div>
  `;
}

function renderProfile() {
  if (!state.user) {
    app.innerHTML = `
      <div class="empty">
        Profilul cere un cont.
        <div class="row-actions">
          <a class="btn" href="/login" data-link>Intră</a>
        </div>
      </div>
    `;
    return;
  }

  app.innerHTML = `
    <form class="panel" id="profile-form" style="max-width:640px">
      <div class="kicker">Cont</div>
      <h1>${escapeHtml(state.user.displayName)}</h1>
      <p class="muted">@${escapeHtml(state.user.username)} · ${escapeHtml(state.user.email)}</p>
      <label for="displayName">Nume afișat</label>
      <input id="displayName" name="displayName" value="${escapeHtml(state.user.displayName)}" maxlength="40" />
      <label for="bio">Bio</label>
      <textarea id="bio" name="bio" maxlength="280">${escapeHtml(state.user.bio)}</textarea>
      <div class="form-actions">
        <button class="btn" type="submit">Salvează profilul</button>
      </div>
      <div id="form-msg"></div>
    </form>
  `;

  document.getElementById("profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const msg = document.getElementById("form-msg");
    const fields = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const result = await api.updateProfile(fields);
      state.user = result.user;
      msg.innerHTML = `<div class="notice">Profilul a fost actualizat.</div>`;
      renderAuth();
    } catch (error) {
      msg.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
    }
  });
}

async function render() {
  renderAuth();
  renderNav();
  topbar.classList.remove("open");
  const current = path();
  try {
    if (current === "/") renderHome();
    else if (current === "/login") renderAuthForm("login");
    else if (current === "/register") renderAuthForm("register");
    else if (current === "/biblioteca") await renderLibrary();
    else if (current === "/profil") renderProfile();
    else if (current.startsWith("/joc/")) await renderGame(current.split("/")[2]);
    else app.innerHTML = `<div class="empty">Pagina nu există.</div>`;
  } catch (error) {
    app.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  }
}

document.body.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : event.target.parentElement;
  if (!target) return;
  if (target.closest("#nav-toggle")) {
    topbar.classList.toggle("open");
    return;
  }
  const link = target.closest("a[data-link]");
  if (!link) return;
  event.preventDefault();
  navigate(link.getAttribute("href"));
});

window.addEventListener("popstate", render);

async function boot() {
  initTheme();
  const [catalog, me] = await Promise.all([api.catalog(), api.me()]);
  state.catalog = catalog;
  state.user = me.user;
  await render();
}

boot();
