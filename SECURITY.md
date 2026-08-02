# Security Policy

## Threat model (scaffold stage)

Mission Control is a single-user personal finance app. Primary threats:

1. **Cross-user data access** — mitigated by Supabase RLS on all tables
2. **Credential exposure** — service role key must never reach the browser
3. **Sensitive data in logs** — transaction descriptions, balances, CSV contents
4. **Input abuse** — unvalidated payloads to server actions/API routes

## Current controls

- Row-level security on all 19 public tables
- Server-side auth checks in protected layout and middleware
- Zod validation for domain inputs
- `safeLog()` redacts sensitive fields in production
- Account identifiers masked in UI utilities (`maskAccountIdentifier`)
- `.env*` files gitignored; `.env.example` contains placeholders only

## Known limitations

- No rate limiting on auth endpoints yet
- No audit logging of data access
- Balance denormalization on accounts (integrity relies on application logic)
- Playwright e2e not run in CI (local only)
- No CSP headers configured yet
- No Plaid/bank integration (reduces attack surface for now)

## Reporting

This is a personal project scaffold. Security issues should be reported to the repository owner directly.

## Out of scope (intentionally)

- Production deployment hardening
- AI API integration
- Bank aggregation (Plaid)

Do not commit secrets, real account numbers, real transaction data, or production credentials.
