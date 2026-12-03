# AccountPicker

A horizontally scrolling row of accounts (Cash, bKash, Bank…) with their current balances. It answers two questions at once: where the money came from, and is there enough there.

- Default to the account used last; cash first for most families.
- Consumer provides: `accounts` (`id`, `name`, `icon`, `balance`), `value`/`onChange`.
