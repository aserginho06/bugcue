# BugCue 0.1.1

BugCue is a React/Vite dashboard, an isolated external widget, and a Fastify API backed by SQLite and Drizzle ORM.

## Local installation

Use Node.js `24.16.0`, copy `.env.example` to `.env`, then run:

```bash
npm ci
npm run db:migrate
npm run server:dev
npm run dev
```

The dashboard defaults to `http://localhost:5173` and the API to `http://127.0.0.1:3001`. `VITE_API_URL` must point to the API. Run the full gate with `npm run validate`.

## Production

Set `NODE_ENV=production`, `APP_ORIGIN`, `DATABASE_PATH`, `UPLOAD_DIR`, `API_HOST`, `API_PORT`, `SESSION_TTL_HOURS`, `LOG_LEVEL`, and the frontend `VITE_API_URL`. Production requires explicit application origin, database path, and upload directory. Terminate TLS in front of the API so the Secure session cookie is used correctly. Persist the database and uploads outside the image and never expose uploads as a static directory.

Build and start the API:

```bash
npm ci
npm run server:build
npm run db:migrate
npm run server:start
```

The minimal container image can be built with `docker build -t bugcue-api .`. Its `/health` endpoint returns only `{"status":"ok"}`.

## Backup and restore

Stop writes while restoring. Backups validate SQLite integrity and SHA-256 hashes for the database and uploads. The restore target must be empty.

```bash
npm run backup -- ./backups/2026-09-24
npm run restore -- ./backups/2026-09-24
```

## Security and limits

Authenticated mutations require the exact `APP_ORIGIN`; widget reports require the registered project origin. Sessions use hashed random tokens in HttpOnly cookies. Screenshots are owner-only, path-confined, capped at 800 KB, and served with `nosniff`. The provisional free plan allows 3 projects per user, 100 reports per project, and 20 comments per report. Login, registration, and public report submission are rate-limited.

## Current limitations

- SQLite and uploads require persistent local storage and single-writer operational care.
- No payments, email, password recovery, teams, analytics, AI, or managed deployment.
- XHR telemetry remains outside scope.
