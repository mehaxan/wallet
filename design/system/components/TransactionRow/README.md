# TransactionRow

One income, expense or transfer in a list. Left: category icon disc on the matching soft colour. Middle: title (merchant or item) and a meta line (`date · account · category`). Right: the signed Amount and the initial of the family member who added it.

- Group rows in a `.wl-list` container (rounded card with hairlines between rows), with a date header (`label` style) above each day.
- Titles truncate with an ellipsis; amounts never truncate.
- Sync state (FR-TXN-3): `status="pending"` adds "Saving…" to the meta line while the entry waits for the server; `status="failed"` adds "Not synced, tap to retry" in `danger`. Synced rows show nothing extra.
- Consumer provides: `title`, `meta`, `amount`, `kind`, a Lucide `icon` (optional), `by` (optional), `status` (optional), `onClick` to open the entry.
