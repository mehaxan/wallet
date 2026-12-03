# Dialog

A small centred box asking a yes/no question before something that's hard to undo: deleting an entry, leaving a family, discarding a half-written entry.

- Title is the question ("Delete this entry?"); body says the consequence in one sentence.
- Confirm label repeats the verb ("Delete", not "OK"). Use `destructive` for red.
- Prefer undo (a `Toast`) over a dialog for small, reversible actions.
- Consumer provides: `title`, body text, `confirmLabel`, `onConfirm`, `onCancel`.
