# Local Development

## First-time setup

1. Install Node.js 20+, pnpm, Docker Desktop, and Supabase CLI
2. Clone the repository
3. Run `pnpm install`
4. Copy `.env.example` to `.env.local`
5. Run `pnpm supabase:start`
6. Update `.env.local` with keys from CLI output
7. Run `pnpm db:reset`
8. Run `pnpm db:types`
9. Run `pnpm dev`

## Which database

Local work uses local Supabase in Docker. When Docker isn't available, use the **staging** project, never production: `.env.local` must not hold production's URL, keys, or database password (`privacy-architecture.md` G12). Environments are described in `architecture.md` → Environments.

The Supabase CLI remembers a linked project in `supabase/.temp/`, and `supabase db push` and every `--linked` command act on it. Keep this machine unlinked (`supabase unlink`), or linked to staging only. The package scripts pass `--local` explicitly.

## Setting up staging (once)

1. **Supabase:** create a project for staging. In its Authentication → URL Configuration, set Site URL to the production address and add `https://*-melissah1993s-projects.vercel.app/auth/callback` and `http://localhost:3000/auth/callback` to Redirect URLs.
2. **Supabase:** turn off branching (per-PR databases) on the production project.
3. **GitHub:** add an environment named `staging` with secrets `SUPABASE_PROJECT_ID` (the staging project ref), `SUPABASE_ACCESS_TOKEN`, and `SUPABASE_DB_PASSWORD`. Then run **Deploy database migrations to staging** from the Actions tab once.
4. **Vercel:** in Environment Variables, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` for **Preview** to the staging values, and for **Production** to the production values.
5. **This machine:** point `.env.local` at local Supabase or staging, run `supabase unlink`, then rotate production's service-role key and database password and revoke the old access token (G12).

To start staging over, run **Reset the staging database** from the Actions tab and type `reset staging`. It rebuilds from `main`'s migrations; staging holds synthetic data only.

## Signup flow

This project does **not** ship hardcoded test credentials. Create an account via `/login?mode=signup` using fictional data only.

Signup triggers:

- `profiles` row creation
- Default starter budget buckets (archived when first-run setup saves a plan)

Local Supabase has email confirmation turned off (`supabase/config.toml`), so signing up goes straight to setup. The hosted project sends a confirmation email; see Deployment > Sign-up emails in `architecture.md`.

## Optional synthetic demo data

```bash
# After signup, copy UUID from Supabase Studio > Authentication > Users
DEMO_USER_ID=<uuid> pnpm seed:demo
```

Requires `SUPABASE_SERVICE_ROLE_KEY` for the target (server-only). The script writes only to local Supabase, or to staging when `STAGING_PROJECT_REF` names it, and refuses anything else (`src/lib/supabase/seed-target.ts`).

## Database workflow

```bash
# Create a new migration
supabase migration new my_change

# Reset local DB
pnpm db:reset

# Regenerate types after schema changes
pnpm db:types
```

## Testing

```bash
pnpm test          # unit tests
pnpm test:e2e      # Playwright (starts dev server)
pnpm lint
pnpm typecheck
pnpm build
```

## Troubleshooting

- **Docker not running**: Supabase local stack will fail to start
- **Type drift**: Run `pnpm db:types` after migrations
- **Auth redirect loops**: Verify `NEXT_PUBLIC_SUPABASE_URL` matches local Supabase API URL
