# Amount

Every money value in the app goes through Amount, so formatting is identical everywhere: ৳ symbol, lakh/crore grouping, true minus sign, tabular figures.

- `kind="income"` adds `+` and the income colour; `kind="expense"` adds `−` and the expense colour; `transfer` is blue with no sign.
- Pass a positive `value`; the sign comes from `kind`.
- `size`: `md` in rows, `lg` in cards, `hero` once per screen. Use `colored={false}` for totals that should stay in ink.
- Consumer provides: the number and its kind.
