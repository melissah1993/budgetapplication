# Mission Control — Architecture

## Architectural goals

The architecture should prioritize:

1. Correctness
2. Explainability
3. Privacy
4. Testability
5. Iteration speed
6. Clear domain boundaries
7. Replaceable infrastructure
8. Minimal operational burden

## Initial stack

- Next.js App Router
- TypeScript strict mode
- Primer React + Primer Primitives (production UI and design-token foundation — see `docs/ui-tracking.md`'s "Primer Decision" for why this replaces the shadcn/ui direction originally listed here)
- Tailwind CSS (legacy; not expanded — see `docs/ui-tracking.md`)
- Supabase Postgres
- Supabase Auth
- Supabase Row Level Security
- Supabase CLI for local development
- Zod for validation
- Vitest for unit and domain tests
- Playwright for end-to-end tests
- pnpm
- GitHub Actions
- Vercel for deployment
- CSV import before bank integrations (Plaid later, never a beta dependency — see `privacy-architecture.md`)

## Repository strategy

Use one application repository for the initial product.

Suggested layout:

```text
src/
  app/
    (auth)/
    (protected)/
      dashboard/
      transactions/
      paychecks/
      debts/
      budgets/
      goals/
      imports/
      settings/
    api/
  components/
    ui/
    shared/
  features/
    accounts/
    transactions/
    imports/
    budgets/
    paychecks/
    debts/
    goals/
    dashboard/
    scenarios/
  domain/
    money/
    accounts/
      account-roles.ts
    cash-flow/
    ingestion/
      types.ts
    paychecks/
    plan-suggestions/
    debt/
    budgets/
    reimbursements/
    goals/
    scenarios/
  lib/
    csv/
    dates/
    money/
    validation/
    logger.ts
    supabase/
  server/
    repositories/
    services/
    auth/
  types/

supabase/
  migrations/
  seed.sql

docs/
  vision.md
  product.md
  rules.md
  architecture.md
  financial-domain.md
  data-model.md
  local-development.md

tests/
  fixtures/
  e2e/
```

## Layer boundaries

### UI layer

Responsibilities:

- rendering,
- collecting user input,
- displaying explanations,
- loading and error states,
- accessibility,
- and navigation.

The UI must not contain authoritative financial calculations.

### Application/service layer

Responsibilities:

- orchestration,
- authorization,
- transaction boundaries,
- repository coordination,
- import workflows,
- and translating domain outputs for the UI.

### Domain layer

Responsibilities:

- safe-to-spend calculation,
- debt prioritization,
- paycheck allocation,
- budget validation,
- reimbursement logic,
- promotion warnings,
- scenario simulation,
- and financial summaries.

Domain functions should be pure where practical, framework-independent, deterministic, and heavily tested.

### Persistence layer

Responsibilities:

- database access,
- query construction,
- deduplication persistence,
- audit records,
- and user-scoped reads and writes.

Components and domain logic must not query Supabase directly.

## Data model principles

1. UUID primary keys.
2. Every user-owned row has `user_id`.
3. Monetary fields use bigint cents.
4. APR uses integer basis points.
5. Historical financial state should not be overwritten when history matters.
6. Imports preserve raw source data separately from normalized records.
7. Transactions are append-oriented.
8. Corrections are auditable.
9. Calculated projections are derived, not authoritative source data.
10. Timezone-aware boundaries are explicit.

## Core entities

See [data-model.md](data-model.md) for the authoritative catalog. Sprint 1 entities:

- profiles (includes `required_cash_buffer_cents`)
- financial_accounts
- account_balance_snapshots
- budget_buckets
- budget_periods
- budget_bucket_targets
- merchants
- merchant_aliases
- categorization_rules
- transactions
- recurring_bills
- paycheck_schedules
- paychecks
- paycheck_allocations
- debts
- debt_promotions
- debt_payments
- goals
- goal_contributions
- reimbursements
- imported_files
- import_rows
- audit_events

Deferred persistence (not Sprint 1): `debt_rate_history`, `scenarios`, `scenario_results`.

Legacy tables (`transaction_categories`, `monthly_budgets`, `budget_categories`, `category_rules`) were migrated into the bucket/period/rule model and are not used by application code paths.

## Domain value objects

Create explicit value objects or strongly typed structures for:

- Money
- Percentage
- AprBasisPoints
- DateRange
- PayPeriod
- AccountId
- UserId
- DebtId
- TransactionId
- CategoryId
- SafeToSpendResult
- DebtRecommendation
- ScenarioProjection

Avoid passing raw numbers when domain meaning matters.

## Money

Recommended representation:

```ts
type MoneyCents = bigint;
```

At API and UI boundaries, serialize safely as strings or validated integers within a safe range.

Never use JavaScript floating-point values for authoritative calculations.

## Financial engine

The financial engine should be isolated under `src/domain`.

Initial modules:

```text
domain/
  cash-flow/
    safe-to-spend.ts
    safe-to-spend-readiness.ts
    summarize-month.ts
  paychecks/
    allocate-paycheck.ts
    schedule.ts
  debt/
    rank-debts.ts
    debt-optimizer.ts
    promotions.ts
  reimbursements/
    reimbursements.ts
  budgets/
    calculate-budget-remaining.ts
    resolve-effective-target.ts
  goals/
    bucket-goal-compatibility.ts
    goal-trajectory.ts
    resolve-goal-commitments.ts
    goal-amounts.ts
    required-monthly-allocation.ts   (planned — Sprint 1B ticket 11)
  categorization/
    apply-rules.ts
  reconciliation/
    variances.ts
  scenarios/
    simulate-purchase.ts
    simulate-payment.ts
```

Presentation formatting and account masking live in `src/lib/money/` (not domain calculations). Goal-Safe Spend engine is deferred; goals are persisted and surfaced in safe-to-spend commitments only.

Each function should return result, explanation, warnings, assumptions, and traceable inputs where appropriate.

## Safe-to-spend calculation

The safe-to-spend engine must use a dated horizon.

Inputs:

- user timezone,
- current time,
- next paycheck date,
- spendable account balances,
- pending transactions,
- confirmed income,
- bills due,
- debt payments due,
- committed allocations,
- required buffer,
- and user overrides.

Output:

```ts
type SafeToSpendResult = {
  amountCents: bigint;
  horizonStart: string;
  horizonEnd: string;
  spendableCashCents: bigint;
  reservedCents: bigint;
  lineItems: Array<{
    type: string;
    label: string;
    amountCents: bigint;
    dueDate?: string;
  }>;
  warnings: string[];
  assumptions: string[];
  // Product-language aliases used by the UI (see sprint_1.md); duplicate amountCents/horizonEnd.
  safeToSpendCents?: bigint;
  nextPaycheckDate?: string;
};
```

## Debt recommendation engine

The recommendation engine should support strategies through policy objects.

```ts
interface DebtStrategy {
  rank(input: DebtStrategyInput): DebtRecommendation[];
}
```

Strategies:

- avalanche,
- snowball,
- hybrid,
- promotion-first,
- cash-flow-first,
- user-defined.

Do not hard-code one strategy into the debt feature.

## Import pipeline

One ingestion pipeline serves CSV now and Plaid later. Source adapters turn a file (in the browser) or a provider sync (on the server) into canonical `IngestedTransaction` records; everything after that is source-agnostic and pure:

1. Normalize
2. Deduplicate
3. Classify movement (transfers, card payments, savings, refunds, items for review)
4. Categorize (user rules, then a default merchant dictionary)
5. Detect recurring series
6. Measure coverage and complete months
7. Preview, then the user approves
8. Commit in one atomic RPC

The file and its unmapped columns are never sent to the server or stored. Recommendation logic (plan suggestions) is a separate consumer of the pipeline's output, apart from ingestion, persistence, and UI. Design, schema, and tickets: [statement-onboarding.md](statement-onboarding.md); lifecycle and retention: [privacy-architecture.md](privacy-architecture.md) §3.

Start with a generic CSV adapter with column mapping; add bank-specific presets later.

## Authentication and authorization

- Use Supabase Auth.
- Retrieve users server-side.
- Protect routes at the layout or middleware boundary.
- Enforce authorization in service functions.
- Enable RLS for every user-owned table.
- Never trust user-provided `user_id`.
- Derive user identity from the authenticated session.

## Security

### Browser

Only expose the Supabase anonymous key.

### Server

Use service-role credentials only in trusted server environments and only when required.

### Logging

Do not log:

- transaction descriptions,
- balances,
- account identifiers,
- uploaded CSV contents,
- or scenario details containing private financial data.

Use structured event names and opaque IDs. All logging goes through `src/lib/logger.ts` (`logEvent`, `logWarning`, `logError`), which redacts by default in every environment: it writes ids, counts, flags, and short codes, and replaces anything else, and any value under a sensitive key, with `[REDACTED]`. `logError` records an error's name and code, never its message or stack. ESLint forbids `console` elsewhere in `src/`.

Validation messages never repeat input values: every schema imports `z` from `src/lib/validation/zod.ts`, which installs a value-free error map (ESLint forbids importing `zod` directly). Raw Zod issues still carry the received value, so they are never logged or returned; only messages are.

### Privacy and data handling

The data inventory, minimization policy, statement-import and Plaid lifecycles, canonical account and transaction schema, token encryption, retention and deletion, threat model, and beta boundaries are in [privacy-architecture.md](privacy-architecture.md). Any change touching imports, accounts, transactions, logging, monitoring, or third-party services follows it.

### Audit

Audit sensitive events:

- imports,
- deletes,
- category changes,
- account changes,
- balance corrections,
- debt payoff status changes,
- and scenario commits.

## Testing strategy

### Unit tests

Required for:

- all money calculations,
- safe-to-spend,
- paycheck allocation,
- debt ranking,
- payoff projection,
- promotion deadlines,
- reimbursement handling,
- net debt change,
- and scenario simulation.

### Integration tests

Use local Supabase for:

- RLS,
- migrations,
- repository methods,
- imports,
- and transaction commit workflows.

### End-to-end tests

Initial critical flows:

1. Sign in
2. Add account
3. Add paycheck
4. Add recurring bill
5. Allocate paycheck
6. Import CSV
7. Confirm transactions
8. View safe to spend
9. Add debt promotion
10. Simulate purchase

## CI pipeline

Every pull request should run:

1. install
2. formatting check
3. lint
4. typecheck
5. unit tests
6. production build
7. migrations applied to an empty database (`supabase db reset`)
8. optional integration tests with local Supabase
9. optional Playwright tests

Step 7 runs as the `migrations` job in `.github/workflows/ci.yml`. It exists
because `db-migrate.yml` applies migrations to the real database on merge, so
a pull request is the last point at which bad SQL is cheap to catch. The job
also regenerates types from the migrated schema and diffs them against
`src/types/database.ts`; that comparison is currently non-blocking, because
the committed types were generated from the remote project rather than from
migrations. Make it blocking once it reports clean.

## Environments

| Environment | Database                                         | Data           | Migrations                                                                                                             |
| ----------- | ------------------------------------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Local       | Local Supabase in Docker (`pnpm supabase:start`) | Synthetic only | `pnpm db:reset`                                                                                                        |
| Preview     | The staging project, shared by every preview     | Synthetic only | `db-migrate-staging.yml`: a pull request that adds a migration, then `main`; reset by hand with `db-reset-staging.yml` |
| Production  | The production project                           | Real           | `db-migrate.yml`, from `main` only                                                                                     |

Each environment uses its own Supabase project or local instance. No production data in previews, and no production keys on a developer machine (`privacy-architecture.md` G12). Previews share one staging project rather than a database branch per pull request: branches hit the plan's branch limit and failed previews for reasons unrelated to the code.

Vercel holds the keys: the **Preview** environment gets the staging URL and anon key, **Production** the production ones. GitHub holds the migration secrets in the `staging` and `production` environments.

## Deployment

Initial deployment:

- Vercel application
- managed Supabase
- GitHub integration
- environment variables managed outside source control

Do not self-host initially. Home infrastructure adds operational work without validating product value.

### Sign-up emails

The sign-up action asks Supabase to link its confirmation email back to the deployment the person signed up on (`/auth/callback?next=/setup`), or to `NEXT_PUBLIC_SITE_URL` when that is set. Supabase only follows a link it is allowed to, so the hosted project needs these settings in the Supabase dashboard under Authentication → URL Configuration:

- **Site URL**: the production address people use. This is the fallback for any link the app does not set.
- **Redirect URLs**: `<production address>/auth/callback` only. Local work uses local Supabase, and previews use the staging project, whose Redirect URLs list the preview addresses (`https://*-melissah1993s-projects.vercel.app/auth/callback`) instead.

Vercel preview deployments are protected by Vercel's own sign-in by default. A confirmation link that points at a preview address therefore lands on Vercel's login page, not the app.

Supabase's built-in email sender is meant for development: it allows only a few emails per hour, and repeat sign-ups for one address within a minute are refused ("you can only request this after N seconds"). The app shows that refusal as "we just sent a confirmation email" and disables the button while a request is in flight. Before real users sign up, configure a custom SMTP provider under Authentication → Emails.

### Database migrations

`.github/workflows/db-migrate.yml` runs `supabase db push` against the linked
Supabase project whenever a change under `supabase/migrations/` merges to
`main`. The job targets the `production` GitHub Environment and requires
three secrets scoped to that environment, set outside source control:

- `SUPABASE_ACCESS_TOKEN` — personal access token from `supabase login`
- `SUPABASE_PROJECT_ID` — the target project's ref
- `SUPABASE_DB_PASSWORD` — the target project's database password

Required-reviewer environment protection rules need a paid GitHub plan for
private repos, so this currently runs unattended on merge without a manual
approval gate. That's an accepted tradeoff pre-launch (no real user data
at risk yet); revisit adding a review gate — either an upgraded plan's
required reviewers, or switching to `workflow_dispatch` — before this
points at a database with real users. Because this applies schema changes
directly to the real database on merge, migrations should be reviewed with
the same care as any other schema change before merging to `main`.

## AI-agent guidance

Agents must read all files in `docs/` before implementation.

Agents should:

- propose a plan before large changes,
- preserve domain boundaries,
- add tests for calculation changes,
- update documentation when rules change,
- avoid real financial data,
- and report assumptions.

Agents must not:

- place financial logic in UI components,
- bypass RLS,
- use floating-point money,
- log sensitive information,
- add external financial integrations without approval,
- or silently change product rules.
