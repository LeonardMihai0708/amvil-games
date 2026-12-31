const STORAGE_KEY = "amvil-theme";
const LEGACY_STORAGE_KEY = "coloane-theme";

export function getTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function applyTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  localStorage.setItem(STORAGE_KEY, next);
  updateToggle();
}

export function toggleTheme() {
  applyTheme(getTheme() === "dark" ? "light" : "dark");
}

export function updateToggle() {
  const button = document.getElementById("theme-toggle");
  if (!button) return;
  const dark = getTheme() === "dark";
  button.textContent = dark ? "Luminat" : "Întunecat";
  button.setAttribute("aria-pressed", dark ? "true" : "false");
  button.title = dark ? "Treci pe fundal luminat" : "Treci pe fundal întunecat";
}

export function initTheme() {
  if (!document.documentElement.dataset.theme) {
    const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    applyTheme(saved === "dark" || saved === "light" ? saved : "light");
  } else {
    updateToggle();
  }

  document.getElementById("theme-toggle")?.addEventListener("click", toggleTheme);
}
