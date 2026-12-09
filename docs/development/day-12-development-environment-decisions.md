# Development environment decisions

## Current setup

- Node.js 22 and pnpm 9.15.9 are used for the web application.
- The application uses a dedicated Supabase project for authentication and commerce data.
- Docker Compose is optional and starts only the web application.
- `.env.example` and `.env.development.example` contain safe placeholders.
- CI validates the web application without connecting to a project database.

## Operating principles

- Keep the local environment reproducible and limited to the application's needs.
- Preserve existing commerce records; do not reset a Supabase project for code changes.
- Keep credentials out of version control and browser-visible privileged configuration.
- Add infrastructure only for an approved, implemented commerce requirement.
