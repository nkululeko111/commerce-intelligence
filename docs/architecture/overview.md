# Commerce Intelligence architecture

## Product identity and boundary

The ZAR HORIZON Commerce Intelligence Engine is an independent business application owned by Zar Horizon (Pty) Ltd. It is exclusively for commerce research, product intelligence, and commercial operations. Its application boundary does not include unrelated products, databases, authentication, agent configurations, or backend services.

## Current implementation

- `apps/web` is a Next.js application using React, TypeScript, and Tailwind CSS.
- The Next.js app serves the UI and its server-side route handlers.
- A dedicated Supabase project provides operator authentication through Supabase Auth and stores records in the Commerce Intelligence PostgreSQL schema. Row-level security scopes records to their owner.
- `supabase/migrations/` contains the app-owned schema history.
- Local development uses pnpm. The optional Compose configuration starts only the web app and connects it to the configured Supabase project.

The authenticated web app is at `/commerce-intelligence`; `/commerce` redirects to it. Commerce pages and their route handlers use the Supabase session and commerce tables.

## Commerce capabilities

The product scope covers discovery and evaluation of products, markets, trends, seasons, customers, competitors, and suppliers; deterministic profitability and landed-cost analysis; opportunity scoring; marketplace intelligence; listing preparation; inventory and sales intelligence; forecasting; and commercial decision support.

The intended central orchestrator is the **Chief Commerce Intelligence Agent**. Any future specialist agents must operate only on commerce tasks and use approved commerce data and integrations. The current repository does not implement AI orchestration or live research ingestion; see [BUILD_STATUS.md](../../BUILD_STATUS.md).

## Data and trust boundaries

- Supabase Auth is the source of the signed-in user identity.
- Server-side handlers must verify the user before reading or writing user-owned data.
- Row-level security remains enabled for commerce tables; application checks do not replace database policies.
- Financial and landed-cost calculations must be deterministic and auditable.
- Evidence, estimates, assumptions, and verified claims must remain distinguishable.
- Public Supabase URL and publishable key are configuration, not privileged credentials. Service-role credentials must remain server-only.

## Explicit non-dependencies

All application data requests use the Next.js server handlers and the dedicated Supabase project. Application code and data remain within the Commerce Intelligence boundary.

## Current limitations

Marketplace data ingestion, external research providers, forecasting, and agent orchestration are not active. The interface must not imply these capabilities are live until their commerce contracts, data flows, controls, and implementations exist.
