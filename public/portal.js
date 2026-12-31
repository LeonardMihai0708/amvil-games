'use strict';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ALLOWED_SVG_TAGS = new Set(['rect', 'circle', 'path', 'polygon', 'line']);
const ALLOWED_SVG_ATTRS = new Set([
  'x',
  'y',
  'width',
  'height',
  'rx',
  'ry',
  'cx',
  'cy',
  'r',
  'd',
  'points',
  'x1',
  'y1',
  'x2',
  'y2',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
]);

const CATEGORY_LABELS = {
  all: 'Toate',
  arcade: 'Arcade',
  puzzle: 'Puzzle',
  action: 'Acțiune',
  reflex: 'Reflex',
};

const basePath =
  document.querySelector('meta[name="games-base-path"]')?.getAttribute('content') ?? '';
const apiStyle =
  document.querySelector('meta[name="games-api-style"]')?.getAttribute('content') ?? 'rest';

function getCatalogEndpoint() {
  return apiStyle === 'php' ? 'api.php?action=games' : `${basePath}/api/games`;
}

function getSessionEndpoint(gameId) {
  const id = encodeURIComponent(gameId);
  return apiStyle === 'php'
    ? `api.php?action=session&id=${id}`
    : `${basePath}/api/games/${id}/session`;
}

const gamesGrid = document.getElementById('games-grid');
const resultsCount = document.getElementById('results-count');
const resultsStatus = document.getElementById('results-status');
const portalError = document.getElementById('portal-error');
const emptyState = document.getElementById('empty-state');
const searchInput = document.getElementById('game-search');
const categoryButtons = Array.from(document.querySelectorAll('.cat-btn'));

const playerDialog = document.getElementById('player-dialog');
const playerTitle = document.getElementById('player-title');
const playerMeta = document.getElementById('player-meta');
const playerStage = document.getElementById('player-stage');
const playerFrame = document.getElementById('player-frame');
const playerLoading = document.getElementById('player-loading');
const playerError = document.getElementById('player-error');
const playerControlsHint = document.getElementById('player-controls-hint');
const playerRestartBtn = document.getElementById('player-restart');
const playerFullscreenBtn = document.getElementById('player-fullscreen');

let allGames = [];
let activeCategory = 'all';
let activeGame = null;
let announceTimer = null;

// Fallback progresiv pentru light-dismiss pe browsere fără dialog.closedBy
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const isOutside = (e, dlg) => {
    const r = dlg.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };
  let pressedOutside = false;
  playerDialog.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e, playerDialog);
  });
  playerDialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e, playerDialog)) {
      playerDialog.close('backdrop');
    }
    pressedOutside = false;
  });
}

// Descurajare UX împotriva salvării directe din shell-ul playerului
playerStage.addEventListener('contextmenu', (e) => e.preventDefault());

/**
 * Construiește o pictogramă SVG sigură (fără innerHTML, compatibilă Trusted Types).
 * @param {Record<string, unknown> | null} iconDef
 */
function buildSafeIconSvg(iconDef) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'game-thumb');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 160 100');
  svg.setAttribute('width', '160');
  svg.setAttribute('height', '100');

  const shapes =
    iconDef && Array.isArray(iconDef.shapes) ? iconDef.shapes : [];

  if (shapes.length === 0) {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '80');
    circle.setAttribute('cy', '50');
    circle.setAttribute('r', '26');
    circle.setAttribute('fill', '#38bdf8');
    svg.appendChild(circle);
    return svg;
  }

  for (const shape of shapes) {
    if (!shape || typeof shape.tag !== 'string' || !ALLOWED_SVG_TAGS.has(shape.tag)) {
      continue;
    }
    const el = document.createElementNS(SVG_NS, shape.tag);
    if (shape.attrs && typeof shape.attrs === 'object') {
      for (const [k, v] of Object.entries(shape.attrs)) {
        if (ALLOWED_SVG_ATTRS.has(k) && (typeof v === 'string' || typeof v === 'number')) {
          el.setAttribute(k, String(v));
        }
      }
    }
    svg.appendChild(el);
  }
  return svg;
}

/**
 * Construiește un card semantic de joc folosind exclusiv DOM API (fără innerHTML).
 * @param {Record<string, unknown>} game
 */
