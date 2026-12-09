---
applyTo: 'apps/web/app/api/**/*.ts,apps/web/lib/**/*.ts'
---

# Server-side application instructions

- Use the existing Next.js route handlers and Supabase server client for server-side application work.
- Do not add routes, schemas, integrations, or external services without explicit approval.
- Verify the authenticated user server-side before accessing or mutating user-owned data.
- Preserve Supabase row-level security and the existing owner-scoped data model.
- Keep changes typed, focused, and consistent with existing repository patterns.

Read `docs/architecture/overview.md`, `docs/database/database-architecture-overview.md`, and the relevant API route before changes.
