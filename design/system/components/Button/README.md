# Button

Buttons start actions. **Primary** (teal fill) appears at most once per view, for the thing the screen is for ("Save entry", "Create budget"). **Quiet** is the default. **Ghost** is for low-emphasis inline actions ("See all"). **Danger** is only for destructive actions, usually inside a confirm sheet.

- Label: verb first, sentence case, 1–3 words.
- Minimum height 44px; use `block` for full-width buttons at the bottom of sheets on mobile.
- Consumer provides: the label, `onClick`, and `disabled` while saving.
