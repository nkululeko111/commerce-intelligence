# Testing and review

## Web checks

For changes in `apps/web`, run the relevant available checks:

- Prettier formatting,
- ESLint,
- TypeScript type checking,
- web tests,
- production build when appropriate.

These are defined in `package.json` and `.github/workflows/ci.yml`.

## Data-boundary checks

For changes affecting authentication, commerce data access, or migrations, verify the server-side user check and Supabase row-level security assumptions. Do not run destructive migrations against a live project as a routine test.

## Review standard

Report files changed, checks actually run, failures or blockers, assumptions, and outstanding risks. Do not claim an integration, agent, or other capability is operational unless it exists and has been verified.
