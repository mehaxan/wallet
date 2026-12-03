# Deploy

One Docker image (see `Dockerfile`) serves the API and the built web app on one origin. Railway runs it with
`railway.json` (health check `/api/health`).

| Environment | Deploys from | Database |
| --- | --- | --- |
| staging | every push to `main` | its own Postgres, sample data allowed (`seed-sample`) |
| production | release tags `v*` created by release-please | its own Postgres, nightly encrypted backups |

## One-time Railway setup

1. Create a project with two environments, `staging` and `production`. In each, add a **Postgres** service (18 at the time of writing; the image's `pg_dump` must be at least the server's major version)
   and a service named `wallet` from this repo, with automatic deploys **off** (GitHub Actions deploys).
2. Variables for `wallet` in each environment (see `.env.example`): `DATABASE_URL` (reference the Postgres
   service), `APP_URL`, `SETUP_TOKEN` (until setup is done), `TOTP_ENCRYPTION_KEY`, `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, and in production the backup variables from [backup.md](backup.md).
3. Create a project token for each environment and save it in GitHub as the `RAILWAY_TOKEN` secret of the
   GitHub environments `staging` and `production`. Set the `APP_URL` variable on each GitHub environment so
   the workflow can wait for `/api/health`.

## Releasing

Merging to `main` updates the release-please pull request. Merging that PR bumps `package.json`, writes
`CHANGELOG.md` and tags `vX.Y.Z`; the tag deploys production. The version and commit show in
**More › About** and at `/api/health`.

To force old clients to reload after a breaking API change, set `MIN_CLIENT_VERSION` to the new version.

## Rolling back

Redeploy the previous tag: **Actions › Deploy › Run workflow** on the old tag with `production`, or use
Railway's rollback on the service. Migrations only move forward, so a rollback across a migration needs a
restore (see [restore.md](restore.md)).

## Performance check

On staging: `railway run --service wallet --environment staging node main.js seed-sample --years 5`, then
check that Home, Activity and Reports stay fast (NFR-PRF).
