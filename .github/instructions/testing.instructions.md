---
applyTo: 'apps/web/**/*.{ts,tsx},tests/**/*.ts,**/*.{yaml,yml}'
---

# Testing and quality assurance instructions

- Run the smallest relevant available checks and report only what was actually verified.
- For web changes, use the available Prettier, ESLint, TypeScript, test, and build commands as applicable.
- For authentication or data-boundary changes, verify server-side user checks and Supabase row-level security assumptions.
- Do not run destructive migrations against a live Supabase project as a routine test.
- If a check cannot run because a tool or dependency is unavailable, state the exact blocker.

Read `docs/development/` and the relevant product, architecture, or database docs before interpreting a check as authoritative.
