# Family Money Manager - SRS v0.2

3 Dec 2026 · Owner

## 1. Introduction

This document specifies a private family money manager, built from scratch for one household, to replace the general-purpose budgeting apps the household used before. v0.2 records the decisions of 3 Dec 2026, fills the gaps found before building, and regroups the build into three phases (Onboarding, Recording, Reporting) plus Later. It is the baseline Claude Code builds from; change it by pull request.

**Purpose.** Make recording cash-heavy daily spending fast enough to become a habit, and turn the records into budgets, savings progress, item price trends, tax readiness and clear reports.

**Scope.** A web app (installable PWA) for the Owner and one Member (the Owner's spouse), with real-time shared records, hosted on Railway, with encrypted backups to the owner's Google Drive. Selling it as a product is out of scope for now; the design should not block it later.

**Audience.** The owner (reviewer and decision maker) and Claude Code (implementer). Requirements are written so each can be turned into a task and a test.

**Conventions.** Requirement IDs look like FR-TXN-3 (functional) or NFR-SEC-2 (non-functional). Each functional requirement carries a phase (Onboarding, Recording, Reporting or Later, see section 8) and a priority: Must, Should or Could.

## 2. Overall description

The product is a single-household web app that you open from an Android home-screen icon or a laptop browser, with the server as the source of truth and a write queue that tolerates dropped connections.

**Why it exists.** The apps used so far did not fit: no good item-level tracking, weak templates, limited projects, tax and documents, and sharing that is not real-time. Most spending is cash, so every record is manual, and fast entry plus a feedback loop matters more than any single feature.

| Item | Specification |
| --- | --- |
| Users | Owner (full access); Member (adds, edits and deletes entries, views dashboards and reports) |
| Devices | Android phones (installed PWA), desktop browser for dashboards and reports |
| Currency and locale | Bangladeshi taka (৳), lakh/crore number grouping, Asia/Dhaka time zone |
| Hosting | Railway (app and Postgres); nightly encrypted backup to the owner's Google Drive |
| Data sources | Manual entry only; SMS parsing and bank feeds are out of scope |
| Builder | Owner, with Claude Code, iteratively, a few hours a week or more |

**Constraints.**

- Solo build, so scope stays small per phase and each phase must be usable on its own.
- Family financial data sits on third-party infrastructure, so security and backups are first-class requirements.
- Network is usually available (long-term data plan) but patchy in places, so saving must never wait on the network.

**Assumptions.**

- One household with two users now; more members possible later.
- Both users have Android phones with a current Chrome.
- Amounts are in one currency (BDT) for v1.

## 3. Decisions and open questions

D1 to D23 came from the requirements and design work; D24 to D38 came from the gap review before building (3 Dec). Rows marked Proposed are defaults Claude Code builds with unless the Owner changes them. Answered questions say which decision answers them.

| # | Decision | Status |
| --- | --- | --- |
| D1 | Build from scratch, for personal and family use first | Decided |
| D2 | Build iteratively: basic features first, then step by step | Decided |
| D3 | No SMS parsing; manual entry because spending is mostly cash | Decided |
| D4 | Real-time shared records between the Owner and the Member | Decided |
| D5 | The Member enters occasionally and mainly views; they can edit and delete any entry, and every change is kept in history (3 Dec) | Decided |
| D6 | Railway hosting, as for your other apps | Decided |
| D7 | Web app (installable PWA) instead of native Android | Decided |
| D8 | Online-first with an offline write queue, not full offline-first | Decided |
| D9 | Angular + NestJS + Postgres | Decided |
| D10 | Google Drive for encrypted backups and document files, not as the live database | Decided |
| D11 | Money stored as whole poisha (integers), never floats | Decided |
| D12 | Dark theme from Onboarding; a light theme follows in Reporting, built from the same tokens | Decided |
| D13 | Calm, trustworthy look: one teal accent; expenses in orange, red only for problems; never colour alone | Decided |
| D14 | English UI only for now (answers question 1) | Decided |
| D15 | The Products list lives under More, not as a bottom tab | Decided |
| D16 | Items are added as an optional item list inside Add entry; the entry total adds up from the items | Decided |
| D17 | Weeks start on Saturday in date pickers and weekly views | Decided |
| D18 | Undo message instead of a confirm dialog for small, reversible actions; a dialog only for delete | Decided |
| D19 | Move item and price tracking (4.7) from P4 to P2, because it is one of the main reasons for building the app | Replaced by D23 |
| D20 | Design the whole system (every phase) before building any of it | Decided |
| D21 | Five bottom tabs from Onboarding: Home, Activity, Budgets, Goals, More; until goals ship (Later) the Goals tab shows a "coming later" screen (changed 3 Dec, was four tabs) | Decided |
| D22 | Every category has its own items and its own fields (for example Transport: from, to, fare per person, people paid for), all set up in the app without code; Add entry works like a cart that saves several lines at once; optional why, occasion and note on each line | Decided |
| D23 | Build the cart, items and category fields first (set up in Onboarding, used in Recording), since they are how every entry is made; price-trend screens stay in Later (replaces D19) | Decided |
| D24 | Three build phases replace P1 to P5: Onboarding (v0.1.0), Recording (v0.2.0), Reporting (v1.0.0), plus an unscheduled Later milestone (section 8) | Decided |
| D25 | Conventional Commits; release-please was dropped (2026-12-07), so the version only changes when bumped by hand. The version and build SHA show in More › About and on the sign-in footer, the API reports its version at /api/health, and the installed app offers "New version available · Reload" (section 7) | Decided |
| D26 | Nx monorepo: apps/web (Angular PWA), apps/api (NestJS), libs/shared (types, money and date helpers) | Decided |
| D27 | One Railway environment, production, deployed on every push to main that passes CI (release tags dropped 2026-12-07). Staging was dropped (2026-12-03); changes are tested locally first | Decided |
| D28 | No email service in v1. The first Owner is created with a one-time SETUP_TOKEN; the Member joins by an invite link shared by hand; recovery uses 10 one-time backup codes, an Owner reset of the Member, and a server command for the Owner. Passkeys stay in Later (answers Q11) | Decided |
| D29 | Every record is visible to every household member; private records (FR-HHD-6) are dropped (answers Q3) | Decided |
| D30 | Soft category budgets on the calendar month, with a household month-start day for salary-based months (answers Q4 and Q5) | Decided |
| D31 | Account types: cash, bank, mobile wallet (bKash, Nagad), debit card, credit card (a liability, shown as negative in net worth) and savings/DPS; loans and dues stay in Later (answers Q6) | Decided |
| D32 | Each cart line is saved as its own transaction holding its item and field values; lines saved together share a cart ID so one Undo removes them all | Proposed |
| D33 | A category's line total comes from a fixed rule chosen per category (entered amount, quantity × unit price, fare × people), not a formula language | Proposed |
| D34 | A transfer can carry a fee (for example a bKash cash-out fee), saved as a linked expense in a Fees category | Proposed |
| D35 | Entries store the instant (timestamptz) and the local Asia/Dhaka date; months, weeks and budgets use the local date | Proposed |
| D36 | Opening balances carry an as-of date; balances are always derived from the ledger and never stored | Proposed |
| D37 | Pulled forward into the three phases: recurring templates (FR-TPL-3) and split entries (FR-TXN-7) in Recording; web-push reminders (FR-HAB-2, FR-BUD-2) and the light theme (D12) in Reporting | Decided |
| D38 | Nightly encrypted backups (NFR-BKP-1) and full export (FR-RPT-3) ship in Recording, before real entries are made daily | Proposed |

**Open questions**

- [x] Language: English only, or Bangla UI as well? Answered 3 Dec: English only for now (D14).
- [ ] Currency: BDT only for v1, or multi-currency from the start? Built as BDT only (section 2 assumption, section 10) unless changed.
- [x] Privacy inside the household: answered 3 Dec, every record is shared (D29).
- [x] Budget style: answered 3 Dec, soft category limits (D30).
- [x] Month start: answered 3 Dec, calendar month with a configurable start day (D30).
- [x] Which accounts to track: answered 3 Dec (D31).
- [x] Recurring bills: answered 3 Dec, remind to confirm, with auto-posting optional per template (FR-TPL-3, D37).
- [ ] Tax: which items must be tracked (income sources, rebate investments, certificates)? Rules must be checked against NBR or a tax consultant. Needed before the Later tax work.
- [ ] Documents: which types, how many, and stored on Drive or on the server? Needed before the Later documents work.
- [ ] Reports: are PDF and CSV enough, or do you need Excel? Built as PDF and CSV unless changed.
- [x] Login: answered 3 Dec, email + password + authenticator, no email service, passkeys later (D28).
- [x] Reminders: answered 3 Dec, web-push notifications are acceptable (D37).
- [ ] Monthly Railway budget, and how long should backups be kept? Built as 30 daily + 12 monthly unless changed.
- [ ] Production domain name.
- [ ] Where the backup encryption key is kept offline (for example a password manager plus a printed copy). Without it the backups cannot be opened.
- [x] Goals tab before goals ship: answered 3 Dec, five tabs from the start, Goals shows a placeholder (D21).
- [x] Member rights: can a Member edit and delete any entry, or only their own? Answered 3 Dec: any entry (D5, FR-HHD-7).
- [x] Dark-only (D12) versus NFR-USB-1 "readable in sunlight": answered 3 Dec, dark first, light theme in Reporting (D12, D37).

## 4. Functional requirements

There are 16 modules. Onboarding gets the household set up, Recording delivers the daily-use core with shared real-time records, and Reporting turns the records into views and exports; Later holds the rest. Priority is Must, Should or Could.

### 4.1 Accounts and balances

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-ACC-1 | Create accounts of type cash, bank, mobile wallet (bKash, Nagad), debit card, credit card or savings/DPS, each with an opening balance and its as-of date (D31, D36) | Onboarding | Must |
| FR-ACC-2 | Transfer money between accounts without counting it as income or expense; an optional fee is saved as a linked expense (D34) | Recording | Must |
| FR-ACC-3 | Cash reconciliation: enter the counted cash, and the app records the difference as an "untracked" adjustment | Recording | Must |
| FR-ACC-4 | Archive an account without deleting its history | Onboarding | Should |
| FR-ACC-5 | Track loans and dues (money lent or owed) with a running balance | Later | Could |

### 4.2 Transactions and fast entry

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-TXN-1 | Add an income, expense or transfer with amount, date (default now), account, category and optional note | Recording | Must |
| FR-TXN-2 | A typical expense is saved in 10 seconds or less using recent categories, frequent notes and last-used account | Recording | Must |
| FR-TXN-3 | Saving updates the screen instantly and syncs in the background; a pending or failed state is visible | Recording | Must |
| FR-TXN-4 | Edit and delete (soft delete with undo) any transaction; the history of changes is kept | Recording | Must |
| FR-TXN-5 | Search and filter by date, amount, category, account, note, tag, project and user | Recording | Should |
| FR-TXN-6 | Optional tags on a transaction | Recording | Could |
| FR-TXN-7 | Split one transaction across several categories | Recording | Should |
| FR-TXN-8 | Add several lines in one sheet, like a cart (any mix of categories), then save them all at once; account and date apply to the whole cart; each line becomes its own entry | Recording | Must |
| FR-TXN-9 | Optional context on any line: why (need, want, emergency, gift, planned), for whom, occasion and a note, so reports can show behaviour as well as money | Recording | Should |

### 4.3 Categories

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-CAT-1 | Two-level categories with a default set suited to a Dhaka household (groceries, rent, utilities, school fees, transport, medical, family support, savings) | Onboarding | Must |
| FR-CAT-2 | Add, rename, merge, reorder and archive categories; merging re-assigns history | Onboarding | Should |

### 4.4 Templates

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-TPL-1 | Save any transaction as a template and apply it with one tap, with the amount editable before saving | Recording | Must |
| FR-TPL-2 | A template can hold several entries together (for example salary in, rent out, savings transfer) and creates them as one action | Recording | Must |
| FR-TPL-3 | Recurring schedule on a template (weekly, monthly, custom day) that reminds you; auto-posting is optional per template | Recording | Should |

### 4.5 Budgets

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-BUD-1 | Monthly budget per category with a soft limit; the entry screen shows what is left for that category | Recording | Must |
| FR-BUD-2 | Alert at 80% and 100% of a category limit | Reporting | Should |
| FR-BUD-3 | Configurable month start day | Onboarding | Should |
| FR-BUD-4 | Copy last month's budget; optional rollover of unspent amounts | Later | Could |

### 4.6 Goals and savings

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-GOL-1 | Create a goal with a target amount and date, and record contributions from an account | Later | Must |
| FR-GOL-2 | Show progress and projected completion date at the current saving pace | Later | Should |
| FR-GOL-3 | Show savings rate (saved as a share of income) for any month and year (on Home and Trends; the Goals screen is Later) | Reporting | Must |

### 4.7 Items and price trends

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-ITM-1 | Maintain an item catalogue (name, unit such as kg, litre or piece, default category) | Later | Must |
| FR-ITM-2 | A transaction can hold line items with quantity, unit price and store | Later | Must |
| FR-ITM-3 | Quick pick of frequent items with last price pre-filled, so tracking an item takes a tap | Later | Must |
| FR-ITM-4 | Per-item price history chart, price per unit, and a comparison across stores | Later | Must |
| FR-ITM-5 | Optional receipt photo to read line items automatically, with your confirmation | Later | Could |
| FR-ITM-6 | Suggest existing items while typing; rename and merge items, moving their price history to the kept one | Later | Must |
| FR-ITM-7 | Convert quantities to a base unit (kg, litre, piece) so prices compare across sizes; packs record their size or are not compared | Later | Must |
| FR-ITM-8 | Items exist in every category, not only groceries (Transport: bus, rickshaw, CNG, train, aeroplane, launch); pick from a searchable list or create a new item on the spot | Onboarding (D23) | Must |
| FR-ITM-9 | Each category defines its own fields (types: text, number, money, place, person, count, date, choice) and its total rule (D33); editing fields affects new entries only | Onboarding (D23) | Must |

### 4.8 Projects

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-PRJ-1 | Create a project with an optional budget and dates, and assign transactions to it | Later | Must |
| FR-PRJ-2 | Project summary: spent versus budget, by category, with linked documents | Later | Must |

### 4.9 Tax

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-TAX-1 | Configurable tax year (default July to June, to be verified with NBR) | Later | Must |
| FR-TAX-2 | Record income sources and mark transactions as tax-relevant (for example rebate-eligible investments) | Later | Must |
| FR-TAX-3 | Yearly tax summary with the linked documents, exportable as PDF and CSV | Later | Must |
| FR-TAX-4 | The app only organises records and never calculates tax owed; the owner verifies figures with NBR or a consultant | Later | Must |

### 4.10 Documents

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-DOC-1 | Upload PDF or image files and link them to a transaction, project, goal or tax year | Later | Must |
| FR-DOC-2 | Name, tag and search documents; download or preview | Later | Should |
| FR-DOC-3 | Files are stored encrypted in the owner's Google Drive, with metadata in the database (location to be confirmed in Q9) | Later | Should |

### 4.11 Household and real-time sync

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-HHD-1 | Owner invites the spouse by a one-time link; roles are Owner and Member | Onboarding | Must |
| FR-HHD-2 | A record added on one device appears on the other within about 2 seconds when both are online | Recording | Must |
| FR-HHD-3 | Every record shows who added it and when; an activity log lists changes | Recording | Should |
| FR-HHD-4 | Offline write queue: entries made without a network are kept and sent later without duplicates | Recording | Must |
| FR-HHD-5 | Conflicting edits resolve by last write per field, and the losing value stays in history | Recording | Must |
| FR-HHD-6 | ~~Optional private records visible only to their creator~~ (dropped, D29) | Dropped (D29) | Could |
| FR-HHD-7 | Owner and Member can both edit and delete any entry; each change records who made it and stays in the change log | Recording | Must |

### 4.12 Dashboard

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-DSH-1 | Month overview: income, expenses, net, savings rate and account balances | Reporting | Must |
| FR-DSH-2 | Budget versus actual by category with clear over and under markers | Recording | Must |
| FR-DSH-3 | Spending trend over the last 6 and 12 months and top categories | Reporting | Should |
| FR-DSH-4 | Goals progress and net worth over time | Reporting (net worth), Later (goals) | Should |
| FR-DSH-5 | Price trend widgets for chosen items | Later | Could |

### 4.13 Reports and export

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-RPT-1 | Monthly and yearly reports by category, account, user, project and item | Reporting | Must |
| FR-RPT-2 | Custom date range; export as PDF and CSV | Reporting | Must |
| FR-RPT-3 | Full data export at any time (all tables, JSON and CSV in one zip) | Recording | Must |

### 4.14 Habit support

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-HAB-1 | Home-screen shortcut straight to the add-expense screen | Recording | Must |
| FR-HAB-2 | Daily reminder if nothing was recorded today (web push, can be turned off) | Reporting | Should |
| FR-HAB-3 | Weekly review screen: spending versus budget, untracked cash, one notable change, limits for next week | Reporting | Must |
| FR-HAB-4 | When income is recorded, prompt to move a chosen share to savings first | Later | Should |
| FR-HAB-5 | Optional streak of days with records, off by default | Later | Could |

### 4.15 Accounts and security

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-SEC-1 | Sign-in with email and password plus an authenticator app (TOTP), with 10 one-time backup codes and "trust this device for 30 days" | Onboarding | Must |
| FR-SEC-2 | Session list with remote sign-out; automatic lock after a period of inactivity | Onboarding | Should |
| FR-SEC-3 | Passkey sign-in (D28) | Later | Could |
| FR-SEC-4 | The first Owner and household are created once, with a one-time SETUP_TOKEN from the server environment; there is no open sign-up (D28) | Onboarding | Must |
| FR-SEC-5 | Recovery without email: sign in with a backup code, the Owner resets the Member's password and authenticator, and a server command resets the Owner (D28) | Onboarding | Must |
| FR-SEC-6 | Sign-in is rate-limited and locks for a while after repeated failures | Onboarding | Must |

### 4.16 Versions and updates

| ID | Requirement | Phase | Priority |
| --- | --- | --- | --- |
| FR-VER-1 | Releases follow semantic versioning (MAJOR.MINOR.PATCH), cut by release-please from Conventional Commits, with a CHANGELOG and a git tag per release (D25) | Onboarding | Must |
| FR-VER-2 | The app shows its version and short build SHA in More › About and on the sign-in footer, for example "v0.2.1 (a1b2c3d)" | Onboarding | Must |
| FR-VER-3 | GET /api/health returns the API version, build SHA and database migration state, without needing sign-in or returning any household data | Onboarding | Must |
| FR-VER-4 | When a new version is deployed, the installed app shows "New version available · Reload" instead of silently running old code; queued entries are sent before reloading | Onboarding | Must |
| FR-VER-5 | The client sends its version on every request; if the API no longer supports it, the app asks for a reload instead of failing | Onboarding | Should |

## 5. Non-functional requirements

Speed of entry and safety of data matter most: saving feels instant, and losing or leaking family financial data is the failure to design against. Targets below are starting points for you to tighten.

| ID | Area | Requirement | Measure |
| --- | --- | --- | --- |
| NFR-PRF-1 | Performance | Saving an entry updates the screen immediately (optimistic UI) | Under 200 ms to visible |
| NFR-PRF-2 | Performance | Dashboard loads on a mobile connection | Under 2 s on 4G with 5 years of data |
| NFR-PRF-3 | Performance | An entry reaches the other device when both are online | About 2 s typical |
| NFR-OFL-1 | Offline tolerance | Entries made offline are queued, sent when back online, and never duplicated (client-generated IDs, idempotent API) | 0 duplicates in tests |
| NFR-OFL-2 | Offline tolerance | The installed app opens and shows recent data without a network | Last 90 days available |
| NFR-SEC-1 | Security | All traffic over TLS; passwords hashed with a modern algorithm (argon2id); TOTP 2FA | Verified in review |
| NFR-SEC-2 | Security | Every row belongs to a household, and every query is scoped to it | Automated tenancy tests |
| NFR-SEC-3 | Security | Secrets are kept in environment variables, never in the repository (the repository is public); financial values are not written to logs | Checked in CI (secret scan) |
| NFR-BKP-1 | Backup | Nightly database dump, encrypted before upload to the owner's Google Drive | 30 daily + 12 monthly kept (to confirm) |
| NFR-BKP-2 | Backup | A restore from backup is tested | Every quarter |
| NFR-PRV-1 | Privacy | No third-party analytics, ads or trackers; no data shared with anyone | By design |
| NFR-AVL-1 | Availability | Best effort on Railway, with an uptime alert; the owner can always export | Target 99% a month |
| NFR-USB-1 | Usability | Mobile-first, one-handed entry, large touch targets, readable in sunlight and dark mode | Reviewed on a real phone |
| NFR-LOC-1 | Localisation | ৳ amounts with lakh/crore grouping, Asia/Dhaka time, English only (D14) | Format tests |
| NFR-MNT-1 | Maintainability | Money in whole poisha (integers); automated tests for balances, budgets, sync and the tenancy rule; database migrations in version control | Tests run on every push |
| NFR-CMP-1 | Compatibility | Current Chrome on Android; current Chrome, Edge and Firefox on desktop; installable as a PWA | Manual check each release |
| NFR-CST-1 | Cost | Monthly hosting stays within a budget you set (open question 13) | Reviewed quarterly |

## 6. Data model overview

The model is a household-scoped ledger of transactions, with optional line items, templates, budgets, goals, projects, tax years and documents hanging off it.

**Rules for every table:** a UUID primary key generated on the device, a household ID, created and updated timestamps, the user who changed it, and a soft-delete timestamp. Money is stored as whole poisha in integer columns. These rules are what make the offline queue and real-time sync safe, so they apply from the first migration.

| Entity | Key fields | Notes |
| --- | --- | --- |
| Household | name, currency, month start day, week start day, tax year start | One today, more possible later |
| User, Membership | email, password hash, role (Owner or Member), TOTP secret, backup code hashes | A user belongs to a household through a membership |
| Session, Invite | device, last seen, trusted until; invite token hash, role, expires at, used at | Server-side sessions (D28) |
| Account | name, type, opening balance, opening date, archived | Cash, bank, mobile wallet, debit card, credit card (liability), savings/DPS (D31) |
| Category | name, parent, archived | Two levels |
| Transaction | type, amount, occurred at, local date, account, category, item, field values, field definition version, why, for whom, occasion, note, tags, cart ID, project, tax flag | One per cart line (D32); transfers link two accounts and an optional fee expense (D34) |
| Line item | transaction, item, quantity, unit price, store | Later: only if price trends need more than the item and field values each transaction already holds |
| Item | name, category, unit, archived | Per category from Onboarding (D23); price history derived from transactions |
| Template, Template entry | name, entries with amount, account, category | One or several entries per template |
| Budget | category, month, limit | Month follows the household's start day |
| Goal, Contribution | target, date, account, amount | Progress and projection derived |
| Project | name, budget, dates | Transactions and documents link to it |
| Tax year, Income source | year, source, amount, notes | Organises records only |
| Document | name, tags, Drive file ID, linked record | File stays in Drive; metadata here |
| Change log | entity, field, old and new value, user, time | Powers history, conflicts and the activity feed |
| Field definition | category, version, name, type, required, default, order, total rule | Per category (D22, D33); transactions store their field values as JSON with the definition version that was current when saved |

## 7. Architecture and tech stack

The server is the source of truth; phones and the laptop are thin clients that save instantly and sync in the background.

&#91;embedded content: architecture · 3 clients, API, database, Drive\]

Clients talk only to the API; Drive receives encrypted dumps and document files.

| Layer | Choice | Why |
| --- | --- | --- |
| Client | Angular installable PWA with a service worker and local write queue | Your main stack; one codebase for phone and laptop |
| API | NestJS (REST plus WebSocket or SSE channel for live updates) | Your stack; simple real-time push |
| Database | Postgres on Railway | Strong for money and reporting queries |
| Files and backups | Google Drive via the Drive API, encrypted before upload | You keep a copy outside the host |
| Auth | Email and password, TOTP, optional passkeys | Covers a two-person household |
| CI and deploy | GitHub Actions to Railway: production on every push to main (D27) | Matches how your other apps ship |
| Repository | Public GitHub repo, Nx monorepo with apps/web, apps/api and libs/shared (D26) | One version, one CI, affected-only builds |
| Versioning | Conventional Commits; build SHA identifies each deploy (D25) | Every running build can say exactly what it is |

**Sync approach.** The client generates each record's UUID, saves locally, and sends it with an idempotency key. The server stores it, then pushes the change to the household's other connected devices. After a gap, a device asks for everything changed since its last sync point. This keeps the offline queue simple and avoids a full local database.

**Versioning and releases (D25).** Commit messages and pull request titles follow Conventional Commits (`feat:`, `fix:`, `feat!:` or a `BREAKING CHANGE:` footer). release-please keeps a release pull request open with the next version and the CHANGELOG. Merging it tags `vX.Y.Z`, creates a GitHub release and deploys that tag to production. Before 1.0.0, breaking changes bump the minor version. The build writes the version, short git SHA and build time into both apps. The web app shows them in More › About and on the sign-in footer, and the API returns them from `/api/health`. The Angular service worker detects a new deployment and shows "New version available · Reload". Phase milestones map to versions: Onboarding ends at v0.1.0, Recording at v0.2.0 and Reporting at v1.0.0.

## 8. Release plan

The build runs in three phases, each a GitHub milestone. Each phase must pass its gate in real use before the next one starts. Sync-ready data rules (section 6) apply from the first migration. Scope per phase follows the Phase column in section 4.

| Phase | Version | Delivers | Gate |
| --- | --- | --- | --- |
| Onboarding | v0.1.0 | Monorepo, CI, versioning, production on Railway, design system in Angular, app shell, PWA install, first-owner setup, sign-in with TOTP and backup codes, recovery, Member invite, sessions, first-run setup, accounts, categories, items and category fields | Both members sign in on their own phones with 2FA; accounts, opening balances and categories are set up in production; About shows the released version |
| Recording | v0.2.0 | Cart entry, transfers, reconcile cash, templates (single, multi-entry, recurring), split entries, budgets, Home and Activity, entry detail, history and activity log, search, offline queue, real-time sync, full export, nightly encrypted backups | Two weeks of real daily use by both members, a typical expense in 10 seconds or less, zero lost or duplicated entries, a successful restore from backup |
| Reporting | v1.0.0 | Month overview and savings rate, desktop dashboard, trends and net worth, weekly review, reports by category, account, user, item and context with PDF and CSV, web-push reminders and budget alerts, light theme, performance with 5 years of data | A full month closed with the weekly review and a monthly report; dashboard under 2 s on 4G with 5 years of seeded data |
| Later | 1.x | Goals, item price trends and products, receipt photos, projects, tax, documents, loans and dues, budget copy and rollover, save-first prompt, streaks, passkeys | Planned one at a time after v1.0.0 |

## 9. Risks and mitigations

The biggest risk is not technical: with cash spending, the habit of entering records can fade, and then no feature helps.

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Manual entry becomes a chore and you stop | High | 10-second entry target, home-screen shortcut, templates, weekly review; measured at the Recording gate |
| Scope grows faster than a solo builder can deliver | High | Three phases with gates; each phase usable alone; goals, price trends, projects, tax and documents wait in Later |
| Family financial data leaks or is lost on a third-party host | High | 2FA, TLS, household-scoped queries tested in CI, encrypted nightly backups to Drive, quarterly restore test, no logging of amounts |
| Real-time sync bugs cause duplicates or lost entries | Medium | Client-generated UUIDs, idempotent writes, change log, sync tests, Recording gate of two weeks without loss |
| Poor signal blocks entry in shops or transit | Medium | Optimistic UI and write queue (FR-HHD-4); 90 days cached for offline viewing |
| PWA limits (no home-screen widget, weaker background reminders) | Low | Home-screen shortcut and web push now; revisit a native shell only if reminders prove unreliable |
| Tax figures are wrong or rules change | Medium | The app organises records only (FR-TAX-4); verify with NBR or a consultant |
| Hosting cost or Railway change | Low | Set a budget (question 13), keep a portable Docker setup and full export (FR-RPT-3) |
| Only one developer maintains it | Medium | Tests, short docs and a clean schema so Claude Code can pick up any task |

## 10. Out of scope, future ideas and glossary

Nothing below is built in v1, but the data model should not block it.

**Out of scope for v1**

- SMS parsing, bank feeds and mobile-wallet integrations
- Multi-currency and foreign exchange
- Native Android app and iOS app
- Selling or publishing the app, billing, multi-household administration
- Investment portfolio tracking beyond simple savings accounts
- Private records inside the household (D29)
- Transactional email; invites are shared by hand (D28)

**Future ideas**

- SMS and notification import using a rules table, if cash use falls
- Native shell for widgets and stronger reminders
- Receipt photo reading for line items (FR-ITM-5)
- Public or multi-household version, after the personal version proves itself

**Glossary**

| Term | Meaning |
| --- | --- |
| PWA | Web app installed from the browser to the phone's home screen |
| Optimistic UI | The screen updates immediately and the server confirms afterwards |
| Idempotent | Sending the same request twice has the same result as sending it once |
| Poisha | One hundredth of a taka; money is stored as whole poisha |
| Soft delete | A record is marked deleted and hidden, not erased, so it can be restored |
| TOTP | Time-based one-time code from an authenticator app |
| NBR | National Board of Revenue, Bangladesh's tax authority |

## 11. UX design

All 37 screens are designed (36 phone, 1 desktop), covering every phase (D20); the design system and screens follow this SRS, and this SRS wins if they disagree.

**Where it lives.** The Wallet design system (`design/system/` in this repo) holds the colours, type, spacing and 39 React components and a dark and a light theme (`window.Wallet`), with usage rules for each. The Wallet v1 screens canvas (kept outside the repo; ask the Owner for it) holds the screens, built from those components. All figures on the screens are sample data.

**Look and feel.** Mobile-first PWA, dark theme first and a light theme in Reporting (D12), calm teal accent (D13). Money shows as ৳ with lakh/crore grouping and tabular digits; income is green with +, expenses orange with −, transfers blue; red means a problem. A rising product price is amber, a falling one green.

**Navigation.** Bottom tabs: Home, Activity, Budgets, Goals, More, from Onboarding; Goals shows a placeholder until it ships (D21). A floating + opens Add entry. More holds Products, Templates, Reconcile cash and Settings, and lists Reports, Projects, Tax and Documents as "Later" until they ship, and ends with About (version, FR-VER-2). Desktop uses the same destinations in a left rail.

| Screen | Phase | Requirements | What it shows |
| --- | --- | --- | --- |
| Home | Recording, Reporting | FR-DSH-1, FR-DSH-2, FR-TXN-3 | Balance and accounts, spent and net, saved share of income, budgets, today's entries with sync state |
| Activity | Recording | FR-TXN-5, FR-HHD-3, FR-TXN-3 | Month totals, filter, entries by day with who added them, a failed-sync example |
| Add entry | Recording | FR-TXN-1, FR-TXN-2, FR-TXN-8, FR-TXN-9, FR-ITM-8, FR-BUD-1 | Cart: lines in any category, each with an item and that category's fields (Transport: from, to, fare per person, people), budget left, optional why/occasion/note; save all at once |
| Entry detail | Recording | FR-TXN-4, FR-HHD-3, FR-TPL-1 | Amount, details, edit history line, items linked to products, save as template, delete |
| Reconcile cash | Recording | FR-ACC-3 | Expected cash, counted cash, difference recorded as Untracked |
| Budgets | Recording | FR-BUD-1, FR-DSH-2 | All budgets total, then each category, problems first |
| Templates | Recording | FR-TPL-1, FR-TPL-2, FR-TPL-3 | Single and multi-entry templates with one-tap Use; recurring reminders in-app, push in Reporting |
| More | Onboarding | none | Menu for secondary features and later phases |
| Settings | Onboarding | FR-HHD-1, FR-ACC-1, FR-CAT-2, FR-BUD-3, FR-SEC-1, FR-RPT-3, NFR-BKP-1 | Family and roles, accounts, categories, month and week start, security, backup, export |
| Sign in | Onboarding | FR-SEC-1, FR-HHD-1 | Email and password, then authenticator code; spouse joins by invite link |
| Goals | Later | FR-GOL-1 to 3 | Savings rate, active and reached goals; a tab from Onboarding, with a placeholder until it ships (D21) |
| Products | Later | FR-ITM-1, FR-ITM-6 | Products by category with last unit price and change |
| Product detail | Later | FR-ITM-4 | Latest, average, lowest price; price chart; average by store; purchase history |
| Category items and fields | Onboarding | FR-ITM-8, FR-ITM-9, FR-CAT-2 | A category's items and the fields each line asks for, with the total formula and shared details |
| Authenticator code | Onboarding | FR-SEC-1 | 6-digit code, trust this phone for 30 days, backup code |
| Join from invite link | Onboarding | FR-HHD-1, FR-HHD-7 | Role and rights, create account, link expiry |
| First-run setup | Onboarding | FR-ACC-1 | Step 2 of 3: opening balance for each account |
| Categories | Onboarding | FR-CAT-1, FR-CAT-2 | Two-level categories in groups; rename, merge, archive |
| Search and filters | Recording | FR-TXN-5 | Search text, filter chips, results by month with a total |
| Home, desktop | Reporting | NFR-CMP-1 | Side rail, stat cards, budgets, monthly chart, today's entries |
| Home, light theme | Reporting | D12, NFR-USB-1 | The same Home in the light theme |
| Activity log | Recording | FR-HHD-3, FR-TXN-4, FR-HHD-7 | Changes by person with old and new values; restore a deleted entry |
| Security and devices | Onboarding | FR-SEC-2 | Signed-in devices, sign out, password, authenticator, auto-lock |
| Template editor | Recording | FR-TPL-2, FR-TPL-3 | Several entries in one template, schedule, reminder, optional auto-save |
| Goal detail | Later | FR-GOL-1, FR-GOL-2 | Progress, projected finish, monthly additions, add money |
| Weekly review | Reporting | FR-HAB-3 | Week versus usual, budgets to watch, untracked cash, one change, next week's limit |
| Reminders | Reporting | FR-HAB-2, FR-HAB-4, FR-HAB-5, FR-BUD-2 | On/off for daily nudge, weekly review, streak, budget alerts, bills, save first |
| Loans and dues | Later | FR-ACC-5 | Owed to you and by you; repayments are transfers |
| Split an entry | Recording | FR-TXN-7 | One payment across several categories, amount left to assign |
| Budget editor | Recording (limits), Later (copy, rollover) | FR-BUD-1, FR-BUD-4 | Next month copied from last, averages as hints, rollover |
| Trends | Reporting | FR-DSH-3, FR-DSH-4, FR-GOL-3 | Monthly spending against budget, top categories, net worth |
| Edit and merge products | Later | FR-ITM-1, FR-ITM-6, FR-ITM-7 | Name, base unit, category, likely duplicates to merge |
| Reports and export | Reporting | FR-RPT-1, FR-RPT-2 | Month, year or custom totals by category and person; PDF and CSV |
| Projects | Later | FR-PRJ-1 | Active projects with budgets, and finished ones |
| Project detail | Later | FR-PRJ-2 | Budget used, spending by category, entries, documents |
| Tax year | Later | FR-TAX-1 to 4 | Income, tax-relevant items, documents, export; never calculates tax |
| Documents | Later | FR-DOC-1 to 3 | Search, filter by type, files with what they link to |
| First-owner setup | Onboarding | FR-SEC-4 | Not designed yet: enter the setup token, household name, Owner email and password, then authenticator |
| About | Onboarding | FR-VER-2 | Not designed yet: version, build SHA, build date, link to the changelog |
| New version banner | Onboarding | FR-VER-4 | Not designed yet: Banner "New version available · Reload" |

**Left for later, by choice.** Screens that reuse a designed one: editing an entry (the Add entry sheet, filled in), setup steps 1 and 3, single goal, budget and project forms, and desktop versions of screens other than Home (same components in the side-rail layout). Also still to settle: first-run setup steps 1 and 3, the three screens marked "Not designed yet" above, empty, loading and offline states per screen, and the Reporting and Later screens, which are drawn in less detail and get a full pass before their phase is built.
