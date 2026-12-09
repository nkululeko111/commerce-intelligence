# Local development setup

## Requirements

- Git
- Node.js 22
- pnpm 9.15.9
- A Supabase project with the Commerce Intelligence migrations applied

Docker and Docker Compose v2 are optional for running the web app in its container.

## Install

From the repository root:

```powershell
corepack enable
pnpm install
```

## Configure Supabase

Copy the safe example and set the project URL and publishable key in the ignored local `.env`:

```powershell
Copy-Item .env.example .env
```

Apply the SQL files in `supabase/migrations/` to the dedicated Supabase project in timestamp order and create an authorised operator in Supabase Auth. The decision-engine migration is `20261210000500_commerce_decision_engine.sql`; it adds structured specialist outputs, financial scenarios, opportunity assessments, and verification-review history. The research-provider-cache and weekly-reports migrations are `20261210001000_commerce_research_provider_cache.sql` and `20261210001500_commerce_weekly_reports.sql`. Never expose service-role, provider, or SMTP credentials as `NEXT_PUBLIC_*` variables.

The additive `20261210002000_commerce_public_pages_and_pricing.sql` migration enables owner-confirmed public product pages, Seller Central URL-listing approval tracking, source-linked retailer-price history, and supplier qualification reviews. Apply it after the earlier catalogue and decision-engine migrations. Public access checks and Amazon preparation require `COMMERCE_PUBLIC_SITE_URL` to be set to the deployed HTTPS origin.

For research execution, configure `GROQ_API_KEY`, `GROQ_MODEL`, and the server-only `TAVILY_API_KEY`. Tavily is the default hosted search and extraction provider. `COMMERCE_RESEARCH_PROVIDER=searxng` and `COMMERCE_SEARXNG_URL` select the optional SearXNG alternative; without an explicit selection, SearXNG can provide fallback search when Tavily is unavailable. Set `COMMERCE_RESEARCH_WORKER_CONFIGURED=true` only when the separate worker is configured; `COMMERCE_RESEARCH_WORKER_ENABLED=true` is also accepted as an alias. The worker requires `COMMERCE_SUPABASE_SERVICE_ROLE_KEY`; keep it server-side and only provide it to the worker process. Optional secondary inference uses `COMMERCE_SECONDARY_LLM_BASE_URL`, `COMMERCE_SECONDARY_LLM_API_KEY`, and `COMMERCE_SECONDARY_LLM_MODEL`.

## Run

Start the application locally:

```powershell
pnpm dev:web
```

Open <http://localhost:3000/commerce-intelligence/login>.

Run the persistent research worker in another terminal:

```powershell
corepack pnpm worker:web:research
```

The worker requires the commerce research, decision-engine, research-provider-cache, and weekly-reports migrations, a configured research provider, a configured LLM, and the worker-only Supabase service-role key. It claims queued jobs from Supabase, records Chief and specialist execution outputs and source evidence, retries failed work, and processes enabled weekly research schedules. Scheduled jobs save a structured report before delivery. To enable SMTP delivery, set `COMMERCE_EMAIL_SMTP_HOST`, `COMMERCE_EMAIL_SMTP_PORT`, `COMMERCE_EMAIL_SMTP_SECURE`, optional `COMMERCE_EMAIL_SMTP_USER` and `COMMERCE_EMAIL_SMTP_PASSWORD`, `COMMERCE_EMAIL_FROM`, and `COMMERCE_REPORT_EMAIL_TO`. Without SMTP settings, reports are saved and marked `not_configured`; delivery failures are saved separately from the report. Tavily search/extraction results are cached for six hours per owner and query; a cache read failure prevents the external request. The web server does not run this worker in-process.

Alternatively, after configuring `.env`, run the web-only Compose service:

```powershell
docker compose up --build
```

To start the worker as a separate Compose process, configure the worker-only service-role key and run:

```powershell
docker compose --profile research up --build
```

The application uses its Next.js server route handlers and the configured Supabase project. Compose does not start a local PostgreSQL server, separate API, or SearXNG instance.

## Checks

```powershell
pnpm format:check
pnpm lint:web
pnpm typecheck:web
pnpm test:web
pnpm build:web
```

## Data safety

Do not drop or reset the Supabase project or its tables when cleaning or rebuilding application code. Keep local credentials in ignored files and use synthetic data for manual testing.
