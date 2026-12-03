# ProductRow

One product in the Products list: name, a meta line (how often and when it was last bought, usual quantity) and, on the right, the last price per unit with its change since the previous purchase.

- The change uses `Trend`: up is `warning` (prices rising is bad for you), down is `income`, unchanged says "Same". Always with an arrow and an amount, never colour alone.
- Price is per base unit (kg, L, piece) so different pack sizes compare (see "Product tracking" in the brand book).
- Group rows by category in a `.wl-list`-style container (`MenuGroup` works).
- Consumer provides: `name`, `meta`, `price`, `unit`, `change`, and `href` or `onClick` to open the product.
