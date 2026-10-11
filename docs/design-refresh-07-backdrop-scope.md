# Ticket 7 — Scope the space backdrop to brand moments only

Read `docs/design-refresh-00-overview.md` first. **Depends on Ticket 1** (tokens). Best done alongside or right after Ticket 5 (sidebar), since both touch `app-shell.tsx`.

## Context

`src/components/shell/space-backdrop.tsx` (starfield + radial gradient glow + shooting star) currently renders behind every authenticated page via `AppShell` (`src/components/shell/app-shell.tsx` renders `<SpaceBackdrop />` unconditionally). `docs/ui-tracking.md` scopes "heavy theme" — of which this backdrop is a clear example — to "login, onboarding, empty states, celebrations, completion states, loading states, achievement moments, marketing, and brand copy," not the entire authenticated app shell. Dashboard, Transactions, Budgets, etc. should render on a clean, calm canvas.

## Scope

1. Remove `<SpaceBackdrop />` from `AppShell`'s default render (`app-shell.tsx`). Authenticated pages (Dashboard, Transactions, Paychecks, Debts, Budgets, Goals, Imports, Settings) get a plain canvas using Ticket 1's `bgColor-default` token — no starfield, no gradient wash, no glass blur on the header.
2. Keep `SpaceBackdrop` as a component — don't delete it — and keep it in use on:
   - The login screen (`src/components/auth/login-console.tsx` uses its own `Starfield`, separate component — leave that as scoped in Ticket 6).
   - The setup wizard's welcome and completion steps specifically (`src/components/setup/setup-wizard.tsx` currently renders `<SpaceBackdrop count={90} />` for the _entire_ wizard, all 5 steps — narrow this to just the welcome step (step 0) and completion step (step 4), which are genuine "first open" and "celebration" moments per `docs/ui-tracking.md`. Steps 1–3 (Buckets, Goals, Review — the actual data-entry work) should render on a plain canvas like the rest of the app, since filling out a form is not a brand moment.
3. Simplify or remove the header's glass/blur treatment in `app-shell.module.css` (`backdrop-filter: blur(10px)` on `.header` and `.navBar`, and the translucent `color-mix()` backgrounds) now that there's no backdrop behind it to blur — a plain bordered header on the solid canvas background is the right replacement. (If Ticket 5's sidebar rewrite already restructures this file, do this as part of that same diff instead of fighting over the same CSS twice — your call on ordering, but don't leave both tickets half-applied to the same file.)
4. Review `app-shell.module.css`'s `.rocket` float animation (the header brand badge) — this is a smaller, more tasteful brand touch than the full starfield and can stay, but confirm it still reads well on the new light canvas and keep its existing `prefers-reduced-motion` guard.

## Files

- `src/components/shell/app-shell.tsx`
- `src/components/shell/app-shell.module.css`
- `src/components/setup/setup-wizard.tsx` (narrow where `SpaceBackdrop` renders)
- `src/components/shell/space-backdrop.tsx` / `space-backdrop.module.css` (adapt for light mode if colors need adjusting — it currently keys off `--fgColor-default` and `--bgColor-accent-emphasis`/`--bgColor-done-emphasis` via `color-mix()`, which should theoretically adapt automatically via tokens, but verify visually since these percentages were tuned by eye against a dark background)

## Acceptance criteria

- Dashboard, Transactions, Paychecks, Debts, Budgets, Goals, Imports, Settings render on a plain, calm canvas with no starfield/gradient wash/backdrop blur by default, in both light and dark mode.
- Setup wizard steps 1–3 (Buckets, Goals, Review) render on the same plain canvas as the rest of the app.
- Setup wizard step 0 (Welcome) and step 4 (Completion) still show the space-backdrop brand treatment, re-verified to look correct in light mode (not just carried over assuming the dark-tuned values work).
- Login screen's own starfield is unaffected by this ticket (that's scoped separately in Ticket 6).
- `prefers-reduced-motion` still disables all backdrop animation wherever it remains.
- `pnpm build` passes.

## Must NOT change

- Any setup wizard state/logic — this is a visual-scope change to where one decorative component renders, not a functional change to the wizard's steps.
- The login screen (Ticket 6's territory).
