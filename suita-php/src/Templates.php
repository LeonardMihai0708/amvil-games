<?php
declare(strict_types=1);

final class Templates
{
    public static function esc(string $val): string
    {
        return htmlspecialchars($val, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    public static function renderPortalHtml(string $nonce, int $totalGames, int $vaultCount): string
    {
        $safeNonce = self::esc($nonce);
        $vaultLabel = $vaultCount > 0 ? " ({$vaultCount} în vault criptat)" : '';

        return <<<HTML
<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="games-base-path" content="">
  <meta name="games-api-style" content="php">
  <meta name="color-scheme" content="dark light">
  <title>AMVIL GAMES — Modul de Jocuri Protejat</title>
  <link rel="icon" type="image/png" href="logo.png">
  <link rel="stylesheet" href="assets/portal.css">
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
          <span>{$totalGames} jocuri{$vaultLabel}</span>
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
      <strong>AMVIL GAMES — Mod de protecție activ:</strong>
      Fără endpoint-uri de descărcare, fișiere brute ascunse, ticket-uri HMAC de unică folosință,
      redare în <code>&lt;iframe sandbox="allow-scripts"&gt;</code> fără <code>allow-downloads</code> și suport
      pentru pachete criptate <code>AES-256-GCM</code> în folderul protejat <code>fisiere/vault</code>.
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

  <script nonce="{$safeNonce}" type="module" src="assets/portal.js"></script>
</body>
</html>
HTML;
    }

    /**
     * @param array<string, mixed> $bundle
     */
    public static function renderPlayerFrameHtml(array $bundle, string $nonce): string
    {
        $safeTitle = self::esc((string) $bundle['title']);
        $safeNonce = self::esc($nonce);
        $safeCss = (string) preg_replace('/<\/style/i', '\\3c /style', (string) $bundle['css']);
        $safeJs = (string) preg_replace('/<\/(script)/i', '<\\/$1', (string) $bundle['js']);
        $html = (string) $bundle['html'];

        return <<<HTML
<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{$safeTitle} | AMVIL GAMES Player</title>
  <link rel="icon" href="data:,">
  <style nonce="{$safeNonce}">
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      inline-size: 100%;
      block-size: 100%;
      background: #0d0a1f;
      color: #f8fafc;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      overflow: auto;
      user-select: none;
      -webkit-user-select: none;
    }
    body {
      display: grid;
      place-items: center;
      padding: 12px;
    }
    canvas {
      display: block;
      max-inline-size: 100%;
      max-block-size: 100%;
      touch-action: none;
    }
    {$safeCss}
  </style>
</head>
<body>
  {$html}
  <script nonce="{$safeNonce}">
    'use strict';
    (() => {
      document.addEventListener('contextmenu', (e) => e.preventDefault());
      document.addEventListener('dragstart', (e) => e.preventDefault());
      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && ['s', 'S', 'u', 'U'].includes(e.key)) {
          e.preventDefault();
        }
      });
    })();

    (() => {
      {$safeJs}
    })();
  </script>
</body>
</html>
HTML;
    }
}
