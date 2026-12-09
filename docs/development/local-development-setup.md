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

Apply the SQL files in `supabase/migrations/` to the Supabase project in timestamp order and create an authorised operator in Supabase Auth. Never expose a service-role key as a `NEXT_PUBLIC_*` variable.

## Run

Start the application locally:

```powershell
pnpm dev:web
```

Open <http://localhost:3000/commerce-intelligence/login>.

Alternatively, after configuring `.env`, run the web-only Compose service:

```powershell
docker compose up --build
```

The application uses its Next.js server route handlers and the configured Supabase project. It does not start a local PostgreSQL server or a separate API.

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
