# PriceChart

Price per unit of one product over its purchases, as a line with a dot per purchase. The dashed line is the average; the latest dot is larger and coloured by its change (amber up, green down).

- Points are purchases, not months; repeated month labels show once.
- The chart is an SVG with an `aria-label` listing every value, so screen readers get the data.
- Use the latest/average/lowest stats above it rather than labelling every point.
- Consumer provides: `points` (`label`, `value` per unit), `name`, `unit`.
