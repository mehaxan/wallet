# Wallet: notes for contributors and coding agents

A household money manager: Angular PWA + NestJS API + Postgres, in an Nx monorepo (pnpm).
Requirements: [docs/srs.md](docs/srs.md). Plan and issue map: [docs/plan.md](docs/plan.md). Runbooks: [docs/runbooks](docs/runbooks).

## This repository is public

- Never commit real names, real amounts, emails, screenshots of real data, or secrets. People are "Owner" and "Member".
  Seed, sample and test data must be fictional.
- `.env` is gitignored; `.env.example` holds placeholders only. CI runs gitleaks.
- The original private documents (`Family Money Manager - SRS v0.1.md`, `Wallet — v1 screens.html`, `Wallet.zip`) stay local and gitignored.

## Layout

| Path | What |
| --- | --- |
| `apps/api` | NestJS 12 API. `src/db/schema.ts` (Drizzle) + `src/db/migrations`, feature folders (`auth`, `ledger`, `sync`, `reports`, `push`, `backup`), `src/cli.ts` server commands, `src/test` integration tests |
| `apps/web` | Angular 22 PWA, standalone + signals + zoneless. `core/` (api, session, IndexedDB store with sync and outbox), `ui/` (design-system components), `pages/` (one file per screen) |
| `libs/shared` | `@wallet/shared`: wire types, money (integer poisha), Dhaka dates, field schemas, report and schedule maths. Used by both apps |
| `design/system` | The design system reference (tokens, CSS, React reference components). `apps/web/src/styles/wallet.css` is ported from it |

## Rules that matter

- Money is integer **poisha** everywhere (`parseTaka`, `formatTaka`). Never floats.
- Dates are **Asia/Dhaka local dates** (`YYYY-MM-DD`, `todayLocal()`); weeks start on Saturday by default.
- Every synced table has `rev` (global sequence, bumped by trigger), `updated_at`, `deleted_at` (soft delete).
  Writes go through `DbService.write()` (per-household advisory lock, then SSE poke after commit) and record
  field-level changes with `AuditService`.
- Every query is scoped by `household_id`. `src/test/tenancy.spec.ts` lists every route and fails when a new
  route is not covered: add your route there with a cross-household check.
- Creates take client-generated UUIDs and are idempotent (offline replays). Non-GET requests need the
  `x-wallet-client` header (CSRF).
- Logs never contain bodies, amounts, passwords, codes or tokens.

## Commands

```sh
docker compose up -d db                    # Postgres 17 on :5439 (wallet, wallet_test)
cp .env.example .env                       # then fill SETUP_TOKEN
pnpm install
pnpm nx serve web                          # web on :4200, API on :3000 (proxied)
pnpm nx run-many -t lint typecheck test build
pnpm nx test api                           # integration tests (needs the db; uses wallet_test)
pnpm exec drizzle-kit generate --config apps/api/drizzle.config.ts   # after a schema change
# Browser smoke test (empty database, see playwright.config.ts):
E2E_SETUP_TOKEN=e2e-token pnpm exec playwright test
```

## Commits and versions

Conventional Commits (`feat(web): …`, `fix(api): …`); PR titles are checked because squash merges use them.
Every push to `main` that passes CI deploys production; there are no release tags. The `package.json`
version (bumped by hand) and the commit SHA are stamped into both apps by `tools/stamp-version.mjs` and
shown in More › About, the sign-in footer and `/api/health`.
Upgrade Angular/Nx with `nx migrate` / `ng update`, never by editing version strings.
