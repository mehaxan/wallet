# TextField

Labelled text input. Use `amount` for money entry: it adds the ৳ prefix, opens the decimal keyboard and uses large tabular digits. The label is always visible above the field, not a placeholder.

- Put help text below when the rule is not obvious; replace it with the `error` message when validation fails.
- Consumer provides: `label`, value handling, `help`/`error`.
