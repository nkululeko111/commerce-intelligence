# ZAR HORIZON Commerce Intelligence Engine Build Status

## Application boundary

The repository is a standalone commerce application owned by Zar Horizon (Pty) Ltd. Its Next.js web app, Supabase Auth configuration, and Commerce Intelligence PostgreSQL schema are the only application boundary.

The existing commerce Supabase tables and migrations are preserved. A read-only authenticated probe found the catalogue, research-job, financial-scenario, and opportunity-assessment tables and selected columns available; the new research-provider-cache and weekly-report tables are not present. Migration history and all remaining columns were not verified. No tables or commerce data were changed.

## Separation result

- Removed the unrelated Python API, agent packages, local database migration chain, associated tests and route, and their product-specific configuration.
- Removed superseded product architecture, API, UX, and workflow documentation and replaced the current architecture and setup guidance with Commerce Intelligence-only documentation.
- Updated the web package identity, visible application branding, CI, and optional Compose service to describe and run only this application.
- Removed remaining empty legacy directories and Python-only ignore rules; removed the generated TypeScript build cache and ignored future cache output.
- Preserved the commerce pages, authenticated Next.js route handlers, Supabase configuration, existing commerce data, and the original migrations.

## Implemented commerce workspace

- Authenticated product-search workspace backed by Supabase records, with category, status, score, and market filters.
- Database-backed catalogue, opportunity, supplier, and estimate summaries; empty states do not substitute demo products or fabricated metrics.
- Product detail, research evidence, supplier, seasonal, approval, and dashboard views.
- Watchlist and favorites views.
- Product images display only when rights status is recorded as `authorized`.
- Responsive commerce navigation and Supabase-authenticated server route handlers.
- Added authenticated manual product create/edit and supplier create/edit flows, plus append-only supplier quote entry and history. These expanded forms require the new catalogue foundation migration.
- Settings performs a live authenticated-user check and a zero-row products-table query, and shows research configuration state without exposing secret values.

## Research execution implemented

- Authenticated owners can create bounded research jobs, optionally linked to their own product records. Queue reads and inserts remain owner-scoped by Supabase RLS.
- The persistent worker claims jobs through a service-role-only, row-locking database function, retries failures with backoff, recovers expired worker leases, and prevents duplicate weekly jobs and duplicate evidence inserts.
- The Chief research workflow generates bounded search queries, retrieves public web evidence with Tavily search and page extraction, requests structured JSON analysis from Groq, and can use optional SearXNG retrieval or a separately configured OpenAI-compatible LLM provider.
- Findings retain source URLs, titles, snippets and retrieved content when available, question, geography, evidence type, retrieval time, model confidence, provider/model, token usage, and an explicit unverified status. Retrieved content is not represented as independently verified.
- Tavily requests are bounded and retried, successful and empty search/extraction results are cached for six hours per owner and query, and provider credit usage is retained in the Chief execution output when returned by Tavily. Cache read errors stop the request before provider usage; cache write failures are reported as limitations.
- Scheduled jobs save a structured report with grouped evidence, specialist outputs, source links, risks, and missing inputs before attempting SMTP delivery. Email delivery has not been tested against a configured SMTP account; missing or failed SMTP configuration is recorded without discarding the report.
- Owners can configure a recurring weekly schedule by day, local time, and IANA time zone; the default is Sunday at 06:00 Africa/Johannesburg.
- The configured Groq credential was tested against the real API and returned valid structured JSON. No customer data was sent in that probe.
- One authenticated Tavily search using the configured server-side key returned a result. The response did not include a credit count; the provider integration records credits when Tavily supplies them.
- `corepack pnpm worker:web:research` started the persistent worker and passed its configured startup checks. The worker process remains running, but no queued research job was observed being claimed in this validation.

## Decision engine and agent execution

- The Chief coordinates twelve specialist roles in bounded batches. Specialists share prior findings and the Chief synthesizes their outputs; successful work is persisted for job history and retry recovery.
- Product innovation and merchandising can return structured, source-indexed concept and bundle proposals. The output is stored with agent execution history, displayed on the research page, and explicitly treated as a proposal rather than an approved catalogue record.
- Deterministic landed-cost and unit-economics calculations support exchange rates, duty/VAT assumptions, fees, margins, break-even price, suggested price, ROI, and labelled scenarios. Inputs are supplied by the owner or linked quote; scenario multipliers are assumptions.
- Opportunity scoring records evidence coverage, rationale, and recommendation. Launch-first requires positive financial results, verified quote and market evidence, and owner-reviewed competition input; scoring is decision support, not a forecast.
- Owner review and audit history are implemented for research evidence and supplier offers. Supplier discovery outputs remain unverified leads; no supplier quote is fabricated.
- Research execution history now displays persisted structured specialist outputs, including inputs still required by financial, performance, and Amazon-preparation checks.

## Implemented workflows requiring live setup

- Public product-page snapshots, content/image-rights confirmation, public rendering, URL access checks, Amazon Seller Central preparation approval, and manual submission/decision history are implemented in code. The required `20261210002000_commerce_public_pages_and_pricing.sql` migration is not applied; read-only probes returned 404 for its public-page and pricing tables. The deployed HTTPS origin variable `COMMERCE_PUBLIC_SITE_URL` is also not configured.
- Retail-price observations default to unverified and require owner confirmation of the source and product match. Supplier qualification is an owner-reviewed checklist, not independent certification. Quote comparisons use only verified, unexpired quotes from qualified suppliers and compare within matching currencies; they do not allocate freight or convert currencies.
- The user workflow for recording actual sales, returns, costs, or feedback is intentionally not implemented. Editable collection promotion, Amazon SP-API, sales/order synchronization, inventory movements, purchasing, and supplier commitments are also not implemented.

SMTP delivery uses Commerce-prefixed variables and is not active until explicitly configured; SMTP was not tested.

## Configuration and setup

The web app uses `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (with the supported anon-key fallback). Research requires `GROQ_API_KEY`, `TAVILY_API_KEY` (or optional SearXNG), either `COMMERCE_RESEARCH_WORKER_CONFIGURED=true` or `COMMERCE_RESEARCH_WORKER_ENABLED=true`, and a separate worker process with `COMMERCE_SUPABASE_SERVICE_ROLE_KEY`. Apply migrations in timestamp order, including `20261210000500_commerce_decision_engine.sql`, `20261210001000_commerce_research_provider_cache.sql`, `20261210001500_commerce_weekly_reports.sql`, and `20261210002000_commerce_public_pages_and_pricing.sql`, to the dedicated Supabase project; never expose service-role or SMTP credentials to the browser. Public product pages and Amazon preparation also require `COMMERCE_PUBLIC_SITE_URL` to be set to the deployed HTTPS origin. SMTP delivery additionally requires the Commerce-prefixed SMTP variables in the local setup guide. See [README.md](README.md) for setup.

## Validation

- Passed in this continuation: web TypeScript type-check; 12 focused tests covering public-product helpers, opportunity scoring, and research readiness/provider behavior; ESLint on changed application files; Prettier on changed source/docs; and `git diff --check`.
- Production build and local login-page startup were not rerun after the latest UI changes.
- A real Groq structured-JSON probe passed in a prior pass; no customer data was sent.
- Read-only authenticated schema probes confirmed the public-page, Amazon, retailer-price, and supplier-qualification tables are still absent. The worker's cache/report startup checks passed; no live data was written by schema probes. The migration remains unapplied because this workspace has no SQL migration execution access.
- Live Tavily authentication and worker startup are verified; end-to-end processing of a queued research job is not. SearXNG is an optional alternative, not a worker prerequisite.
