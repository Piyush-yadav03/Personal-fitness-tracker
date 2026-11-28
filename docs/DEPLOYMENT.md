# Deployment

The web and API build independently. The provided Compose profile runs PostgreSQL, Redis, API and web. Production should use managed PostgreSQL with point-in-time recovery, managed Redis, private S3-compatible storage, TLS at the edge, secret-manager injection and separate migration credentials.

Before production: replace all secrets, enable secure cookies, set an exact CORS allowlist, run migrations as a distinct job, verify backup restore, configure telemetry/alerts and complete the authorization/upload abuse test matrix.

## Vercel

The root `vercel.json` defines two services: the FastAPI backend at `apps/api` (`app.main:app`) and the Next.js frontend at `apps/web`. Requests to `/api/*` go to the API service; all other paths go to the web service. The browser uses the same-origin `/api/v1` path.

Configure a persistent database for production. The API accepts `TURSO_DATABASE_URL` with `TURSO_AUTH_TOKEN`, or a managed Postgres URL through `DATABASE_URL`, `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `POSTGRES_URL_NON_POOLING`, or `NEON_DATABASE_URL`. Turso takes precedence when both database types are configured, and Postgres URLs are normalized to the installed psycopg driver. Without a configured database, the API falls back to SQLite under `/tmp` so deployments can start; Vercel's filesystem is ephemeral, so this fallback is only for previews and smoke tests and must not be used for user accounts or production data.

On Vercel, the API defaults to production mode and secure session cookies. For a new Turso database, create the schema once and seed the reference catalogues with `python scripts/seed_turso.py` while `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are set. The script refuses to modify a partially populated catalogue. After initialization, set `AUTO_CREATE_DB=false` in Vercel so cold starts do not perform schema introspection.
