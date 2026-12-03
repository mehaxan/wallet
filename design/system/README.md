# Wallet — design system

Wallet is a personal and family money manager: income, expenses, budgets, goals, projects, item prices and savings, shared in real time between family members. It is a mobile-first web app (PWA) that also works as a centred column on desktop. Requirements live in the SRS (`docs/srs.md` in this repo); requirement IDs such as FR-TXN-2 below point there. The interface is **calm and trustworthy, dark theme first** (a light theme follows in the Reporting phase, SRS D12): deep green-black surfaces, one teal accent, and numbers that are easy to read at a glance.

## Principles

1. **Numbers first.** Amounts are the content. They get the largest type, tabular figures and right alignment. Everything else (icons, labels, chrome) steps back.
2. **Calm, not alarming.** Spending money is normal, so expenses are orange, not red. Red (`danger`) is kept for real problems: over budget, errors, deleting things.
3. **Never colour alone.** Income has a `+` and an up-arrow, expenses a `−` and a down-arrow, budget states have a word ("On track", "Near limit", "Over"). The palette is chosen so these states also differ in lightness.
4. **Fast entry.** Adding an entry is the most frequent action: one tap on the floating `+`, amount field focused, the last-used category pre-selected. Templates turn repeated entries into one tap.
5. **Shared, but clear whose.** Every family entry shows who added it (initial disc), so shared data never feels anonymous.

## Voice

- Plain, short, friendly. "Groceries", not "Grocery Expenditure".
- Sentence case everywhere except `label` overlines.
- Encourage good habits without lecturing: "৳ 1,200 left for 9 days", not "Warning: you are overspending!"
- Don't: exclamation marks, emoji, guilt ("You failed your budget").

## Money formatting

- Currency is Bangladeshi Taka, symbol **৳** followed by a thin space: `৳ 48,250`.
- Group digits the South Asian way (lakh/crore): `৳ 1,25,000`, not `৳ 125,000`. In JS: `new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })`.
- Show decimals only when they are not `.00`, except on the hero amount.
- Signs: income `+ ৳ 500`, expense `− ৳ 320` (true minus U+2212, not a hyphen). Transfers have no sign.
- Always `font-variant-numeric: tabular-nums` so columns line up. The `Amount` component does all of this.
- Manrope has no ৳ glyph, so the font stack falls back to Noto Sans Bengali for that one character (loaded as a tiny subset in `bundle.css`).

## Colour

Surfaces step up in lightness instead of using shadows: `surface-000` (page) → `surface-100` (cards) → `surface-200` (inputs, quiet buttons) → `surface-300` (sheets). Text is `ink`, `ink-muted` for secondary lines, and `ink-faint` only for placeholders and disabled text.

| Meaning | Token | Soft background | Paired cue |
| --- | --- | --- | --- |
| Primary action, on track | `brand` | `brand-soft` | — |
| Income | `income` | `income-soft` | `+`, ↑ |
| Expense | `expense` | `expense-soft` | `−`, ↓ |
| Transfer | `transfer` | `transfer-soft` | ⇄ |
| Near limit, due soon | `warning` | `warning-soft` | the word "Near limit" |
| Over budget, error, delete, sync failed | `danger` | `danger-soft` | the word "Over" / "Not synced" |
| Product price went up | `warning` | — | ↑ and the amount |
| Product price went down | `income` | — | ↓ and the amount |

Text on a `brand` fill is `on-brand`, never white. Every coloured text token is at least 4.5:1 on its soft background and on surfaces 000–200.

## Themes

Two themes from the same tokens: **Dark** (default, from Onboarding) and **Light** (Reporting phase, SRS D12), set with `data-theme="dark"` or `data-theme="light"` on the root. Every token has both values; text contrast is checked to 4.5:1 in both. Light uses white cards on a pale green-grey page, a deeper teal (`#0a6f62`) and darker money colours so they stay readable in sunlight. The theme follows the phone's setting, with a manual override in Settings.

## Type

One family, **Manrope** (Google Fonts), loaded by `components/bundle.css`. Numbers use the `amount-*` styles; text uses `title-lg`, `title`, `body`, `body-strong`, `caption` and `label`. Keep one `amount-hero` per screen.

## Layout

- Mobile: 16px (`space-4`) side margins, 12px (`space-3`) between cards, 24px (`space-6`) between sections.
- Desktop: the same single column, capped at `content-max` (720px) and centred. Dashboards may use a two-column card grid inside it.
- Tappable things are at least `tap-min` (44px) tall.
- Bottom navigation on mobile (Home, Activity, Budgets, Goals, More) with the floating `+` above it. On desktop the same items move to a left rail.

