# Toast

A short message near the bottom of the screen after an action: "Entry saved", "Entry deleted · Undo". It disappears after 4 seconds (8 if it has an action).

- One at a time; a new one replaces the old.
- Use Undo instead of a confirm Dialog for anything reversible.
- `tone="danger"` only for failures ("Couldn't sync — will retry").
- Consumer provides: `message`, optional `actionLabel`/`onAction`, `tone`.
