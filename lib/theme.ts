/**
 * Display preferences: theme, contrast and motion. Kept in localStorage (a
 * per-browser convenience, never sent to the server) and applied by a tiny
 * inline script before first paint, so the page never flashes the wrong theme.
 *
 *   theme     "system" | "light" | "dark"      -> class "dark" on <html>
 *   contrast  "system" | "more"                -> data-contrast="more"
 *   motion    "system" | "reduce"              -> data-motion="reduce"
 *
 * "system" follows the operating system (prefers-color-scheme,
 * prefers-contrast, prefers-reduced-motion).
 */
export type Theme = "system" | "light" | "dark";
export type Contrast = "system" | "more";
export type Motion = "system" | "reduce";
export type Display = { theme: Theme; contrast: Contrast; motion: Motion };

export const DISPLAY_KEY = "slate-display";
export const DEFAULT_DISPLAY: Display = { theme: "system", contrast: "system", motion: "system" };

/** Runs in <head>. Plain ES5, no imports: it is inlined as a string. Its hash is allowed by the CSP. */
export const THEME_SCRIPT = `(function(){try{var d=JSON.parse(localStorage.getItem("${DISPLAY_KEY}")||"{}");var m=function(q){return window.matchMedia&&matchMedia(q).matches};var r=document.documentElement;var dark=d.theme==="dark"||(d.theme!=="light"&&m("(prefers-color-scheme: dark)"));r.classList.toggle("dark",dark);if(d.contrast==="more"||m("(prefers-contrast: more)"))r.setAttribute("data-contrast","more");if(d.motion==="reduce"||m("(prefers-reduced-motion: reduce)"))r.setAttribute("data-motion","reduce")}catch(e){}})();`;

export function readDisplay(): Display {
  try {
    const raw = JSON.parse(localStorage.getItem(DISPLAY_KEY) || "{}");
    return {
      theme: ["light", "dark"].includes(raw.theme) ? raw.theme : "system",
      contrast: raw.contrast === "more" ? "more" : "system",
      motion: raw.motion === "reduce" ? "reduce" : "system",
    };
  } catch {
    return DEFAULT_DISPLAY;
  }
}

export function applyDisplay(d: Display) {
  try {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(d));
  } catch {
    // Private windows may refuse storage: the choice still applies to this page.
  }
  const r = document.documentElement;
  const m = (q: string) => window.matchMedia?.(q).matches ?? false;
  r.classList.toggle("dark", d.theme === "dark" || (d.theme !== "light" && m("(prefers-color-scheme: dark)")));
  if (d.contrast === "more" || m("(prefers-contrast: more)")) r.setAttribute("data-contrast", "more");
  else r.removeAttribute("data-contrast");
  if (d.motion === "reduce" || m("(prefers-reduced-motion: reduce)")) r.setAttribute("data-motion", "reduce");
  else r.removeAttribute("data-motion");
  window.dispatchEvent(new CustomEvent("slate-display", { detail: d }));
}

/** Whether animations should be reduced right now (OS setting or the user's choice). */
export function prefersReducedMotion() {
  if (typeof document === "undefined") return false;
  return document.documentElement.getAttribute("data-motion") === "reduce";
}
