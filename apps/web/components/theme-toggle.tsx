"use client";

import { useId, useLayoutEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

import { InlineScript } from "@/components/inline-script";
import { THEME_STORAGE_KEY, THEMES, readStoredTheme, themeSyncScript, type Theme } from "@/lib/theme";

export function ThemeToggle() {
  const groupId = useId();

  // A lazy initializer reading the same source as the two inline scripts, so
  // the very first client render is already correct and no effect has to set
  // state afterwards. On the server there is no localStorage and this returns
  // the same default the document is served with.
  const [theme, setTheme] = useState<Theme>(() => (typeof window === "undefined" ? "dark" : readStoredTheme()));

  // Runs before paint. React's Strict Mode remount in development resets
  // <html> to the attributes it manages from JSX, clearing the one the <head>
  // script set — so re-apply it here. A no-op in production, but the Playwright
  // suites run against `npm run dev`, where that remount does happen.
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", readStoredTheme());
  }, []);

  function choose(next: Theme) {
    document.documentElement.setAttribute("data-theme", next);
    setTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* The preference just won't persist. */
    }
  }

  return (
    <>
      {/* `.theme-switch` draws the selected option from <html data-theme>, so the
          pre-hydration paint already highlights the right one. `aria-pressed` is
          the one thing CSS cannot set, which is what the script below is for. */}
      <div className="segmented theme-switch" role="group" aria-label="Appearance" id={groupId}>
        {THEMES.map((option) => (
          <button
            key={option}
            type="button"
            data-theme-value={option}
            aria-pressed={option === theme}
            suppressHydrationWarning
            onClick={() => choose(option)}
          >
            {option === "dark" ? <Moon size={13} aria-hidden /> : <Sun size={13} aria-hidden />}
            <span style={{ marginLeft: 6 }}>{option === "dark" ? "Dark" : "Light"}</span>
          </button>
        ))}
      </div>
      <InlineScript html={themeSyncScript(groupId)} />
    </>
  );
}
