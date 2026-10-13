export type ColorModePreference = "light" | "dark" | "auto";

export const COLOR_MODE_COOKIE = "mc-color-mode";

/** Deep space (dark) is the brand default — see docs/ui-tracking.md. */
export const DEFAULT_COLOR_MODE: ColorModePreference = "dark";

export function isColorModePreference(
  value: unknown,
): value is ColorModePreference {
  return value === "light" || value === "dark" || value === "auto";
}

/**
 * Primer React's ThemeProvider takes "day" / "night" / "auto", not our
 * light/dark/auto preference values. It renders its own inner wrapper that
 * re-declares every design token based on this prop, independent of
 * data-color-mode on <html> — see docs/design-refresh-02-theme-toggle.md.
 */
export function resolveThemeProviderColorMode(
  mode: ColorModePreference,
): "day" | "night" | "auto" {
  if (mode === "light") return "day";
  if (mode === "dark") return "night";
  return "auto";
}
