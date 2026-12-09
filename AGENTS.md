# ZAR HORIZON Commerce Intelligence Engine

This repository contains the standalone commerce intelligence product owned by Zar Horizon (Pty) Ltd.

## Product and architecture boundaries

- Keep all application functionality focused on commerce research, product intelligence, and commercial operations.
- Preserve the existing Next.js application and its Supabase Auth/PostgreSQL data boundary.
- Use only the Commerce Intelligence schema and its own configuration. Do not connect this application to unrelated product databases, APIs, agents, prompts, or credentials.
- Keep recommendations and estimates distinguishable from verified facts. Financial and landed-cost calculations must remain deterministic and auditable.
- Do not claim AI orchestration, live research ingestion, marketplace integrations, or other capabilities are implemented unless they exist and are verified.
- Do not add product features, external services, routes, or data models without explicit approval.

## Development and safety

- Read relevant code and documentation before changing a subsystem.
- Keep changes narrow, testable, and consistent with existing patterns.
- Inspect `git status` before substantial work and do not overwrite unrelated changes.
- Preserve existing commerce data. Do not drop databases, tables, or volumes as part of code cleanup.
- Keep credentials and customer data out of tracked files, prompts, and logs. Tracked environment examples must use placeholders.
- Run the smallest relevant available checks and report what actually ran.
- Do not commit, push, merge, or deploy without explicit authorisation.
