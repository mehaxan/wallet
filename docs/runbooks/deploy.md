# Deploy

One Docker image (see `Dockerfile`) serves the API and the built web app on one origin. Railway runs it with
`railway.json` (health check `/api/health`).

There is one environment, `production`. Every push to `main` deploys it once CI passes (or by hand from
**Actions › Deploy › Run workflow**). It has its own Postgres with nightly encrypted backups. Test locally
before merging (`pnpm nx serve api`, `pnpm nx serve web`, the e2e smoke test).

## One-time Railway setup

1. Create a project with one environment, `production`. Add a **Postgres** service (18 at the time of writing; the image's `pg_dump` must be at least the server's major version)
   and a service named `wallet` from this repo, with automatic deploys **off** (GitHub Actions deploys).
2. Variables for `wallet` (see `.env.example`): `DATABASE_URL` (reference the Postgres
   service), `APP_URL`, `SETUP_TOKEN` (until setup is done), `TOTP_ENCRYPTION_KEY`, `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, and the backup variables from [backup.md](backup.md).
3. Create a project token for `production` and save it in GitHub as the `RAILWAY_TOKEN` secret of the
   GitHub environment `production`. Set the `APP_URL` variable on that GitHub environment so the workflow can
   wait for `/api/health`.

## Releasing

Merge to `main`. CI runs lint, typecheck, tests and build, then calls Deploy, which uploads to Railway and
waits for `/api/health`. The build's commit SHA shows in **More › About** and at `/api/health`.

The version in `package.json` only changes when bumped by hand. To force old clients to reload after a
breaking API change, bump it and set `MIN_CLIENT_VERSION` to the new version.

## Rolling back

Revert the commit on `main` (it deploys like any other), or use Railway's rollback on the service. Migrations only move forward, so a rollback across a migration needs a
restore (see [restore.md](restore.md)).

## Performance check

Locally, against a throwaway database: `node dist/apps/api/main.js seed-sample --years 5`, then check that
Home, Activity and Reports stay fast (NFR-PRF). Never run `seed-sample` against production.
