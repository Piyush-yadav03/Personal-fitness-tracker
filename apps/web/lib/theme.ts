export const THEME_STORAGE_KEY = "theme";

export type Theme = "dark" | "light";

export const THEMES: Theme[] = ["dark", "light"];

/**
 * Inline script for `<head>`. Runs synchronously during HTML parsing — before
 * the browser paints — so a saved light preference never flashes dark first.
 * `try/catch` covers browsers where `localStorage` is unavailable.
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="dark"||t==="light")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    /* localStorage unavailable (private mode, blocked storage) — use the default. */
  }
  return "dark";
}

/**
 * Inline script for the theme switch itself. The `<head>` script above fixes the
 * document, but the switch also renders `aria-pressed` per option, and the
 * server has no way to know which one is right. This corrects those attributes
 * in the served HTML — again before the browser paints — so the DOM already
 * agrees with what the component's lazy state initializer computes on hydration.
 */
export function themeSyncScript(groupId: string) {
  return `{var g=document.getElementById(${JSON.stringify(groupId)});if(g){var t="dark";try{var s=localStorage.getItem("${THEME_STORAGE_KEY}");if(s==="dark"||s==="light")t=s}catch(e){}g.querySelectorAll("[data-theme-value]").forEach(function(b){b.setAttribute("aria-pressed",b.getAttribute("data-theme-value")===t?"true":"false")})}}`;
}
