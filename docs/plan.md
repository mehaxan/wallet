# Build plan

Three phases, each a GitHub milestone with an exit gate, plus an unscheduled Later milestone (SRS D24, section 8). Each phase ends with a release: Onboarding v0.1.0, Recording v0.2.0, Reporting v1.0.0 (D25). Work an issue only after the issues it depends on are closed; close a phase's gate issue last.

## Versioning

- Pull request titles follow Conventional Commits; squash merge uses the title as the commit message.
- release-please keeps a release pull request open. Merging it tags `vX.Y.Z`, updates `CHANGELOG.md`, creates a GitHub release and deploys the tag to production.
- `feat:` bumps the minor version, `fix:` the patch. Before 1.0.0 a breaking change bumps the minor version too. Reporting ends with `release-as: 1.0.0`.
- The running version and build SHA show in More › About, on the sign-in footer and at `/api/health`. Installed apps show "New version available · Reload" after a deploy.

## Onboarding (v0.1.0)

Get the household set up. Monorepo, CI, semantic versioning, staging and production on Railway, the design system in Angular, app shell and PWA, first-owner setup, sign-in with TOTP and backup codes, recovery, Member invite, sessions, first-run setup, accounts, categories, items and category fields.

Gate: both members sign in on their own phones with 2FA; accounts, opening balances and categories are set up in production; More › About shows the released version.

| # | Issue | Labels | Depends on |
| --- | --- | --- | --- |
| #1 | Scaffold the Nx monorepo (Angular web, NestJS api, shared lib) | chore, infra, must | – |
| #2 | CI on GitHub Actions: lint, test, build, secret scan, commit-title check | chore, infra, must | #1 |
| #3 | Semantic versioning with release-please (CHANGELOG, tags, GitHub releases) | chore, infra, must | #2 |
| #4 | Show the app version in More › About and the sign-in footer; API version at /api/health | feature, web, api, must | #3, #11 |
| #5 | Deploy to Railway: staging on main, production on release tags | chore, infra, must | #2, #6 |
| #6 | Database foundation: migrations and the sync-ready base columns | chore, data, api, must | #1 |
| #7 | Household scoping on every query, with automated tenancy tests | chore, api, data, must | #6, #13 |
| #8 | Change log: record every field change with who and when | chore, api, data, must | #6 |
| #9 | Shared money and date helpers (poisha, ৳ lakh/crore formatting, Asia/Dhaka periods) | chore, data, must | #1 |
| #10 | Port the design system to Angular: tokens, fonts, icons, core components | feature, design-system, web, must | #1, #9 |
| #11 | App shell: five tabs, floating +, More menu, side rail on desktop | feature, web, must | #10 |
| #12 | Installable PWA with service worker and "New version available · Reload" | feature, web, must | #11 |
| #13 | Auth API: argon2id passwords, server-side sessions, TOTP, backup codes, rate limiting | feature, api, auth, must | #6 |
| #14 | First-owner setup with a one-time SETUP_TOKEN (no open sign-up) | feature, api, web, auth, must | #13, #10 |
| #15 | Sign-in and authenticator code screens | feature, web, auth, must | #13, #10, #11 |
| #16 | Invite the Member by a one-time link; join screen | feature, api, web, auth, must | #13, #15 |
| #17 | Account recovery without email: Owner resets Member, server command for Owner | feature, api, web, auth, must | #16 |
| #18 | Security and devices: session list, remote sign-out, auto-lock | feature, web, api, auth, should | #15 |
| #19 | Design the missing Onboarding screens and states | design, design-system, should | – |
| #20 | First-run setup wizard: household, accounts with opening balances, categories | feature, web, api, must | #21, #22, #19 |
| #21 | Accounts: types, opening balance with date, archive, derived balances | feature, api, web, data, must | #6, #8, #7, #11 |
| #22 | Categories: two-level default set, add, rename, reorder, merge, archive | feature, api, web, data, must | #6, #8, #7, #11 |
| #23 | Items and fields per category, with total rules and versioned definitions | feature, api, data, must | #22, #9 |
| #24 | Category items and fields screen | feature, web, must | #23 |
| #25 | Settings hub: family, accounts, categories, month and week start, security, about | feature, web, must | #21, #22, #16 |
| #26 | Gate: Onboarding (v0.1.0) | gate, must | – |

## Recording (v0.2.0)

Make daily recording fast, shared and safe. Cart entry, transfers, reconcile cash, templates (single, multi-entry, recurring), split entries, budgets, Home and Activity, entry detail, history and activity log, search, offline queue, real-time sync, full export and nightly encrypted backups.

Gate: two weeks of real daily use by both members, a typical expense in 10 seconds or less, zero lost or duplicated entries, one successful restore from backup.

