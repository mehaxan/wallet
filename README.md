# Wallet

A private money manager for one household: fast manual entry for cash-heavy spending, shared in real time between two members, turned into budgets, trends and reports. It's an installable web app (PWA) for Android phones and desktop browsers, with amounts in Bangladeshi taka (৳).

> Status: v1 is built (onboarding, recording, reporting) and heading to its first release.

## Plan

The build runs in three phases, each a [milestone](https://github.com/mehaxan/wallet/milestones) with its own exit gate:

| Phase | Version | In short |
| --- | --- | --- |
| Onboarding | v0.1.0 | Monorepo, CI, versioning, Railway, design system, sign-in with 2FA, invite, first-run setup, accounts, categories, items and fields |
| Recording | v0.2.0 | Cart entry, templates, budgets, reconcile cash, offline queue, real-time sync, history, export, encrypted backups |
| Reporting | v1.0.0 | Month overview, trends, weekly review, reports with PDF/CSV, reminders, light theme |
| Later | 1.x | Goals, price trends, projects, tax, documents, loans, passkeys |

See [docs/plan.md](docs/plan.md) for the issue map and [docs/srs.md](docs/srs.md) for the requirements.

## Stack

Nx monorepo: Angular PWA (`apps/web`), NestJS API (`apps/api`), shared types and money/date helpers (`libs/shared`), Postgres, deployed to Railway (one production environment, deployed from release tags). The design system lives in [`design/system`](design/system/README.md).

## Versioning

[Semantic Versioning](https://semver.org), produced by [release-please](https://github.com/googleapis/release-please) from [Conventional Commits](https://www.conventionalcommits.org). Pull request titles must follow it (`feat(web): …`, `fix(api): …`), since squash merges use the title as the commit message. The running version and build SHA show in **More › About**, on the sign-in footer and at `/api/health`.

## Run it locally

```sh
docker compose up -d db
cp .env.example .env        # set SETUP_TOKEN to any string for local use
pnpm install
pnpm nx serve web           # http://localhost:4200, choose "Set up" and enter the SETUP_TOKEN
```

Tests: `pnpm nx run-many -t lint typecheck test build`. Contributor notes: [AGENTS.md](AGENTS.md). Operations:
[deploy](docs/runbooks/deploy.md), [backup](docs/runbooks/backup.md), [restore](docs/runbooks/restore.md),
[account recovery](docs/runbooks/recovery.md).
