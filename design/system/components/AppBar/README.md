# AppBar

The top bar of every screen: title, optional back button, optional subtitle (the period or account being viewed) and up to two icon actions on the right (search, filter, month switcher).

- Top-level tabs (Home, Activity…) have no back button; detail screens always do.
- Keep actions to two; anything more goes in a "More" menu.
- Consumer provides: `title`, `subtitle`, `onBack`, and `actions` (use `Wallet.IconButton`).
