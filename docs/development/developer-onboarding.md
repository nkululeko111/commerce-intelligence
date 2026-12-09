# Developer onboarding

## 1. Prepare the environment

Install Git, Node.js 22, and pnpm 9.15.9. Docker Compose v2 is optional.

## 2. Install dependencies

From the repository root:

```powershell
corepack enable
pnpm install
```

## 3. Configure the Commerce Intelligence project

Copy `.env.example` to `.env`, then set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the dedicated Commerce Intelligence Supabase project. Apply the migrations in `supabase/migrations/` in timestamp order and create an operator in Supabase Auth.

Do not use credentials or databases from unrelated applications. Keep service-role credentials out of browser-visible variables and tracked files.

## 4. Start and validate the app

```powershell
pnpm dev:web
pnpm lint:web
pnpm typecheck:web
pnpm test:web
```

Open <http://localhost:3000/commerce-intelligence/login>. `pnpm build:web` verifies the production build. Optional Docker startup uses `docker compose up --build` and starts only the web app.

## 5. Development boundaries

Keep changes commerce-focused, preserve existing commerce data and row-level security, and do not claim integrations or AI agents are implemented unless they are present and verified.
