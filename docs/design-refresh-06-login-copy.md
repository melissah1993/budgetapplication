# Ticket 6 — Login screen plain-language copy pass

Read `docs/design-refresh-00-overview.md` first. **Depends on Ticket 1** (tokens). Independent of Tickets 2–5.

## Context

`docs/ui-tracking.md` already states: "Authentication must still use clear form labels such as Email, Password / Access code, Sign in, and Create account. Theme should enhance usability, not obscure it." The current implementation in `src/components/auth/login-console.tsx` doesn't follow that rule — it uses "Commander email," "Access code," "Register your crew," "Pre-flight sign in," "Initiate launch," "Request clearance." This ticket brings the screen back into compliance with the product's own documented rule, while keeping the Mission Control brand name and a toned-down brand panel (login is an explicitly allowed "heavy theme" moment per `docs/ui-tracking.md`).

## Scope

Exact copy changes in `src/components/auth/login-console.tsx`:

| Current                                                                                                                | New                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Flight Deck` (eyebrow above "Mission Control")                                                                        | Remove, or replace with nothing — the heading "Mission Control" doesn't need an eyebrow                                                                           |
| `Rocket your money management to reach your mission.`                                                                  | A plain one-line value statement, e.g. "Plan your finances with confidence." (exact wording is your call — keep it short, calm, no space metaphor)                |
| `Strap in, commander. Your budget is the fuel — let's reach orbit.`                                                    | A plain supporting line, or remove entirely if the first line already carries it                                                                                  |
| Objectives list: "Chart every dollar's trajectory" / "Lock onto savings & debt targets" / "Keep the mission on course" | Plain equivalents, e.g. "Track every dollar" / "Set savings & debt targets" / "Stay on top of your plan"                                                          |
| `All systems go` label                                                                                                 | Remove, or replace with something that isn't theme language — this label doesn't correspond to any real system status, so removing it outright is also acceptable |
| `Register your crew` (signup heading)                                                                                  | `Create your account`                                                                                                                                             |
| `Pre-flight sign in` (login heading)                                                                                   | `Sign in`                                                                                                                                                         |
| `Create your commander credentials to begin the mission.`                                                              | `Create an account to get started.`                                                                                                                               |
| `Enter your credentials to resume the mission.`                                                                        | `Sign in to your account.`                                                                                                                                        |
| `Commander email` (field label)                                                                                        | `Email`                                                                                                                                                           |
| `commander@mission.io` (placeholder)                                                                                   | `you@example.com`                                                                                                                                                 |
| `Access code` (field label)                                                                                            | `Password`                                                                                                                                                        |
| `Minimum 8 characters keeps the hatch sealed.` (caption)                                                               | `Minimum 8 characters.`                                                                                                                                           |
| `Launch mission` (signup button)                                                                                       | `Create account`                                                                                                                                                  |
| `Initiate launch` (login button)                                                                                       | `Sign in`                                                                                                                                                         |
| `Already have clearance? ` / `New to the crew? `                                                                       | `Already have an account? ` / `New here? `                                                                                                                        |
| `Request clearance` / `Sign in` (bottom links)                                                                         | `Sign up` / `Sign in`                                                                                                                                             |

Visual notes:

- Keep the rocket mark in the header badge — it's the one approved brand touch here. Remove or substantially tone down its motion if `mission-control.module.css` currently animates it the way `app-shell.module.css`'s `.rocket` float animation does (check — if login's rocket badge doesn't animate, leave it; if it does, make it static or very subtle).
- The `Starfield` background component and `.orbit` decorative elements can stay on this screen specifically — login is an allowed brand moment — but re-skin their colors to use Ticket 1's tokens so they work correctly once light mode is the default (Ticket 2). If keeping a starfield on a light background looks wrong, it's fine to simplify it to a quieter gradient wash instead; use judgment, but don't leave it looking like it was never adapted for light mode.

## Files

- `src/components/auth/login-console.tsx`
- `src/components/auth/mission-control.module.css`
- `src/components/auth/starfield.tsx` (only if adapting it for light mode per above)

## Acceptance criteria

- No remaining space-metaphor copy on the login/signup screen except the "Mission Control" product name itself and the rocket mark.
- Form field `name` attributes, `id`s, `autoComplete` values, and the `login`/`signup` server actions in `src/server/actions/auth.ts` are untouched — only visible label text and placeholder text change.
- Screen reads correctly with a screen reader: label text matches what's visually shown (no leftover "Commander email" in an `aria-label` while the visible text says "Email," for example).
- Renders correctly in both light and dark mode.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check` pass.

## Must NOT change

- `src/server/actions/auth.ts` (`login`, `signup` actions) — copy-only ticket.
- Form field `name`/`autoComplete` attributes (would break autofill/password managers).
- Redirect handling, error/notice rendering logic.
