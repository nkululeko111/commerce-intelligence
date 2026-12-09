---
applyTo: 'docker-compose.yml,.github/workflows/**/*.yml,.env*,pnpm-workspace.yaml,package.json'
---

# Infrastructure and configuration instructions

- Keep infrastructure aligned with the standalone Commerce Intelligence application.
- Do not modify production configuration or deployment settings without explicit approval.
- Keep the optional local Compose stack minimal; it runs only the web application and connects to the configured dedicated Supabase project.
- Keep tracked environment examples placeholder-only; never expose service-role keys or other secrets through client-visible variables.
- Do not add unrelated services, application dependencies, or environment variables.
- Update `README.md` and the relevant `docs/development/` guidance when changing environment or local-service behavior.

Read the development docs, `README.md`, and `.github/workflows/ci.yml` before infrastructure changes.
