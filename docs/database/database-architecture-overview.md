# Commerce Intelligence data architecture

## Current database boundary

Commerce Intelligence uses its own dedicated Supabase project, with Supabase Auth and a Supabase-hosted PostgreSQL database. The application owns and accesses only its commerce schema. It does not connect to or reuse another application's database or tables.

The source-of-truth migrations are:

1. `supabase/migrations/20261209183100_commerce_mvp.sql`
2. `supabase/migrations/20261209191800_commerce_discovery_ui.sql`

Both migrations are preserved by the application separation cleanup. Do not drop or reset a Supabase project to perform code cleanup.

## Commerce records

The initial migration defines:

- `commerce_products`
- `commerce_research_evidence`
- `commerce_suppliers`
- `commerce_supplier_offers`
- `commerce_profit_estimates`
- `commerce_seasonal_events`
- `commerce_approval_requests`

The discovery migration adds product favorite and image-provenance fields plus owner-scoped indexes. It does not create non-commerce product tables.

## Ownership and access

Commerce records carry an `owner_id` associated with `auth.users`. Row-level security is enabled on each commerce table, with owner policies controlling reads and writes. Next.js server-side handlers also verify the current Supabase Auth user before accessing commerce data. Neither the UI nor route parameters are the sole authorization boundary.

Product image display is restricted to records whose image rights status is `authorized`. Research observations, supplier offers, and profitability values retain their source or assumptions where the schema supports them.

## Data integrity and financial logic

Profitability and landed-cost calculations must be deterministic, auditable, and separated from generated narrative. Do not silently substitute sample data or fabricate metrics when commerce tables are empty.

## Change control

Do not add tables, columns, or migrations without an explicit design change. Keep future schemas commerce-specific and maintain the owner-scoped row-level security model. Schema changes must not destroy existing commerce records.
