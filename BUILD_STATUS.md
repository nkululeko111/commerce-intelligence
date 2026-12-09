# ZAR HORIZON Commerce Intelligence Engine Build Status

## Application boundary

The repository is a standalone commerce application owned by Zar Horizon (Pty) Ltd. Its Next.js web app, Supabase Auth configuration, and Commerce Intelligence PostgreSQL schema are the only application boundary.

The existing commerce Supabase tables and migrations are preserved. Cleanup removes only the unrelated application scaffolding; it does not drop tables, alter the commerce migrations, or delete database volumes.

## Separation result

- Removed the unrelated Python API, agent packages, local database migration chain, associated tests and route, and their product-specific configuration.
- Removed superseded product architecture, API, UX, and workflow documentation and replaced the current architecture and setup guidance with Commerce Intelligence-only documentation.
- Updated the web package identity, visible application branding, CI, and optional Compose service to describe and run only this application.
- Removed remaining empty legacy directories and Python-only ignore rules; removed the generated TypeScript build cache and ignored future cache output.
- Preserved the commerce pages, authenticated Next.js route handlers, Supabase configuration, both commerce migrations, and all existing commerce data.

## Implemented commerce workspace

- Authenticated product-search workspace backed by Supabase records, with category, status, score, and market filters.
- Database-backed catalogue, opportunity, supplier, and estimate summaries; empty states do not substitute demo products or fabricated metrics.
- Product detail, research evidence, supplier, seasonal, approval, and dashboard views.
- Watchlist and favorites views.
- Product images display only when rights status is recorded as `authorized`.
- Responsive commerce navigation and Supabase-authenticated server route handlers.

## Not implemented

- Chief Commerce Intelligence Agent orchestration or specialist agent execution.
- Live research-provider ingestion, trend/social/customer-review/competitor monitoring.
- Amazon SP-API listings, sales/order synchronization, or inventory movements.
- Automated supplier sourcing or purchasing.

These are roadmap capabilities, not currently active integrations or workflows.

## Configuration and setup

The app uses `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (with the supported anon-key fallback). Apply the commerce migrations in `supabase/migrations/` to a Supabase project. Keep service-role credentials server-only. See [README.md](README.md) for setup.

## Validation

- Passed: production web build, TypeScript type check, ESLint, and web tests (1 test).
- Passed: `docker compose config --quiet`.
- Passed: production HTTP smoke check (`/commerce-intelligence/login` returned 200; `/` returned 307).
- Passed: Prettier check for every changed file.
- `pnpm format:check` still reports formatting mismatches in 16 untouched files; changed files pass the targeted check.
- Commerce migrations were not applied or replayed during cleanup, to avoid mutating the dedicated Supabase project. Their SQL files were preserved unchanged.
