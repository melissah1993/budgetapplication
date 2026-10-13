"use client";

import { useOptimistic, useSyncExternalStore, useTransition } from "react";
import { MoonIcon, SunIcon } from "@primer/octicons-react";
import { setColorModePreference } from "@/server/actions/preferences";
import type { ColorModePreference } from "@/lib/theme/color-mode";
import styles from "./theme-toggle.module.css";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeToSystemScheme(onChange: () => void) {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * One-click light/dark switch for page headers. Writes the same
 * `mc-color-mode` cookie as Settings → Appearance; "Match system" is only
 * offered there, so choosing here replaces it with an explicit theme.
 */
export function ThemeToggle({
  mode,
  className,
  labelClassName,
}: {
  mode: ColorModePreference;
  /** Replaces the default icon-button styling, e.g. a sidebar row. */
  className?: string;
  /** When set, the target theme's name is shown beside the icon. */
  labelClassName?: string;
}) {
  const [optimisticMode, setOptimisticMode] = useOptimistic(mode);
  const [, startTransition] = useTransition();
  // Only consulted for "auto". The server can't know the OS setting, so it
  // assumes dark (the brand default) until the client corrects it.
  const systemPrefersDark = useSyncExternalStore(
    subscribeToSystemScheme,
    () => window.matchMedia(DARK_QUERY).matches,
    () => true,
  );

  const isDark =
    optimisticMode === "dark" ||
    (optimisticMode === "auto" && systemPrefersDark);
  const next: ColorModePreference = isDark ? "light" : "dark";
  const label = `Switch to ${next} theme`;

  function handleClick() {
    startTransition(async () => {
      setOptimisticMode(next);
      const formData = new FormData();
      formData.set("mode", next);
      await setColorModePreference(formData);
    });
  }

  return (
    <button
      type="button"
      className={className ?? styles.toggle}
      aria-label={label}
      title={label}
      onClick={handleClick}
    >
      {isDark ? <SunIcon size={16} /> : <MoonIcon size={16} />}
      {labelClassName ? (
        <span className={labelClassName}>
          {isDark ? "Light theme" : "Dark theme"}
        </span>
      ) : null}
    </button>
  );
}
