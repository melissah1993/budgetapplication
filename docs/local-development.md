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

## Signup flow

This project does **not** ship hardcoded test credentials. Create an account via `/login?mode=signup` using fictional data only.

Signup triggers:

- `profiles` row creation
- Default starter budget buckets (archived when first-run setup saves a plan)

Local Supabase has email confirmation turned off (`supabase/config.toml`), so signing up goes straight to setup. The hosted project sends a confirmation email; see Deployment > Sign-up emails in `architecture.md`.

Forgot password is on the sign-in page. Local reset emails show up in Inbucket at http://127.0.0.1:54324. The link comes back through `/auth/callback`, works once, and then asks for a new password.

## Optional synthetic demo data

```bash
# After signup, copy UUID from Supabase Studio > Authentication > Users
DEMO_USER_ID=<uuid> pnpm seed:demo
```

Requires `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` (server-only).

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
