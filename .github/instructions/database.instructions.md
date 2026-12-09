---
applyTo: 'docs/database/**/*.md,supabase/**/*.sql,apps/web/lib/supabase/**/*.ts'
---

# Commerce data and database instructions

- Use the dedicated Supabase project and Commerce Intelligence schema as this application's only data boundary.
- Preserve existing commerce data. Do not drop tables, reset a project, or modify data through cleanup work.
- Keep owner-scoped access enforced by Supabase row-level security and authenticated server-side handlers.
- Do not add or modify database models or migrations without explicit approval.
- Do not connect to or reuse another application's database or tables.

Read `docs/database/` and `docs/architecture/overview.md` before approved database changes.
