/**
 * Escapează text și atribute HTML pentru prevenirea XSS.
 * @param {string} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generează pagina principală a portalului gen Friv cu nonce CSP per-cerere.
 * @param {{ nonce: string, basePath: string, totalGames: number, vaultCount: number }} ctx
 * @returns {string}
 */
export function renderPortalHtml({ nonce, basePath, totalGames, vaultCount }) {
  const safeBase = escapeHtml(basePath);
  const safeNonce = escapeHtml(nonce);

  return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="games-base-path" content="${safeBase}">
  <meta name="games-api-style" content="rest">
  <meta name="color-scheme" content="dark light">
  <title>AMVIL GAMES — Modul de Jocuri Protejat</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23120e29'/%3E%3Cpath d='M8 12c0-2 1.5-3.5 3.5-3.5h9c2 0 3.5 1.5 3.5 3.5v8c0 2-1.5 3.5-3.5 3.5h-2L16 20l-2.5 3.5h-2C9.5 23.5 8 22 8 20v-8z' fill='%2338bdf8'/%3E%3C/svg%3E">
  <link rel="stylesheet" href="${safeBase}/assets/portal.css">
</head>
<body>
  <a href="#catalog-heading" class="skip-link">Sari la catalogul de jocuri</a>

  <header class="site-header">
    <div class="header-inner">
      <div class="brand">
        <svg class="brand-logo" aria-hidden="true" viewBox="0 0 40 40" width="40" height="40">
          <rect x="2" y="2" width="36" height="36" rx="10" fill="currentColor" opacity="0.16"/>
          <path d="M12 15c0-2.2 1.8-4 4-4h8c2.2 0 4 1.8 4 4v10c0 2.2-1.8 4-4 4h-2l-2-3-2 3h-2c-2.2 0-4-1.8-4-4V15Z" fill="currentColor"/>
          <circle cx="16.5" cy="19" r="1.8" fill="#120e29"/>
          <circle cx="23.5" cy="19" r="1.8" fill="#120e29"/>
        </svg>
        <div>
          <p class="brand-name">AMVIL GAMES</p>
          <p class="brand-tagline">Arcade Web • Streaming izolat fără descărcare directă</p>
        </div>
      </div>

      <div class="header-controls">
        <search class="search-box">
          <label for="game-search" class="visually-hidden">Caută joc după nume sau gen</label>
          <input
            type="search"
            id="game-search"
            name="q"
            placeholder="Caută jocuri..."
            autocomplete="off"
          >
        </search>

        <div class="shield-pill" title="Jocurile rulează în iframe izolat cu ticket-uri de unică folosință">
          <span class="shield-dot" aria-hidden="true"></span>
          <span>${Number(totalGames)} jocuri${vaultCount > 0 ? ` (${Number(vaultCount)} în vault criptat)` : ''}</span>
        </div>
      </div>
    </div>

    <nav class="category-nav" aria-label="Categorii jocuri">
      <ul class="category-list">
        <li><button type="button" class="cat-btn" data-category="all" aria-pressed="true">Toate</button></li>
        <li><button type="button" class="cat-btn" data-category="arcade" aria-pressed="false">Arcade</button></li>
        <li><button type="button" class="cat-btn" data-category="puzzle" aria-pressed="false">Puzzle</button></li>
        <li><button type="button" class="cat-btn" data-category="action" aria-pressed="false">Acțiune</button></li>
        <li><button type="button" class="cat-btn" data-category="reflex" aria-pressed="false">Reflex</button></li>
      </ul>
    </nav>
  </header>

  <main class="portal-main">
    <div class="catalog-bar">
      <h1 id="catalog-heading" tabindex="-1">Alege un joc și intră direct în acțiune</h1>
      <p id="results-count" class="results-count">Se încarcă catalogul...</p>
    </div>

    <p id="results-status" class="visually-hidden" aria-live="polite"></p>
    <p id="portal-error" class="portal-error" role="alert" hidden></p>

    <ul id="games-grid" class="games-grid" role="list"></ul>

    <p id="empty-state" class="empty-state" hidden>
      Niciun joc nu corespunde filtrului curent. Încearcă altă categorie sau șterge căutarea.
    </p>
  </main>

  <footer class="site-footer">
    <p>
      <strong>Mod de protecție activ:</strong>
      Fără endpoint-uri de descărcare, fișiere brute ascunse, ticket-uri HMAC de unică folosință,
      redare în <code>&lt;iframe sandbox="allow-scripts"&gt;</code> fără <code>allow-downloads</code> și suport
      pentru pachete criptate <code>AES-256-GCM</code> în <code>./vault</code> (ignorat de Git).
    </p>
  </footer>

  <dialog id="player-dialog" class="player-dialog" closedby="any" aria-labelledby="player-title">
    <header class="player-header">
      <div class="player-title-group">
        <h1 id="player-title" class="player-title">Joc</h1>
        <p id="player-meta" class="player-meta"></p>
      </div>
      <div class="player-actions">
        <button type="button" id="player-restart" class="player-btn">Reîncarcă</button>
        <button type="button" id="player-fullscreen" class="player-btn">Ecran complet</button>
        <form method="dialog">
          <button type="submit" value="close" class="player-btn player-btn-close" autofocus>Închide</button>
        </form>
      </div>
    </header>

    <div id="player-stage" class="player-stage">
      <div id="player-loading" class="player-loading" hidden>
        <label for="player-progress">Se pregătește sesiunea izolată...</label>
        <progress id="player-progress"></progress>
      </div>
      <p id="player-error" class="player-error" role="alert" hidden></p>
      <iframe
        id="player-frame"
        class="player-frame"
        title="Fereastră de joc protejată"
        sandbox="allow-scripts"
        referrerpolicy="no-referrer"
      ></iframe>
    </div>

    <footer class="player-footer">
      <p id="player-controls-hint" class="player-controls-hint"></p>
      <p class="player-protection-note">Sesiune izolat-protejată • Descărcarea directă este dezactivată</p>
    </footer>
  </dialog>

  <script nonce="${safeNonce}" type="module" src="${safeBase}/assets/portal.js"></script>
</body>
</html>
`;
}
