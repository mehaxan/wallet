# ItemLine

One line in the add-entry list (the "cart"): item name, a detail line and the line total, with an optional category icon and remove button. By default the detail is quantity × price per unit; pass `detail` and `total` for other categories ("Home → Office · 2 × ৳ 40").

- Used in the add-entry sheet's item list and on Entry detail. The entry's amount is the sum of its lines.
- Items are optional: a quick entry with only a total stays valid.
- Consumer provides: `name`, `qty`/`unit`/`price` or `detail`/`total`, optional `icon`, `store` and `onRemove`.
