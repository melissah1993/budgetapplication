"use client";

import { ThemeProvider, BaseStyles } from "@primer/react";
import { StyledComponentsRegistry } from "./styled-components-registry";
import {
  resolveThemeProviderColorMode,
  type ColorModePreference,
} from "@/lib/theme/color-mode";

/**
 * App-wide Primer providers. The theme attributes that the @primer/primitives
 * theme CSS keys off of (data-color-mode / data-light-theme / data-dark-theme)
 * are set on <html> in app/layout.tsx so the document background resolves too.
 * ThemeProvider renders its own inner wrapper with the same data-color-mode
 * attribute, driven by this colorMode prop rather than inherited from <html>
 * — so it must be kept in sync with <html>'s value, which app/layout.tsx does
 * by passing the same resolved preference down as this prop (see
 * docs/design-refresh-02-theme-toggle.md for why both are needed).
 */
export function Providers({
  children,
  colorMode,
}: {
  children: React.ReactNode;
  colorMode: ColorModePreference;
}) {
  return (
    <StyledComponentsRegistry>
      <ThemeProvider
        colorMode={resolveThemeProviderColorMode(colorMode)}
        dayScheme="light"
        nightScheme="dark"
        preventSSRMismatch
      >
        <BaseStyles>{children}</BaseStyles>
      </ThemeProvider>
    </StyledComponentsRegistry>
  );
}
