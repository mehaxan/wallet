# Wallet

A private money manager for one household: fast manual entry for cash-heavy spending, shared in real time between two members, turned into budgets, trends and reports. It's an installable web app (PWA) for Android phones and desktop browsers, with amounts in Bangladeshi taka (৳).

> Status: planning is done and the build is starting. No code yet.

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

Nx monorepo: Angular PWA (`apps/web`), NestJS API (`apps/api`), shared types and money/date helpers (`libs/shared`), Postgres, deployed to Railway (staging on `main`, production on release tags). The design system lives in [`design/system`](design/system/README.md).

## Versioning

[Semantic Versioning](https://semver.org), produced by [release-please](https://github.com/googleapis/release-please) from [Conventional Commits](https://www.conventionalcommits.org). Pull request titles must follow it (`feat(web): …`, `fix(api): …`), since squash merges use the title as the commit message. The running version and build SHA show in **More › About**, on the sign-in footer and at `/api/health`.
