import { escapeHtml } from './portal-html.mjs';

/**
 * Împiedică închiderea prematură a tag-ului <style> din CSS-ul jocului.
 * @param {string} css
 * @returns {string}
 */
function sanitizeCssBlock(css) {
  return String(css).replace(/<\/style/gi, '\\3c /style');
}

/**
 * Împiedică închiderea prematură a tag-ului <script> din JS-ul jocului.
 * @param {string} js
 * @returns {string}
 */
function sanitizeScriptBlock(js) {
  return String(js).replace(/<\/(script)/gi, '<\\/$1');
}

/**
 * Împachetează jocul într-un document HTML izolat, auto-suficient, fără cereri externe,
 * cu protecție CSP strictă și descurajare a salvării directe.
 * @param {{ title: string, html: string, css: string, js: string }} bundle
 * @param {string} nonce
 * @returns {string}
 */
export function renderPlayerFrameHtml(bundle, nonce) {
  const safeTitle = escapeHtml(bundle.title);
  const safeNonce = escapeHtml(nonce);
  const safeCss = sanitizeCssBlock(bundle.css);
  const safeJs = sanitizeScriptBlock(bundle.js);

  return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle} | AMVIL GAMES Player</title>
  <link rel="icon" href="data:,">
  <style nonce="${safeNonce}">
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
    ${safeCss}
  </style>
</head>
<body>
  ${bundle.html}
  <script nonce="${safeNonce}">
    'use strict';
    (() => {
      // Măsuri UX de descurajare a salvării / inspectării accidentale în player
      document.addEventListener('contextmenu', (e) => e.preventDefault());
      document.addEventListener('dragstart', (e) => e.preventDefault());
      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && ['s', 'S', 'u', 'U'].includes(e.key)) {
          e.preventDefault();
        }
      });
    })();

    (() => {
      ${safeJs}
    })();
  </script>
</body>
</html>
`;
}
