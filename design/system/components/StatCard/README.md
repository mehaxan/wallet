# StatCard

A headline number on the dashboard: balance, spent this month, saved this month, goal progress. The label is an uppercase overline; the delta line compares with last period and always has an arrow and words, not just colour.

- Use `hero` for the single most important number on the screen (usually total balance).
- In a two-column grid on desktop, one column on narrow phones.
- Consumer provides: `label`, `value`, optional `delta` (`direction`, `text`, `note`) and children (e.g. a sparkline).
