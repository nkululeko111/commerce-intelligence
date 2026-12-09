# Docker and local services

## Current Compose service

The optional `docker-compose.yml` runs only the Next.js web application. The app connects to its dedicated Supabase project using `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the local `.env`.

Compose does not start a local database or separate API service. Persistent commerce data remains in the configured Supabase project and is not modified by starting or stopping the web container.

## Run

```powershell
docker compose up --build
```

Stop the web container with:

```powershell
docker compose down
```

Do not use destructive volume options as part of routine application cleanup. The web service has no application data volume to delete.

## Configuration hygiene

- Keep real credentials out of tracked files.
- Use placeholders in `.env.example`.
- Do not add local services or external integrations without an approved product requirement.
- Keep production deployment configuration separate from local Compose settings.
