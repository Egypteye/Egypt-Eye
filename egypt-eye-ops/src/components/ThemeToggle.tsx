"use client";

import { useEffect, useState, useTransition } from "react";
import { setThemeAction } from "@/app/(app)/theme-actions";
import { THEMES, THEME_COOKIE, THEME_HINTS, THEME_LABELS, isTheme, type Theme } from "@/lib/theme";

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // cookies blocked: the choice still lasts for this page, and the database keeps it
  }
}

/**
 * Light / Dark / Auto. The choice is applied at once, then saved to the person's
 * own account. `saved` is what the account already holds: if it differs from
 * what this device shows (the person changed it on another device), this device
 * catches up.
 */
export function ThemeToggle({ current, saved }: { current: Theme; saved: Theme | null }) {
  const [theme, setTheme] = useState<Theme>(saved ?? current);
  const [, start] = useTransition();

  useEffect(() => {
    if (saved && isTheme(saved) && saved !== document.documentElement.dataset.theme) {
      apply(saved);
    }
  }, [saved]);

  function choose(next: Theme) {
    setTheme(next);
    apply(next);
    start(async () => {
      await setThemeAction(next);
    });
  }

  return (
    <div role="group" aria-label="Colour theme" data-testid="theme-toggle" className="inline-flex rounded-full border border-line bg-sand p-0.5 shadow-sm">
      {THEMES.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => choose(t)}
          aria-pressed={theme === t}
          aria-label={THEME_HINTS[t]}
          title={THEME_HINTS[t]}
          data-theme-option={t}
          className={`min-h-8 rounded-full px-2 text-xs sm:px-2.5 font-semibold transition ${theme === t ? "bg-brand text-on-brand" : "text-ink-soft hover:bg-wash"}`}
        >
          {THEME_LABELS[t]}
        </button>
      ))}
    </div>
  );
}
