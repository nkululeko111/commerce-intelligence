# Development environment decision register

## Decisions

| Area                    | Current decision                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------- |
| Application             | Standalone ZAR HORIZON Commerce Intelligence Engine                                |
| Web stack               | Next.js, React, TypeScript, and Tailwind CSS                                       |
| Package management      | pnpm 9.15.9                                                                        |
| Authentication and data | Dedicated Supabase project with Supabase Auth and the Commerce Intelligence schema |
| Local development       | Next.js dev server; optional web-only Docker Compose                               |
| CI                      | Web formatting, lint, type-check, tests, and production build                      |
| Environment files       | Tracked examples use placeholders; real values remain untracked                    |

## Change control

Keep the environment minimal. New services, databases, provider integrations, or deployment automation require explicit approval and must not introduce dependencies on other application domains.
