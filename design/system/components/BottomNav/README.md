# BottomNav

Main navigation on phones: Home, Activity, Budgets, Goals, More. The active item gets a teal pill behind its icon plus brighter text, so it doesn't rely on colour alone.

- Five items. Everything else lives under More: Products, Templates, Reconcile cash, Settings now; Reports, Projects, Tax and Documents as "Later" rows until their phase ships.
- Five tabs from phase 1: Home, Activity, Budgets, Goals, More (SRS D21). This is the default `items`. Until goals are built in phase 3, the Goals tab opens an `EmptyState`.
- Hide it on full-screen flows (add entry, sign-in). Swap it for `SideRail` at 840px and wider.
- Consumer provides: `value`/`onChange` (the current route) or `defaultValue`; `items` only if the defaults change.
