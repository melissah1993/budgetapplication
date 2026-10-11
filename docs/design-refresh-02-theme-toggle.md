# Ticket 2 — Theme toggle + persistence

Read `docs/design-refresh-00-overview.md` first. **Depends on Ticket 1** (light-theme tokens must exist first).

## Context

`src/app/layout.tsx` currently hardcodes:

```tsx
<html lang="en" data-color-mode="dark" data-light-theme="light" data-dark-theme="dark" suppressHydrationWarning>
```

Primer's theme machinery already reads `data-color-mode` (`light` / `dark` / `auto`) plus `data-light-theme` / `data-dark-theme` to pick which theme file applies. This ticket wires up a real toggle and makes the mode persist, without changing what any component renders.

**Critical implementation detail found while building Ticket 1 — read before starting:** `<html>`'s `data-color-mode` attribute is _not_ the thing that actually controls the app's rendered theme. `src/components/providers.tsx` wraps the entire app in:

```tsx
<ThemeProvider
  colorMode="night"
  dayScheme="light"
  nightScheme="dark"
  preventSSRMismatch
>
  <BaseStyles>{children}</BaseStyles>
</ThemeProvider>
```

Primer React's `ThemeProvider` renders its own inner wrapper div (`<div data-component="ThemeProvider" data-color-mode="dark" data-light-theme="light" data-dark-theme="dark">`) around everything in `<body>`, with `data-color-mode` driven by the `colorMode` prop (`"night"` here is hardcoded, independent of whatever `<html>` says). Primer's `dark.css` stylesheet rule matches that inner div directly and re-declares every design token on it — which wins over `<html>`'s attribute for the entire app, since a custom property declared directly on an element always overrides an inherited value from an ancestor. This was confirmed directly in the browser: setting `data-color-mode="light"` on `<html>` alone produces zero visible change; setting it on the `[data-component="ThemeProvider"]` div is what actually switches every token.

**This means the toggle in this ticket must update both mechanisms together**, not just the `<html>` attribute:

1. `<html>`'s `data-color-mode` (as already planned below — still needed for the two elements between `<html>` and the `ThemeProvider` wrapper, and for correctness/consistency).
2. `providers.tsx`'s `<ThemeProvider colorMode={...}>` prop, computed from the same stored preference. Primer's `ThemeProvider` accepts `"day"` / `"night"` / `"auto"` for `colorMode` — map your stored `"light"` / `"dark"` / `"auto"` preference onto `"day"` / `"night"` / `"auto"` respectively. Since `providers.tsx` is a client component, read the preference via a prop threaded down from the server-rendered `layout.tsx` (which already reads the cookie server-side per the plan below) rather than re-reading the cookie client-side — that avoids a hydration flash where `ThemeProvider` briefly renders with the wrong `colorMode` before client JS catches up.

## Scope

1. Add a small, real "Appearance" control — not a `MissionPanel` placeholder — to the Settings route. The rest of the Settings page can remain its current `MissionPanel` placeholder for now (Settings isn't otherwise in scope); just add a real section above or alongside it for this one control. A client component with three options (Light / Dark / Match system) is sufficient — doesn't need to be fancy.
2. Persist the choice server-readably so there's no flash of the wrong theme on load. Use a cookie (not `localStorage` alone) so `src/app/layout.tsx` can read it server-side, before the page paints, and drive **both** mechanisms described above. A reasonable approach:
   - A server action (next to the existing ones in `src/server/actions/`) that sets a `mc-color-mode` cookie (`light` | `dark` | `auto`) when the user picks an option.
   - `src/app/layout.tsx` reads that cookie server-side (`cookies()` from `next/headers`), sets `data-color-mode` on `<html>` to its value (defaulting to `"light"` when the cookie is absent), and passes the same resolved value down to `<Providers>` as a prop.
   - `Providers` (in `providers.tsx`) accepts that prop and passes it through to `ThemeProvider`'s `colorMode`, mapped `"light"` → `"day"`, `"dark"` → `"night"`, `"auto"` → `"auto"`. Remove the hardcoded `colorMode="night"`.
   - `"auto"` maps to Primer's `data-color-mode="auto"` on `<html>` and `colorMode="auto"` on `ThemeProvider`, both of which defer to `prefers-color-scheme`.
3. **Default for users with no cookie set yet: light.** This includes both new signups and every existing user who hasn't touched the new control — confirm this is the intended behavior before shipping; it's an explicit product decision, not just an implementation detail, and it changes what every current user sees on their next visit.
4. Don't build a full theme-preference persistence layer in the database — a cookie is sufficient for this ticket. If product later wants the preference to follow the user across devices, that's a separate ticket against `profiles`.

## Files

- `src/app/layout.tsx` — read the cookie, set `data-color-mode` on `<html>` accordingly (default `"light"`), pass the resolved mode to `<Providers>` as a prop.
- `src/components/providers.tsx` — accept the mode prop, remove the hardcoded `colorMode="night"`, map the mode onto `ThemeProvider`'s `colorMode` (`"day"`/`"night"`/`"auto"`).
- `src/app/(protected)/settings/page.tsx` — add the real Appearance control (likely needs a small new client component, e.g. `src/components/settings/appearance-toggle.tsx`).
- New server action, e.g. `src/server/actions/preferences.ts`, to set the cookie.

## Acceptance criteria

- Picking Light / Dark / Match system in Settings changes the rendered theme immediately **and visibly, across the whole app** (verify on at least one Primer-component-heavy screen, e.g. the dashboard or login, not just by inspecting `<html>`'s attribute — confirm the actual `[data-component="ThemeProvider"]` wrapper's `data-color-mode` changed too) and persists across a full page reload and across routes.
- A brand-new browser session with no cookie renders light mode by default — confirmed visually, not just via the `<html>` attribute.
- No flash of the wrong theme on initial load (verify by hard-reloading with dark mode selected — the page should never flash light-then-dark). Since `ThemeProvider` is a client component reading a prop from the server-rendered layout, confirm this doesn't reintroduce a hydration-timing flash — `preventSSRMismatch` (already passed today) should help here, but verify.
- The three existing Primer theme files (`light.css`, `dark.css`, `dark-dimmed.css`) are used as-is; this ticket wires up the switch, it doesn't add a fourth theme.
- `pnpm build` passes (this ticket touches the root layout, providers, and server actions — `dev` mode can hide build-only failures here).

## Must NOT change

- Auth, RLS, or any `src/domain/` code.
- Any other part of the Settings page's current `MissionPanel` placeholder content (that's Ticket 10's job).
- The actual light/dark token values (Ticket 1 already set those).
- `BaseStyles` or any other `providers.tsx` behavior beyond making `colorMode` dynamic — don't restructure the provider tree while you're in there.