## Iconography

Use **Lucide** icons (outline, 1.75 stroke, 20px in rows, 24px in navigation), pinned to `lucide@0.460.0`. Icons inherit `currentColor`. Category icons sit in a 40px `radius-full` disc on the matching soft colour. There is no logo yet: the wordmark is the word "Wallet" set in `title-lg`.

## Focus and motion

- Keyboard focus: a 2px `surface-000` gap, then a 2px `brand` ring (`.wl-focus` in bundle.css).
- Motion is short and functional: 150ms ease-out for presses and sheets, progress bars animate their width once on load. Respect `prefers-reduced-motion`.

## Components

`components/bundle.js` exposes `window.Wallet` (React 18).

- **Money and data:** `Amount`, `Chip`, `BudgetBar`, `TransactionRow` (with sync `status`), `StatCard`, `ListSection`, `ProgressRing`, `GoalCard`
- **Charts:** `PriceChart`, `BarChart`, `CategoryBars`
- **Product tracking:** `ProductRow`, `ItemLine`, `Trend`
- **Actions and forms:** `Button`, `IconButton`, `Fab`, `TextField`, `Segmented`, `Switch`, `OtpInput`, `Select`, `ChoiceChips`, `Stepper`
- **Pickers:** `CategoryPicker`, `AccountPicker`, `DatePicker`
- **Navigation:** `AppBar`, `BottomNav` (phones), `SideRail` (840px and wider), `MenuRow` + `MenuGroup`
- **Overlays and feedback:** `BottomSheet`, `Dialog`, `Toast`, `EmptyState`, `Banner`, `Steps`
- **Files and people:** `FileTile`, `HistoryItem`, `Avatar`

`Icon` ships simple stand-in outline icons so previews work offline; in the app use Lucide, as described under Iconography. Each component's README says when to use it and what the consumer provides.

## Navigation map

- **Bottom tabs:** Home, Activity, Budgets, Goals, More, from Onboarding (SRS D21). Until goals are built (Later milestone), the Goals tab shows an `EmptyState` saying they are coming.
- **More:** Products, Templates, Reconcile cash, Settings; Reports, Projects, Tax and Documents appear as "Later" rows until their phase.
- **Floating +:** opens Add entry from Home, Activity and Budgets.
- **Desktop (840px+):** the same destinations in `SideRail`.

## Add-entry flow

The most important pattern in the app. Add entry works like a shopping cart: you add several lines, then save them all at once.

1. `Fab` opens a `BottomSheet` titled "Add entries", with `Segmented` for Expense / Income / Transfer.
2. Pick a **category**, then an **item** from a `Select` (searchable; "Create …" adds a missing item on the spot).
3. The **fields change with the category**: Groceries asks quantity, unit and price per unit; Transport asks from, to, fare per person and people paid for (`Stepper`); Bills asks the billing month. The line total works itself out.
4. Optional **context** in a collapsed "More details": why (`ChoiceChips`: need, want, emergency, gift, planned), who it was for, the occasion, a note.
5. **Add to list** puts the line in the cart (`ItemLine` rows with category icon and remove). Repeat for the next item, in any category.
6. Account and date apply to the whole cart. **Save N entries** saves each line as its own entry; a `Toast` says "3 entries saved · Undo".

The requirement is 10 seconds or less for a typical expense (FR-TXN-2): category + amount is still enough, and the last item and route are pre-filled, so a repeat rickshaw ride is two taps. While a category is picked, the sheet shows what is left in its budget (FR-BUD-1).

## Items and category fields

Every category has its own items and its own fields, set up in Settings › Categories and editable without code (SRS D22). Items are not just for groceries: Transport has Bus, Rickshaw, CNG, Train, Aeroplane, Launch; Bills has Electricity, Gas, Internet.

| Category | Fields after the item | Total |
| --- | --- | --- |
| Groceries | quantity, unit, price per unit, shop | quantity × price |
| Transport | from, to, fare per person, people paid for | fare × people |
| Eating out | place, people | amount |
| Bills | billing month, meter or account number | amount |
| Medical | for whom, doctor or shop | amount |

Field types: text, number, money, place, person (family member), count, date, choice. Every line also takes the shared context fields (why, for whom, occasion, note), so reports can show behaviour, not only money: how often you take rickshaws, which trips cost most, how much was "want" versus "need".

- **One name per item.** Typing suggests existing items first; duplicates can be merged later, and merging moves their history.
- **Prices compare per base unit** (kg, L, piece, person, trip), so 500 g and 5 kg purchases compare.
- **Never required.** An entry with only a category and amount is always valid.
