# Banner

A message that stays on the screen until its cause is gone: offline with entries waiting, budget over, backup failed, a weekly review ready. Toasts are for passing confirmations; banners are for states.

- One banner per screen, at the top of the content.
- Tone: `info` (teal), `success`, `warning`, `danger`. Title says the state; body says what to do.
- Consumer provides: `tone`, `title`, children, optional `actionLabel`/`onAction`.
