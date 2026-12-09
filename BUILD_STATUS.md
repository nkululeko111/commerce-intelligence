# Zar Horizon Commerce Intelligence Build Status

## Current application scope

- Authenticated product-search workspace backed by Supabase records, with category, status, score
  and market filters.
- Database-backed catalogue, opportunity, supplier and estimate summaries; empty states do not
  substitute demo products or fabricated metrics.
- Product detail, research evidence, supplier, seasonal, approval and dashboard views.
- Watchlist and favorites views. The signed-in favorites view and dashboard count were verified
  against Supabase.
- Product images display only when their rights status is recorded as `authorized`.
- Shared, responsive Commerce Intelligence navigation.

## Validation

- Web lint, TypeScript type-check, tests and Prettier checks pass.
- Production Next.js build passes.
- Local development server responds at `http://localhost:3000/commerce-intelligence/login`.
- The original Commerce MVP migration and its seven tables were verified through the Supabase data
  API in the earlier setup.
- The discovery UI migration is applied: the authenticated favorites query returned the expected
  empty state.

## Supabase setup

For a fresh project, apply `supabase/migrations/20261209183100_commerce_mvp.sql` followed by
`supabase/migrations/20261209191800_commerce_discovery_ui.sql`.

The web app uses `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (with the
legacy anon-key name supported). Keep service-role credentials server-only. The tracked
`.env.example` contains placeholders; local credentials belong in the ignored `.env`.

## Not implemented

- Live research-provider ingestion or AI orchestration.
- Trend, social, customer-review and competitor monitoring.
- Amazon SP-API listings, sales/order synchronization or inventory movements.
- Automated supplier sourcing or purchasing.

These capabilities require their respective approved provider contracts, data workflows and
execution controls; the interface does not claim that they are already active.
