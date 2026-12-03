# ListSection

Groups transaction rows under a header such as a day ("TODAY", "2 DEC") with that day's total on the right. It is how Activity and Home lists are built.

- The total shows the day's net spending in muted ink; the rows carry the colour.
- Also used for grouping by category or by family member in reports.
- Consumer provides: `title`, `total`, `totalKind`, and `TransactionRow` children.