| # | Issue | Labels | Depends on |
| --- | --- | --- | --- |
| #27 | Transactions API: income, expense, transfer with fee, items, fields and context | feature, api, data, must | – |
| #28 | Add entry sheet: the cart (category, item, category fields, context, save all) | feature, web, must | #27 |
| #29 | Fast entry: recents, last-used account, pre-filled last item and route (10-second target) | feature, web, api, must | #28 |
| #30 | Optimistic saves and the offline write queue (no duplicates) | feature, web, sync, must | #28 |
| #31 | Real-time sync between devices, catch-up after gaps, last-write-per-field conflicts | feature, api, web, sync, must | #30 |
| #32 | Offline viewing: cache the last 90 days | feature, web, sync, must | #31 |
| #33 | Home (daily): balances, accounts, today's entries with sync state | feature, web, must | #28 |
| #34 | Activity tab: entries by day, month totals, who added them | feature, web, must | #33 |
| #35 | Entry detail: edit, soft delete with undo, history, save as template | feature, web, api, must | #34 |
| #36 | Activity log: every change by person, restore deleted entries | feature, web, api, should | #35 |
| #37 | Search and filters | feature, web, api, should | #34 |
| #38 | Budgets: monthly soft limit per category, Budgets tab, budget left while entering | feature, web, api, must | #27, #33 |
| #39 | Reconcile cash: counted cash vs expected, difference as Untracked | feature, web, api, must | #27 |
| #40 | Templates: single and multi-entry, one-tap use with editable amounts | feature, web, api, must | #28, #35 |
| #41 | Recurring templates: schedule, due reminders, optional auto-post | feature, web, api, should | #40 |
| #42 | Split an entry across categories | feature, web, api, should | #35 |
| #43 | Full data export (all tables, JSON and CSV in one zip) | feature, api, web, must | #27 |
| #44 | Nightly encrypted database backup to Google Drive | chore, infra, must | #43 |
| #45 | Restore runbook and the first restore test | chore, infra, must | #44 |
| #46 | Design the missing Recording states (empty, loading, offline, failed sync) | design, design-system, should | – |
| #47 | Gate: Recording (v0.2.0) | gate, must | – |

## Reporting (v1.0.0)

Turn records into understanding. Month overview and savings rate, desktop dashboard, trends and net worth, weekly review, reports with PDF and CSV, web-push reminders and budget alerts, light theme, performance with 5 years of data.

Gate: a full month closed with the weekly review and a monthly report; dashboard under 2 s on 4G with 5 years of seeded data. Release as v1.0.0.

| # | Issue | Labels | Depends on |
| --- | --- | --- | --- |
| #48 | Home month overview: income, expenses, net, savings rate, budget vs actual | feature, web, api, must | – |
| #49 | Home on desktop: side rail, stat cards, monthly chart | feature, web, should | #48 |
| #50 | Trends: 6 and 12 months of spending vs budget, top categories, net worth | feature, web, api, should | #48 |
| #51 | Reports: month, year and custom range by category, account, person, item and context | feature, web, api, must | #48 |
| #52 | Export reports as PDF and CSV | feature, api, web, must | #51 |
| #53 | Weekly review screen | feature, web, api, must | #48 |
| #54 | Web-push reminders: daily nudge, budget alerts, due bills; Reminders settings | feature, web, api, should | – |
| #55 | Light theme from the same tokens, following the phone setting | feature, design-system, web, should | – |
| #56 | Performance with 5 years of data: seed generator, indexes, dashboard under 2 s on 4G | chore, api, data, must | – |
| #57 | v1.0 hardening: security review, browser checks, cost review, cut 1.0.0 | chore, infra, must | #56 |
| #58 | Gate: Reporting (v1.0.0) | gate, must | – |

## Later

Not scheduled. Goals, item price trends and products, receipt photos, projects, tax, documents, loans and dues, budget copy and rollover, save-first prompt, streaks, passkeys. Each is planned on its own after v1.0.0.

| # | Issue | Labels | Depends on |
| --- | --- | --- | --- |
| #59 | Goals and savings: targets, contributions, projected finish, Goals tab | feature, web, api, must | – |
| #60 | Item catalogue and price trends: Products, product detail, merge, base units | feature, web, api, must | – |
| #61 | Receipt photo to suggest line items | feature, web, api, could | – |
| #62 | Projects: budget, dates, linked entries and summary | feature, web, api, must | – |
| #63 | Tax year: income sources, tax-relevant entries, yearly summary export | feature, web, api, must | – |
| #64 | Documents: upload, link, search; encrypted in Google Drive | feature, web, api, must | – |
| #65 | Loans and dues with running balances | feature, web, api, could | – |
| #66 | Budget editor: copy last month, averages as hints, rollover | feature, web, api, could | – |
| #67 | Save-first prompt on income, and an optional streak | feature, web, should | – |
| #68 | Passkey sign-in | feature, auth, could | – |

## Gaps resolved before building

Found in the SRS v0.1 review on 3 Dec 2026 and recorded in `docs/srs.md` v0.2:

- The five phases were regrouped into three plus Later (D24); invite and offline-queue requirements that sat in a later phase than their screens were moved forward.
- Versioning was missing: FR-VER-1 to 5, D25.
- The design system is React 18 and the app is Angular: components are rebuilt in Angular, tokens reused.
- No way to create the first Owner safely and no recovery without email: FR-SEC-4 to 6, D28.
- The cart, items and fields did not match the data model: one transaction per cart line (D32), fixed total rules (D33).
- Transfer fees, credit-card liabilities, opening-balance dates and local dates: D31, D34 to D36.
- Backups needed before real daily data: D38. The Drive access method, key storage and retention are in the backup issue.
- Missing designs (setup steps 1 and 3, first-owner setup, About, update banner, empty, loading and offline states) have their own design issues.

Still open (SRS section 3): currency (built as BDT only), tax items, documents, report formats (built as PDF + CSV), Railway budget and backup retention (built as 30 daily + 12 monthly), production domain, where the backup key is kept.
