# BudgetBar

Shows how much of a budget is spent this period. The component picks its own state: under 80% is **On track** (teal), 80–100% is **Near limit** (amber), above 100% is **Over** (red). The footer says what is left in plain words ("৳ 1,200 left for 9 days"), which nudges better habits more than a percentage does.

- Use one per budget in a card; stack several with `space-6` between them.
- Consumer provides: `name`, `spent`, `limit`, and optionally `daysLeft`.
