# Environment configuration

## Application variables

The Commerce Intelligence Engine uses the following public Supabase configuration:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

The web app also accepts `NEXT_PUBLIC_SUPABASE_ANON_KEY` as a compatibility fallback. The repository-root `.env.example` and `.env.development.example` contain placeholders only.

## Local configuration

Copy the example file and add the values for the dedicated Commerce Intelligence Supabase project:

```powershell
Copy-Item .env.example .env
```

Local `.env` files are ignored by Git. Do not copy credentials from another application or store customer data in environment variables.

## Deployment

Set the same public Supabase URL and publishable key in the deployment environment. Never expose a Supabase service-role key through a `NEXT_PUBLIC_*` variable; privileged credentials must remain server-only.

## Security

- Keep all real credentials out of tracked files, documentation, logs, and client-visible code.
- Use only placeholders in tracked example files.
- Do not add application settings for unused services or integrations.
