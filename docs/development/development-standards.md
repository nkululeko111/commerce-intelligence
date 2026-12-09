# Development standards

## Technology

- Use TypeScript for the Next.js application and its server-side route handlers.
- Follow existing React, Next.js, and Tailwind patterns.
- Keep Supabase Auth and owner-scoped data access aligned with the existing server-client and row-level security model.
- Use pnpm for workspace dependency management.

## Code quality

- Prefer small, typed, maintainable changes.
- Surface validation and operational errors clearly; do not silently substitute success-shaped results.
- Keep financial calculations deterministic and auditable.
- Distinguish verified information, estimates, and assumptions in commerce research.
- Avoid unnecessary dependencies, wrappers, and infrastructure.

## Validation

Run the relevant checks available in the repository:

```powershell
pnpm format:check
pnpm lint:web
pnpm typecheck:web
pnpm test:web
pnpm build:web
```

Add focused tests for behavior introduced or corrected. Do not claim a capability is implemented unless it is present and validated.

## Configuration and security

- Keep real credentials in ignored local environment files or deployment secret stores.
- Tracked environment examples must contain placeholders only.
- Never expose privileged credentials to browser code.
- Preserve authenticated, owner-scoped access and existing data.

## Documentation

Keep the README, product, architecture, database, and setup docs accurate when implementation or operational boundaries change.
