# ZAR HORIZON COMMERCE INTELLIGENCE ENGINE

The ZAR HORIZON Commerce Intelligence Engine is a standalone business application owned by Zar Horizon (Pty) Ltd. It supports commerce research, product intelligence, and commercial operations. It does not depend on other product applications or their data, services, agents, or credentials.

## Product scope

The product is focused exclusively on:

- product discovery and opportunity research,
- market, trend, seasonal, customer, and competitor intelligence,
- supplier discovery and evaluation,
- product profitability and landed-cost calculations,
- opportunity scoring and Amazon marketplace intelligence,
- product listing preparation,
- inventory and sales intelligence,
- commerce forecasting and commercial decision support.

The research worker now coordinates the Chief workflow with twelve commerce specialists, reuses earlier findings, records structured execution outputs, and synthesizes a final report for each job. Product-discovery research creates up to five deduplicated, source-linked `discovered` catalogue records for the owner. Deterministic unit economics and evidence-gated opportunity scoring are available for manually maintained products; innovation and merchandising agents can produce source-linked proposals. This is not a fully autonomous commercial platform: see [BUILD_STATUS.md](BUILD_STATUS.md) for the current boundaries and unimplemented workflows.

## Architecture

- `apps/web` — Next.js, React, TypeScript, and Tailwind application, including server-side route handlers.
- A dedicated Supabase project — application authentication through Supabase Auth and the Commerce Intelligence PostgreSQL schema, secured with owner-scoped row-level security.
- An optional persistent research worker — Supabase-backed queue/scheduler, Tavily-first public-web search and extraction, optional SearXNG retrieval, and server-side LLM analysis.
- `supabase/migrations/` — commerce-owned schema migrations; these are retained and are the only database migrations in this repository.
- `docs/` — current commerce architecture and development guidance.

The web app requires `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the supported anon-key fallback). Research additionally uses server-only `GROQ_API_KEY`, `TAVILY_API_KEY` (primary hosted search/extraction), `COMMERCE_RESEARCH_WORKER_CONFIGURED`, and a worker-only `COMMERCE_SUPABASE_SERVICE_ROLE_KEY`. `COMMERCE_SEARXNG_URL` is an optional interchangeable provider/fallback; `COMMERCE_RESEARCH_PROVIDER` can select it explicitly. A secondary LLM can be configured with the `COMMERCE_SECONDARY_LLM_*` variables. Never expose provider or service-role credentials through a `NEXT_PUBLIC_*` variable. Readiness in Settings reflects configuration only; it is not proof of a successful authenticated provider request.

## Prerequisites

- Node.js 22
- pnpm 9.15.9 (Corepack is included with Node.js)
- A Supabase project with the Commerce Intelligence migrations applied
- Docker with Docker Compose v2 only if using the optional web container

## Local setup

1. Install the JavaScript workspace:

   ```powershell
   corepack enable
   corepack pnpm install
   ```

2. Configure local Supabase credentials:

   ```powershell
   Copy-Item .env.example .env
   ```

   Set the Supabase variables in the ignored local `.env`. For research, also set the Groq key/model, the Commerce Tavily API key, the worker flag, and the worker-only service-role key. `COMMERCE_SEARXNG_URL` is optional. Set the Commerce-prefixed SMTP variables to email saved weekly reports; without them reports are still saved and delivery is recorded as not configured. The service-role, provider, and SMTP credentials must never be copied into a `NEXT_PUBLIC_*` variable.

3. Create a dedicated Supabase project for this application and apply the commerce migrations in timestamp order:

   - `supabase/migrations/20261209183100_commerce_mvp.sql`
   - `supabase/migrations/20261209191800_commerce_discovery_ui.sql`
   - `supabase/migrations/20261209224500_commerce_catalogue_foundation.sql`
   - `supabase/migrations/20261209233000_commerce_research_engine.sql`
   - `supabase/migrations/20261210000500_commerce_decision_engine.sql`
   - `supabase/migrations/20261210001000_commerce_research_provider_cache.sql`
   - `supabase/migrations/20261210001500_commerce_weekly_reports.sql`

4. Create an authorised operator in Supabase Auth, then start the app:

   ```powershell
   corepack pnpm dev:web
   ```

   Open <http://localhost:3000/commerce-intelligence/login>.

5. Start the persistent research worker in a separate terminal after configuring Tavily (or optional SearXNG) and the worker-only service-role key:

   ```powershell
   corepack pnpm worker:web:research
   ```

The worker claims persisted jobs, retries failed executions, stores source-backed observations, and enqueues configured weekly research schedules. Scheduled runs save a structured weekly report before attempting SMTP delivery. Weekly schedules default to Sunday at 06:00 in `Africa/Johannesburg` and can be changed in the research controls. The app does not bundle SearXNG; configure a reachable Commerce-owned endpoint only if using it. The worker must be run as a separate long-lived process.

The Next.js server route handlers use the authenticated Supabase session for commerce reads and writes. The app does not require a separate API service or local application database.

### Optional Docker Compose

After setting the same two Supabase variables in `.env`, run:

```powershell
docker compose up --build
```

This starts the Commerce Intelligence web application only. To run the persistent research worker in Compose, configure the worker credentials and start the `research` profile with `docker compose --profile research up --build`. Neither Compose mode starts a local PostgreSQL database or a SearXNG instance.

## Commerce workspace

The authenticated workspace is under `apps/web/app/commerce-intelligence/`. It includes product discovery, catalog search and filtering, product details, manual product and supplier records, supplier quote history, research job and agent execution history, source evidence review, financial scenarios, opportunity assessment, and saved scheduled research reports with delivery status. Research findings remain unverified until an owner reviews the retrieved source page. Public product pages and manual Amazon Seller Central URL-listing status tracking are implemented behind the `20261210002000_commerce_public_pages_and_pricing.sql` migration and a configured public HTTPS origin. Retailer prices and supplier qualifications require owner verification; the performance-feedback entry workflow is not implemented.

The `/commerce` URL redirects to `/commerce-intelligence`.

## Validation

```powershell
corepack pnpm format:check
corepack pnpm lint:web
corepack pnpm typecheck:web
corepack pnpm test:web
corepack pnpm build:web
```

## Security and data handling

- Keep local credentials in ignored `.env` files; tracked examples contain placeholders only.
- Keep service-role credentials server-only.
- Preserve Supabase row-level security and authenticated, owner-scoped data access.
- Do not delete, reset, or migrate production commerce data as part of application cleanup.
- Clearly distinguish verified information from estimates and assumptions.

See [architecture overview](docs/architecture/overview.md), [commerce data architecture](docs/database/database-architecture-overview.md), and [local development setup](docs/development/local-development-setup.md).
