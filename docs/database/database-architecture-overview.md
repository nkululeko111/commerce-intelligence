# Commerce Intelligence data architecture

## Current database boundary

Commerce Intelligence uses its own dedicated Supabase project, with Supabase Auth and a Supabase-hosted PostgreSQL database. The application owns and accesses only its commerce schema. It does not connect to or reuse another application's database or tables.

The source-of-truth migrations are:

1. `supabase/migrations/20261209183100_commerce_mvp.sql`
2. `supabase/migrations/20261209191800_commerce_discovery_ui.sql`
3. `supabase/migrations/20261209224500_commerce_catalogue_foundation.sql`
4. `supabase/migrations/20261209233000_commerce_research_engine.sql`
5. `supabase/migrations/20261210000500_commerce_decision_engine.sql`
6. `supabase/migrations/20261210001000_commerce_research_provider_cache.sql`
7. `supabase/migrations/20261210001500_commerce_weekly_reports.sql`
8. `supabase/migrations/20261210002000_commerce_public_pages_and_pricing.sql`

The first two migrations define the existing commerce schema and discovery fields. The catalogue foundation migration is additive and enables expanded manual product, supplier, and quote fields. The research engine migration adds evidence metadata, owner-scoped schedules and jobs, and execution history. The decision-engine migration adds structured specialist outputs, financial scenarios, opportunity assessments, and verification-review history. These migrations must be applied before their associated workflows can persist. Do not drop or reset a Supabase project to perform code cleanup.

## Commerce records

The initial migration defines:

- `commerce_products`
- `commerce_research_evidence`
- `commerce_suppliers`
- `commerce_supplier_offers`
- `commerce_profit_estimates`
- `commerce_seasonal_events`
- `commerce_approval_requests`
- `commerce_research_schedules`
- `commerce_research_jobs`
- `commerce_agent_executions`

The discovery migration adds product favorite and image-provenance fields plus owner-scoped indexes. It does not create non-commerce product tables.

The catalogue foundation migration adds product audience, public URL, specifications, variants, acquisition cost/currency, stock, and notes fields. It adds supplier contacts, category and certification lists, payment terms, and notes; supplier offers retain quote history and gain shipping cost, validity, payment terms, and notes. Product categories remain owner-entered text, while supplier-to-product quote relationships use `commerce_supplier_offers`.

The research engine migration adds question, verification, evidence-type, idempotency, job, and metadata fields to research evidence. Jobs retain queue state, retries, schedule association, worker lease, error summary, and completion result. Schedules store the owner's day, local time, time zone, and next run. Agent execution rows retain provider/model, token counts, status, and errors. The service-role-only `claim_commerce_research_job` function uses row locking to claim queued or retryable work and recover expired worker leases.

The decision-engine migration adds JSON structured output and dependency links to agent execution records. Financial scenarios preserve input assumptions and deterministic outcome sets; opportunity assessments retain their score breakdown, rationale, and evidence IDs. Verification review history records owner actions for source evidence and supplier offers. The provider-cache migration adds an owner-scoped six-hour cache for successful and empty web-search/extraction results. The weekly-reports migration stores structured scheduled reports and SMTP delivery status; authenticated owners can read reports while only the service-role worker can write them.

The public-pages-and-pricing migration adds owner-scoped page publication snapshots, Seller Central listing submission state and append-only transition history, source-linked retailer price observations with owner-review history, and supplier qualification checklists with review history. A narrowly scoped security-definer RPC exposes only the published product-page snapshot to anonymous readers; product costs, owner IDs, notes, and supplier information are never returned publicly. Authenticated owners publish and unpublish through guarded RPCs. Amazon submission tracking is manual and is not an SP-API integration. Retail observations and supplier qualification are explicitly owner-reviewed, not independently certified facts. Public URL checks are stored with a timestamp and expire for listing preparation after 24 hours. Collection, product-concept, and performance-feedback tables are not present.

## Ownership and access

Commerce records carry an `owner_id` associated with `auth.users`. Row-level security is enabled on each commerce table, with owner policies controlling reads and writes. Next.js server-side handlers also verify the current Supabase Auth user before accessing commerce data. Neither the UI nor route parameters are the sole authorization boundary.

Research jobs are owner-readable and owner-insertable only in the queued state. The long-lived worker uses the Commerce project service-role key to claim jobs and write execution evidence; that key belongs only in the worker environment.

Product image display is restricted to records whose image rights status is `authorized`. Public pages store a snapshot only after the owner confirms content and image rights. Research observations, supplier offers, retailer price history, supplier qualification reviews, and profitability values retain their sources, owner actions, or assumptions where the schema supports them.

## Data integrity and financial logic

Profitability and landed-cost calculations must be deterministic, auditable, and separated from generated narrative. Do not silently substitute sample data or fabricate metrics when commerce tables are empty.

## Change control

Do not add tables, columns, or migrations without an explicit design change. Keep future schemas commerce-specific and maintain the owner-scoped row-level security model. Schema changes must not destroy existing commerce records.
