# Commerce Intelligence architecture

## Product identity and boundary

The ZAR HORIZON Commerce Intelligence Engine is an independent business application owned by Zar Horizon (Pty) Ltd. It is exclusively for commerce research, product intelligence, and commercial operations. Its application boundary does not include unrelated products, databases, authentication, agent configurations, or backend services.

## Current implementation

- `apps/web` is a Next.js application using React, TypeScript, and Tailwind CSS.
- The Next.js app serves the UI and its server-side route handlers.
- A dedicated Supabase project provides operator authentication through Supabase Auth and stores records in the Commerce Intelligence PostgreSQL schema. Row-level security scopes records to their owner.
- A separate long-lived worker claims owner-scoped research jobs from a Commerce-owned Supabase queue. It uses Tavily for hosted public search and page extraction, optional SearXNG for interchangeable retrieval/fallback, and Groq for structured evidence analysis; provider keys remain server-side. Product-discovery jobs create up to five deduplicated, source-linked `discovered` catalogue records for the owner.
- `supabase/migrations/` contains the app-owned schema history.
- Local development uses pnpm. The optional Compose profile can run the web app and research worker against the configured Supabase project.

The authenticated web app is at `/commerce-intelligence`; `/commerce` redirects to it. Commerce pages and their route handlers use the Supabase session and commerce tables.

## Commerce capabilities

The product scope covers discovery and evaluation of products, markets, trends, seasons, customers, competitors, and suppliers; deterministic profitability and landed-cost analysis; opportunity scoring; marketplace intelligence; listing preparation; inventory and sales intelligence; forecasting; and commercial decision support.

The research worker coordinates the **Chief Commerce Intelligence Agent** with twelve commerce-specialist roles. Specialists share structured earlier results, store their outputs and source-backed findings, and return a final synthesis. Financial scenarios use deterministic code, and opportunity recommendations require explicit evidence and financial gates. Search snippets and generated claims remain unverified until reviewed; see [BUILD_STATUS.md](../../BUILD_STATUS.md) for workflow boundaries.

Scheduled research runs persist structured weekly reports before attempting configurable SMTP delivery. A delivery failure or missing SMTP configuration does not erase the saved report.

## Data and trust boundaries

- Supabase Auth is the source of the signed-in user identity.
- Server-side handlers must verify the user before reading or writing user-owned data.
- Row-level security remains enabled for commerce tables; application checks do not replace database policies.
- Financial and landed-cost calculations must be deterministic and auditable.
- Evidence, estimates, assumptions, and verified claims must remain distinguishable.
- Public Supabase URL and publishable key are configuration, not privileged credentials. The worker-only service-role credential must remain server-side and must not be passed to the web UI.

## Explicit non-dependencies

All application data requests use the Next.js server handlers and the dedicated Supabase project. Application code and data remain within the Commerce Intelligence boundary.

## Current limitations

Tavily credentials and worker configuration are required for hosted research; SearXNG is an optional alternative. Live provider and SMTP delivery must be separately authenticated and verified. Public product pages, owner approval, public-access checks, and manual Amazon Seller Central URL-listing status tracking are implemented behind the `20261210002000_commerce_public_pages_and_pricing.sql` migration and a configured public HTTPS origin; they are not an Amazon API integration. Retail price observations and supplier qualification/quote comparison require owner review and the same migration. Persistent performance feedback and editable collection workflows are not implemented.
