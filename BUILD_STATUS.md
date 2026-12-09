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
- Tavily has not been authenticated with a real request in this environment because no Commerce-owned `TAVILY_API_KEY` is configured. Mocked provider tests pass, but this is not evidence of live service access. Worker execution remains unverified because the worker-enabled flag is false, required cache/report migrations are absent, and no worker process was run. SearXNG is optional and is not configured.

## Decision engine and agent execution

- The Chief coordinates twelve specialist roles in bounded batches. Specialists share prior findings and the Chief synthesizes their outputs; successful work is persisted for job history and retry recovery.
- Product innovation and merchandising can return structured, source-indexed concept and bundle proposals. The output is stored with agent execution history, displayed on the research page, and explicitly treated as a proposal rather than an approved catalogue record.
- Deterministic landed-cost and unit-economics calculations support exchange rates, duty/VAT assumptions, fees, margins, break-even price, suggested price, ROI, and labelled scenarios. Inputs are supplied by the owner or linked quote; scenario multipliers are assumptions.
- Opportunity scoring records evidence coverage, rationale, and recommendation. Launch-first requires positive financial results, verified quote and market evidence, and owner-reviewed competition input; scoring is decision support, not a forecast.
- Owner review and audit history are implemented for research evidence and supplier offers. Supplier discovery outputs remain unverified leads; no supplier quote is fabricated.
- Research execution history now displays persisted structured specialist outputs, including inputs still required by financial, performance, and Amazon-preparation checks.

## Not implemented or not connected

- Retailer prices and supplier leads remain unverified research observations, not qualified offers.
- An editable collection or product-concept workflow that promotes AI proposals into the manual catalogue.
- A public product-page publishing workflow or Amazon URL submission and approval tracking. The Amazon agent checks local metadata only; it does not verify public accessibility or publish.
- A user workflow for recording actual sales, returns, costs, or feedback and supplying those records to the performance agent.
- Amazon SP-API, sales/order synchronization, inventory movements, purchasing, or supplier commitments.

These remain unimplemented capabilities, not active integrations or workflows. SMTP delivery uses Commerce-prefixed variables and is not active until explicitly configured.

## Configuration and setup

The web app uses `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (with the supported anon-key fallback). Research requires `GROQ_API_KEY`, `TAVILY_API_KEY` (or optional SearXNG), `COMMERCE_RESEARCH_WORKER_CONFIGURED=true`, and a separate worker process with `COMMERCE_SUPABASE_SERVICE_ROLE_KEY`. Apply migrations in timestamp order, including `20261210000500_commerce_decision_engine.sql`, `20261210001000_commerce_research_provider_cache.sql`, and `20261210001500_commerce_weekly_reports.sql`, to the dedicated Supabase project; never expose service-role or SMTP credentials to the browser. SMTP delivery additionally requires the Commerce-prefixed SMTP variables in the local setup guide. See [README.md](README.md) for setup.

## Validation

- Passed in this continuation: all 22 web tests, web TypeScript type-check, ESLint on changed application files, Prettier on changed source/docs files, and `git diff --check`.
- A prior validation pass confirmed production build and local login-page startup; those checks were not rerun after the latest UI changes.
- A real Groq structured-JSON probe passed in a prior pass; no customer data was sent.
- Read-only authenticated schema probes returned HTTP 200 for selected existing catalogue, research, and decision-engine tables, and 404 for the new cache and reports tables. No live writes were made. The Supabase CLI/project link and database password/access token are unavailable, so those migrations could not be applied from this workspace.
- Live Tavily and worker execution remain unverified until the Commerce-owned Tavily credential and required migrations are available, the worker is enabled, and its process is started. SearXNG is an optional alternative, not a worker prerequisite.
