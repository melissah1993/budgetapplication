# Ticket 1 — Light-theme design tokens

Read `docs/design-refresh-00-overview.md` first for constraints that apply to every ticket in this series.

## Context

Mission Control currently only renders in dark mode (`data-color-mode="dark"` is hardcoded in `src/app/layout.tsx`). Primer Primitives already ships `light.css`, `dark.css`, and `dark-dimmed.css` (all imported in `src/app/globals.css`), so a light theme mostly exists — it's just never selected, and its default accent/semantic colors haven't been tuned for this product.

This ticket only prepares the tokens. It does **not** flip the active theme (that's Ticket 2) and does **not** touch any component markup.

## Scope

1. Add a light-theme override layer on top of Primer's shipped `light.css`, setting:
   - **Brand/accent** — a deep, sophisticated blue or blue-green (your choice of exact hue; avoid a bright/saturated blue). This repoints `fgColor-accent` / `bgColor-accent-emphasis` and related accent tokens for the light theme only. Do not change the dark theme's accent.
   - **Success** (healthy, funded, on track) — a financial green, not a bright/neon green.
   - **Warning/attention** (approaching threshold, off trajectory but recoverable) — amber.
   - **Danger** (overdue, deficit, destructive) — a muted red, not alarm-red.
   - **Info** — can share the accent token; don't introduce a second blue.
   - Canvas/surface: warm off-white background (`bgColor-default`), white card surfaces, deep charcoal/near-black primary text (`fgColor-default`), muted neutral gray secondary text (`fgColor-muted`), subtle neutral gray borders (`borderColor-default`, `borderColor-muted`).
2. Add a documented spacing scale as CSS custom properties: `--mc-space-1` through `--mc-space-8` mapped to 4/8/12/16/24/32/48/64px. These are additive — don't rip out existing rem values from `.module.css` files in this ticket; later tickets that touch those files will migrate to this scale as they go.
3. Add two radius tokens: `--mc-radius-control` (~6–8px, for inputs/buttons/badges) and `--mc-radius-surface` (~12px, for cards/panels).
4. Add a `--mc-font-tabular: var(--fontStack-monospace, inherit)`-style numeric variant is **not** needed — tabular numerals are handled via `font-variant-numeric: tabular-nums`, which is already used correctly in `surface.module.css`. Just confirm this is consistent; don't invent a new mechanism.
5. Define (as a comment block or a short section in `docs/ui-tracking.md`, not as unused CSS) the typography scale roles: Display, H1, H2, H3, Body, Small, Label, Financial Metric, Table Numeric — mapping each to a concrete size/weight/line-height using Primer's existing type primitives (`@primer/primitives/dist/css/base/typography/typography.css` / functional typography) rather than inventing new sizes from scratch. Financial Metric should match the existing `.statBig` pattern in `src/components/ui/surface.module.css` (`clamp(2.25rem, 6vw, 3rem)`, weight 600, `tabular-nums`) — just give it a name and a token, don't change its values yet.

## Files

- `src/app/globals.css` — add the light-theme override block and the new spacing/radius custom properties.
- New file `src/styles/tokens.css` is acceptable if you'd rather keep the override block separate from `globals.css`'s import list — import it after the Primer theme imports, before the `html, body` rule.
- `docs/ui-tracking.md` — update the "Design System Tracker" table: set Typography, Spacing scale, Radius, and Accent color rows to reflect what you defined (status → "Defined", decision → brief description). Leave "Light mode" row as "TBD" — that flips in Ticket 2.

## Verification note (found while building this ticket)

Toggling `data-color-mode="light"` on `<html>` alone does **not** visibly change anything, and that's not a bug in these tokens — it's because `src/components/providers.tsx` wraps the entire app in Primer React's `<ThemeProvider colorMode="night" ...>`, which renders its own inner `<div data-component="ThemeProvider" data-color-mode="dark" data-light-theme="light" data-dark-theme="dark">` wrapper around everything in `<body>`. Primer's `dark.css` theme rule matches that inner div directly and re-declares every token on it, which overrides whatever `<html>` says for the entire app (custom properties declared directly on an element always win over an inherited value from an ancestor, regardless of `<html>`'s own attributes). `<html>`'s attribute only matters for the two children between it and that wrapper.

To verify this ticket's tokens by hand, toggle the attribute on the actual `ThemeProvider` div, not `<html>`:

```js
document
  .querySelector('[data-component="ThemeProvider"]')
  .setAttribute("data-color-mode", "light");
```

This was verified during Ticket 1 (login screen, dev server): every token resolved to the exact value defined above (`--bgColor-default: #faf8f4`, `--fgColor-accent: #1e4a6e`, `--fgColor-success: #1c7a4b`, `--fgColor-attention: #8a5a00`, `--fgColor-danger: #9b3a3a`, `--mc-surface-card: #fff`, `--mc-space-4: 1rem`, `--mc-radius-surface: .75rem`), and every Primer-component-rendered surface (cards, text, borders) switched to the correct light palette with zero component changes. The page's own hand-rolled starfield/gradient styling didn't look fully adapted yet — that's expected and is Ticket 6/7's job, not this one's.

**This has a real consequence for Ticket 2**: a cookie + `data-color-mode` on `<html>` is not sufficient to actually switch the app's theme. Ticket 2 must also make `providers.tsx`'s `ThemeProvider colorMode` prop dynamic, synced to the same preference — see the note added there.

## Acceptance criteria

- Toggling `data-color-mode="light"` on the `[data-component="ThemeProvider"]` element by hand in devtools (nothing wires this up for real users yet — that's Ticket 2) shows the new brand-correct light palette rendering through existing Primer components, with no component code changes required.
- Dark mode is pixel-unchanged — do not touch any `dark.css` or `dark-dimmed.css` override.
- No `.tsx` file is modified in this ticket.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check` pass. (No test changes expected — this is CSS-only.)
- `docs/ui-tracking.md`'s Design System Tracker table reflects the new decisions.

## Must NOT change

- Any component markup or `.tsx` file.
- The dark or dark-dimmed theme values.
- The active `data-color-mode` (stays `"dark"` until Ticket 2).
- Any financial copy or terminology.
