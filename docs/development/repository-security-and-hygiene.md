# Repository security and hygiene

## Secrets and customer data

- Keep real credentials in ignored local `.env` files or deployment secret stores.
- Use placeholders only in tracked environment examples.
- Never expose privileged credentials through browser-visible variables, logs, or generated artifacts.
- Keep customer and commerce data out of source control.

## Git and dependencies

- Keep changes reviewable and do not rewrite history without approval.
- Keep the pnpm lockfile current and tracked.
- Avoid unnecessary dependencies and inspect changes before merging.
- Do not commit generated build output or local caches.

## Application data

Preserve the dedicated Supabase project's commerce records and row-level security. Do not reset the project or delete tables as part of repository cleanup.
