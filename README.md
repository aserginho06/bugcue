# BugCue 0.1.1

BugCue combines a React/Vite dashboard, an isolated external widget, and a Fastify API. Development and tests use SQLite plus local private files. Production uses Supabase PostgreSQL and a private Supabase Storage bucket while Fastify serves the dashboard, `widget.js`, API, and SPA fallback from one origin.

## Local development

Use Node.js `24.16.0`, copy `.env.example` to `.env`, then run:

```bash
npm ci
npm run db:migrate
npm run server:dev
npm run dev
```

The dashboard defaults to `http://localhost:5173`; the API defaults to `http://127.0.0.1:3001`. Local screenshots stay below `UPLOAD_DIR`, which must not be public. Run `npm run validate` for the complete gate.

## Supabase setup

1. Create a Supabase project and copy its PostgreSQL connection string. Use the pooler connection suitable for a persistent server and require TLS.
2. In Storage, create the bucket named by `SUPABASE_BUCKET` and keep it private. Do not add a public read policy.
3. Apply `server/drizzle-postgres/0000_initial.sql` once with `npm run db:migrate:prod` using the production variables. The migration is idempotent and mirrors the SQLite tables, indexes, ownership fields, and cascades.
4. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only. Never prefix it with `VITE_` or place it in Render build arguments.

## Render deployment

Create a Blueprint from `render.yaml`. Set these secret/environment values in Render:

- `APP_ORIGIN`: the final HTTPS Render service origin, with no trailing path;
- `DATABASE_URL`: the Supabase PostgreSQL connection string;
- `SUPABASE_URL`: the project URL;
- `SUPABASE_SERVICE_ROLE_KEY`: the service-role key;
- `SUPABASE_BUCKET`: the private bucket name.

The Docker image builds the frontend, widget, and API. Run the migration separately, then use `npm run server:start` as the Render Docker Command so Fastify can bind to Render's `PORT` immediately. Production frontend requests default to the same origin, so `VITE_API_URL` is unnecessary. `/health` returns only `{"status":"ok"}`.

Account recovery and optional email verification use Resend. Verify a sending domain in Resend, create a server API key, and set `RESEND_API_KEY` plus `EMAIL_FROM` (for example, `BugCue <account@example.com>`) in Render. Production startup rejects missing email configuration. Codes expire after 15 minutes, are stored only as hashes, and are never logged.

## Local backup and restore

The backup scripts apply only to the local SQLite/file adapter. The restore target must be empty.

```bash
npm run backup -- ./backups/2026-09-24
npm run restore -- ./backups/2026-09-24
```

Use Supabase-managed database backups/export and Storage tooling for production data.

## Security and limits

Authenticated mutations require the exact application origin. Widget reports require the project's registered origin. Screenshots are capped at 800 KB and can only be read through the authenticated API route. The free application plan allows 3 projects per user, 100 reports per project, and 20 comments per report.

## Limitations

- Render and Supabase free services can sleep, throttle, pause, or change quotas; cold starts are expected.
- PostgreSQL migration is one-way in this block; automatic SQLite-to-PostgreSQL data transfer is not included.
- Production backup automation, multiple regions, payments, email, teams, analytics, AI, and custom domains are outside scope.
- XHR telemetry remains outside scope.
