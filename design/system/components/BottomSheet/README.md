# BottomSheet

Panel that slides up from the bottom for focused tasks without leaving the screen. Its main use is **Add entry**: type switch → amount → category → account → date → Save. Also used for filters, entry actions and pickers.

- On `surface-300` with a drag handle; inputs inside use `surface-200`.
- Primary action goes in `footer` as a block button, so it stays reachable above the keyboard.
- Tapping the scrim or swiping down closes it; ask to confirm only if something has been typed.
- Consumer provides: `title`, `children`, `footer`, `onClose`, `open`.
