# Mission Control

Personal finance decision-support infrastructure scaffold.

Mission Control helps answer:

1. How much money is truly safe to spend before the next paycheck?
2. Which debt should be paid next?
3. How does a potential purchase affect debt payoff, savings, and cash flow?
4. Where did money go during the current month?
5. Are credit-card balances declining without new charges?

## Stack

- Next.js App Router + TypeScript (strict)
- pnpm
- Tailwind CSS
- Supabase (Postgres, Auth, RLS, local CLI/Docker)
- Vitest + Playwright
- ESLint + Prettier
- GitHub Actions CI

## Prerequisites

- Node.js 20+
- pnpm 9+
- Docker Desktop (for local Supabase)
- Supabase CLI

## Setup

```bash
# Install dependencies
pnpm install

# Copy environment template
cp .env.example .env.local

# Start local Supabase (requires Docker)
pnpm supabase:start

# Apply migrations and seed
pnpm db:reset

# Generate database types (after migrations)
pnpm db:types

# Start the app
pnpm dev
```

After `supabase start`, copy the `anon` and `service_role` keys from the CLI output into `.env.local`.

## Auth (local)

1. Open `http://localhost:3000`
2. Sign up with a fictional email/password (no real financial data)
3. Protected routes become available after signup

## Optional demo data

After signing up, copy your user UUID from Supabase Studio (`auth.users`) and run:

```bash
DEMO_USER_ID=your-user-uuid pnpm seed:demo
```

## Scripts

| Command               | Description                                   |
| --------------------- | --------------------------------------------- |
| `pnpm dev`            | Start Next.js dev server                      |
| `pnpm build`          | Production build                              |
| `pnpm lint`           | ESLint                                        |
| `pnpm typecheck`      | TypeScript check                              |
| `pnpm test`           | Vitest unit tests                             |
| `pnpm test:e2e`       | Playwright e2e tests                          |
| `pnpm supabase:start` | Start local Supabase                          |
| `pnpm supabase:stop`  | Stop local Supabase                           |
| `pnpm db:reset`       | Reset DB with migrations + seed               |
| `pnpm db:types`       | Regenerate Supabase TS types                  |
| `pnpm seed:demo`      | Insert synthetic demo data for `DEMO_USER_ID` |

## Documentation

- [Architecture](docs/architecture.md)
- [Data model](docs/data-model.md)
- [Product rules](docs/product-rules.md)
- [Local development](docs/local-development.md)
- [Security](SECURITY.md)
- [Agent guide](CLAUDE.md)

## Status

Infrastructure scaffold only. No bank integrations, AI APIs, or production deployment yet.
