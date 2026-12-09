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

The Chief Commerce Intelligence Agent is the intended central orchestrator. Any specialist agents must remain commerce-focused. Agent orchestration and live research-provider ingestion are not implemented yet; see [BUILD_STATUS.md](BUILD_STATUS.md).

## Architecture

- `apps/web` — Next.js, React, TypeScript, and Tailwind application, including server-side route handlers.
- A dedicated Supabase project — application authentication through Supabase Auth and the Commerce Intelligence PostgreSQL schema, secured with owner-scoped row-level security.
- `supabase/migrations/` — commerce-owned schema migrations; these are retained and are the only database migrations in this repository.
- `docs/` — current commerce architecture and development guidance.

The app's own configuration is limited to `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the supported anon-key fallback). Never expose a Supabase service-role key through a `NEXT_PUBLIC_*` variable.

## Prerequisites

- Node.js 22
- pnpm 9.15.9 (Corepack is included with Node.js)
- A Supabase project with the Commerce Intelligence migrations applied
- Docker with Docker Compose v2 only if using the optional web container

## Local setup

1. Install the JavaScript workspace:

   ```powershell
   corepack enable
   pnpm install
   ```

2. Configure local Supabase credentials:

   ```powershell
   Copy-Item .env.example .env
   ```

   Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the ignored local `.env` file.

3. Create a dedicated Supabase project for this application and apply the commerce migrations in timestamp order:

   - `supabase/migrations/20261209183100_commerce_mvp.sql`
   - `supabase/migrations/20261209191800_commerce_discovery_ui.sql`

4. Create an authorised operator in Supabase Auth, then start the app:

   ```powershell
   pnpm dev:web
   ```

   Open <http://localhost:3000/commerce-intelligence/login>.

The Next.js server route handlers use the authenticated Supabase session for commerce reads and writes. The app does not require a separate API service or local application database.

### Optional Docker Compose

After setting the same two Supabase variables in `.env`, run:

```powershell
docker compose up --build
```

This starts only the Commerce Intelligence web application. It does not start or connect to a local PostgreSQL database or a separate API.

## Commerce workspace

The authenticated workspace is under `apps/web/app/commerce-intelligence/`. It includes product discovery, catalog search and filtering, product details, suppliers, research, seasonal views, approvals, watchlists, favorites, and dashboard summaries. Data is read from the Commerce Intelligence Supabase schema; empty states do not invent records or metrics.

The `/commerce` URL redirects to `/commerce-intelligence`.

## Validation

```powershell
pnpm format:check
pnpm lint:web
pnpm typecheck:web
pnpm test:web
pnpm build:web
```

## Security and data handling

- Keep local credentials in ignored `.env` files; tracked examples contain placeholders only.
- Keep service-role credentials server-only.
- Preserve Supabase row-level security and authenticated, owner-scoped data access.
- Do not delete, reset, or migrate production commerce data as part of application cleanup.
- Clearly distinguish verified information from estimates and assumptions.

See [architecture overview](docs/architecture/overview.md), [commerce data architecture](docs/database/database-architecture-overview.md), and [local development setup](docs/development/local-development-setup.md).
