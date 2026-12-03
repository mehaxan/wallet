# Select

A dropdown for choosing an item (rickshaw, Miniket rice, electricity) with a search box. If the typed name does not exist, the last row offers **Create "…"**, which adds it on the spot and selects it. Items belong to a category, so every category has its own list.

- Show the most used options first, with a short meta line ("last ৳ 80 · Home → Office").
- Consumer provides: `label`, `options` (`value`, `label`, `meta`, `icon`), `value`/`onChange`, `onCreate`.