function createGameCardElement(game) {
  const li = document.createElement('li');
  if (game.featured) {
    li.classList.add('is-featured');
  }

  const article = document.createElement('article');
  article.className = `game-card accent-${game.accent || 'cyan'}`;

  const svg = buildSafeIconSvg(game.icon);

  const header = document.createElement('header');
  header.className = 'game-card-header';

  const heading = document.createElement('h2');
  heading.textContent = String(game.title);

  const badge = document.createElement('span');
  badge.className = 'game-badge';
  badge.textContent = CATEGORY_LABELS[game.category] || String(game.category);

  header.append(heading, badge);

  const desc = document.createElement('p');
  desc.className = 'game-desc';
  desc.textContent = String(game.description || 'Mini-joc HTML5 protejat.');

  const footer = document.createElement('footer');
  footer.className = 'game-card-footer';

  const sourceTag = document.createElement('span');
  sourceTag.className = 'game-source-tag';
  sourceTag.textContent =
    game.protectedSource === 'encrypted-vault' ? 'Vault criptat' : 'Stream izolat';

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'card-play-btn';
  playBtn.textContent = 'Joacă ';
  const srOnlyTitle = document.createElement('span');
  srOnlyTitle.className = 'visually-hidden';
  srOnlyTitle.textContent = String(game.title);
  playBtn.appendChild(srOnlyTitle);

  playBtn.addEventListener('click', () => {
    void launchGame(game);
  });

  footer.append(sourceTag, playBtn);
  article.append(svg, header, desc, footer);
  li.appendChild(article);
  return li;
}

function renderCatalog(announce = false) {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = allGames.filter((g) => {
    const catOk = activeCategory === 'all' || g.category === activeCategory;
    const queryOk =
      !query ||
      String(g.title).toLowerCase().includes(query) ||
      String(g.description).toLowerCase().includes(query) ||
      String(CATEGORY_LABELS[g.category] || g.category)
        .toLowerCase()
        .includes(query);
    return catOk && queryOk;
  });

  const nodes = filtered.map(createGameCardElement);
  gamesGrid.replaceChildren(...nodes);

  const countText =
    filtered.length === 1
      ? '1 joc disponibil'
      : `${filtered.length} jocuri disponibile`;
  resultsCount.textContent = countText;
  emptyState.hidden = filtered.length > 0;

  if (announce) {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      resultsStatus.textContent = countText;
    }, 220);
  }
}

async function startIsolatedGameSession(game) {
  playerLoading.hidden = false;
  playerError.hidden = true;
  playerError.textContent = '';
  playerFrame.src = 'about:blank';

  try {
    const resp = await fetch(getSessionEndpoint(game.id), {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
      },
    });

    const payload = await resp.json().catch(() => ({}));
    if (!resp.ok || !payload.playUrl) {
      throw new Error(
        payload.error || 'Nu s-a putut inițializa sesiunea securizată.'
      );
    }

    playerFrame.src = payload.playUrl;
  } catch (err) {
    playerLoading.hidden = true;
    playerError.textContent = err.message;
    playerError.hidden = false;
  }
}

async function launchGame(game) {
  activeGame = game;
  playerTitle.textContent = String(game.title);
  const catLabel = CATEGORY_LABELS[game.category] || String(game.category);
  const sourceLabel =
    game.protectedSource === 'encrypted-vault'
      ? 'Vault criptat AES-256-GCM'
      : 'Stream izolat';
  playerMeta.textContent = `${catLabel} • ${sourceLabel}`;
  playerControlsHint.textContent = game.controls
    ? `Controale: ${game.controls}`
    : 'Controale: Tastatură / Mouse';
  playerFrame.setAttribute('title', `${game.title} — fereastră de joc`);

  if (!playerDialog.open) {
    playerDialog.showModal();
  }
  await startIsolatedGameSession(game);
}

playerFrame.addEventListener('load', () => {
  if (playerFrame.getAttribute('src') && playerFrame.src !== 'about:blank') {
    playerLoading.hidden = true;
  }
});

playerDialog.addEventListener('close', () => {
  // Resetare returnValue conform ghidului <dialog> și oprire imediată joc
  playerDialog.returnValue = '';
  playerFrame.src = 'about:blank';
  playerLoading.hidden = true;
  playerError.hidden = true;
  activeGame = null;
});

playerRestartBtn.addEventListener('click', () => {
  if (activeGame) {
    void startIsolatedGameSession(activeGame);
  }
});

playerFullscreenBtn.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (playerStage.requestFullscreen) {
      await playerStage.requestFullscreen();
    }
  } catch {
    // Fullscreen refuzat de browser; ignorăm grațios
  }
});

for (const btn of categoryButtons) {
  btn.addEventListener('click', () => {
    activeCategory = btn.dataset.category || 'all';
    for (const other of categoryButtons) {
      other.setAttribute('aria-pressed', other === btn ? 'true' : 'false');
    }
    renderCatalog(true);
  });
}

searchInput.addEventListener('input', () => {
  renderCatalog(true);
});

async function loadCatalog() {
  try {
    const resp = await fetch(getCatalogEndpoint(), {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      throw new Error('Catalogul jocurilor nu a putut fi încărcat.');
    }
    const data = await resp.json();
    allGames = Array.isArray(data.games) ? data.games : [];
    renderCatalog(false);
  } catch (err) {
    portalError.textContent = err.message;
    portalError.hidden = false;
    resultsCount.textContent = 'Eroare la încărcare';
  }
}

void loadCatalog();
