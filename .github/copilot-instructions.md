# GitHub Copilot repository instructions

This repository is the standalone ZAR HORIZON Commerce Intelligence Engine, owned by Zar Horizon (Pty) Ltd. The application is focused exclusively on commerce research, product intelligence, and commercial operations.

## Architecture

- `apps/web` is the Next.js application and its server-side route handlers.
- Supabase Auth and the Commerce Intelligence PostgreSQL schema provide the application's authentication and persistent data.
- The Commerce Intelligence schema and `NEXT_PUBLIC_SUPABASE_*` configuration are the only application data/configuration boundary.
- Do not add imports, routes, agents, prompts, credentials, or service dependencies from unrelated products.
- The Chief Commerce Intelligence Agent and specialist commerce agents are product direction, not currently implemented capabilities. Do not imply they are operational.

## Required workflow

1. Read the relevant docs and code before changing a subsystem.
2. Keep changes narrow, understandable, and testable.
3. Inspect `git status` before substantial work and preserve unrelated changes.
4. Keep secrets and customer data out of tracked files, prompts, and logs.
5. Preserve existing commerce data; do not drop tables, databases, or volumes.
6. Run available relevant checks and report only what was actually verified.

## Boundaries

- Do not create unapproved product features, pages, API routes, integrations, or database entities.
- Do not add AI providers or external services without explicit approval.
- Keep financial calculations deterministic and auditable, and label assumptions and estimates clearly.
- Do not weaken authentication, Supabase row-level security, or approval controls to satisfy a test.
- Do not claim migrations, tests, builds, or deployments passed unless they were run.

## Commands

- `pnpm install`
- `pnpm dev:web`
- `pnpm format:check`
- `pnpm lint:web`
- `pnpm typecheck:web`
- `pnpm test:web`
- `pnpm build:web`

Use the relevant `docs/architecture/`, `docs/database/`, `docs/development/`, and `README.md` guidance.
