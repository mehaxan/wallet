# MenuRow

A tappable row in the More menu and in Settings: optional icon disc, title, subtitle, and a chevron (or a custom `trailing` element such as an amount or a chip). Wrap rows in `MenuGroup`, which adds the section label and the rounded container.

- `disabled` rows show a "Later" chip: features planned for a later phase stay visible but do nothing.
- A row that changes a value shows the current value as its subtitle ("Saturday"), not on the right.
- Consumer provides: `title`, `subtitle`, `icon`, `href`/`onClick`, `trailing`, `disabled`.
