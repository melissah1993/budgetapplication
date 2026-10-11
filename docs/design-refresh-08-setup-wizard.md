# Ticket 8 — Setup wizard: copy migration + primitive swap

Read `docs/design-refresh-00-overview.md` first. **Depends on Tickets 1, 3, and 7.**

## Context

The setup wizard (`src/components/setup/setup-wizard.tsx` and its step components) is one of only two real, fully-implemented screens in the app (the other is the dashboard). It has real, working state management — a `sessionStorage`-persisted draft (`mc.setup.v1`), furthest-step gating for the stepper, and a deliberate distinction between "skip" (keeps the draft) and "finish" (clears it). **None of that logic changes in this ticket.** This is a copy and visual-primitive swap only.

## Scope

### Copy changes

| File                                | Current                                                                                                                                                                                                            | New                                                                                                                                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `setup-wizard.tsx`                  | Header eyebrow `Mission Control` / `Financial setup` (keep as-is, already plain) + `Label variant="accent"` reading `Flight plan`                                                                                  | `Financial plan`                                                                                                                                                                                                                     |
| `setup-stepper.tsx`                 | `SETUP_STEPS` array: `"Welcome", "Budget Buckets", "Financial Goals", "Review Plan", "Launch"`                                                                                                                     | Keep the first four as-is (already plain and match the brief's recommended terminology exactly). Change `"Launch"` → `"Complete"`                                                                                                    |
| `welcome-step.tsx`                  | `Label variant="accent" size="large"` reading `Start your mission`                                                                                                                                                 | Remove, or replace with nothing — no themed label needed here                                                                                                                                                                        |
| `welcome-step.tsx`                  | `Build your financial flight plan` (H1)                                                                                                                                                                            | `Build your financial plan`                                                                                                                                                                                                          |
| `welcome-step.tsx`                  | `Mission Control needs to understand how you want your money allocated and what you're working toward. We'll set up your spending buckets, monthly targets, and financial goals — then you're cleared for launch.` | Calm, direct equivalent, e.g. "We'll set up your spending buckets, monthly targets, and financial goals so Mission Control can start tracking your plan."                                                                            |
| `welcome-step.tsx`                  | `Begin setup` button                                                                                                                                                                                               | Keep as-is — already plain                                                                                                                                                                                                           |
| `completion-step.tsx`               | `Label variant="success" size="large"` reading `Flight plan locked`                                                                                                                                                | `Setup complete`                                                                                                                                                                                                                     |
| `completion-step.tsx`               | `Mission parameters confirmed` (H1)                                                                                                                                                                                | `Your financial plan is ready`                                                                                                                                                                                                       |
| `completion-step.tsx`               | `Your financial plan is ready. Mission Control will track your spending against these targets and keep your goals on course.`                                                                                      | Keep the first sentence (it's already good); simplify the second if it still reads as themed — "Mission Control will track your spending against these targets and help you stay on top of your goals" is a reasonable plain version |
| `completion-step.tsx`               | `Enter Mission Control` button                                                                                                                                                                                     | `Go to dashboard`                                                                                                                                                                                                                    |
| `buckets-step.tsx`                  | No changes needed — copy here ("Set up your budget buckets," "Choose how you want to organize spending...") is already plain. Verify nothing was missed.                                                           |
| `goals-step.tsx`, `review-step.tsx` | Read these files and apply the same plain-language standard — remove any space-metaphor phrasing found (none was confirmed during the review that produced this ticket, so audit rather than assume).              |

### Primitive swap

Replace the hand-rolled surfaces in `setup.module.css` (`.panel`, `.miniCard`, `.goalCard`, `.reviewCard`, `.addTile`, `.empty`) with Ticket 3's `Card` and `EmptyState` components where they're a direct fit:

- `.panel` (the main step container) → `Card`
- `.miniCard` (welcome/completion preview tiles) → `Card` with appropriate padding/size prop
- `.goalCard` → consider `Card` as the outer wrapper, keeping `GoalCard`'s internal form layout as-is
- `.empty` (no-buckets-selected state) → `EmptyState`
- The completion screen's three stat tiles (`bucketCount`, `goalCount`, `monthlyTotal`) → use `FinancialMetric` for the numeric values, since `monthlyTotal` is exactly the kind of figure that component formalizes

Leave the stepper (`setup-stepper.tsx`'s dot/rail treatment), the bucket row grid layout (`bucket-row.tsx`), and the review grid (`review-step.tsx`'s allocation rows) as custom CSS if they don't map cleanly onto the new primitives — don't force a fit that makes the layout worse. Use judgment; the goal is removing _duplicated_ card-surface styling, not eliminating every custom class in this feature.

## Files

- `src/components/setup/setup-wizard.tsx`
- `src/components/setup/setup-stepper.tsx`
- `src/components/setup/welcome-step.tsx`
- `src/components/setup/completion-step.tsx`
- `src/components/setup/buckets-step.tsx` (audit only, likely no changes)
- `src/components/setup/goals-step.tsx` (audit + apply copy standard)
- `src/components/setup/review-step.tsx` (audit + apply copy standard)
- `src/components/setup/goal-card.tsx` (only if wrapping in `Card`)
- `src/components/setup/setup.module.css`

## Acceptance criteria

- `sessionStorage` key `mc.setup.v1` and its shape (`{ state: SetupState, step: number }`) are completely unchanged — verify by starting the wizard, filling in step 1, refreshing, and confirming the draft restores exactly as it does today.
- Furthest-step gating (can't jump ahead via the stepper) still works.
- "Maybe later" from the welcome step still preserves the draft; finishing the wizard still clears it — exactly as today.
- `SetupPlanInput` shape passed to `saveSetupPlan` in `src/server/actions/setup.ts` is unchanged.
- No remaining "mission/flight/launch" copy in the wizard except the "Mission Control" product name itself (which stays everywhere).
- Visual check in both light and dark mode.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check` pass (there's an existing test at `src/components/setup/__tests__/starter-plan.test.ts` — make sure it still passes; it tests data, not rendering, so it should be unaffected, but confirm).

## Must NOT change

- `SetupState`, `Bucket`, `Goal` types in `setup-types.ts`.
- `saveSetupPlan` server action or `SetupPlanInput` shape.
- The `sessionStorage` persistence key or schema.
- Any bucket/goal domain validation or compatibility logic (`compatibleFundingBuckets`, `isDebtWizardGoal`, etc. in `setup-types.ts` — these delegate to `src/domain/goals/bucket-goal-compatibility.ts`, which is out of scope entirely).
