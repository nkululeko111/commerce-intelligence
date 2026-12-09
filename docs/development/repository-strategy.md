# Repository strategy

## Purpose

This repository contains the standalone ZAR HORIZON Commerce Intelligence Engine, owned by Zar Horizon (Pty) Ltd.

## Current structure

- `apps/web` contains the Next.js application, UI, and server-side route handlers.
- `supabase/migrations` contains the Commerce Intelligence PostgreSQL schema migrations.
- `docs` contains product, architecture, database, and development guidance for this application.
- `.github/workflows` contains the web application CI workflow.

The web application and its server-side route handlers form the application service boundary. Supabase Auth and the Commerce Intelligence schema provide application identity and persistence.

## Repository principles

- Keep implementation focused on commerce research, product intelligence, and commercial operations.
- Preserve the application boundary and existing commerce data.
- Keep changes small, typed, testable, and documented where they affect the architecture.
- Do not add services, external integrations, agent execution, or data models without explicit approval.
