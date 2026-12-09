# CI foundation

## Current workflow

`.github/workflows/ci.yml` runs for pushes to `main` and pull requests. It installs the pnpm workspace and validates the web application with formatting, lint, type-check, tests, and a production build.

The workflow does not provision application databases or run migrations. Commerce Supabase migrations are retained under `supabase/migrations/` and are applied to the dedicated project through the documented setup process.

## Validation commands

```powershell
pnpm install
pnpm format:check
pnpm lint:web
pnpm typecheck:web
pnpm test:web
pnpm build:web
```

## Deployment

The repository does not claim to implement a production deployment pipeline. Deployment configuration and credentials require explicit approval and must be managed outside tracked files.
