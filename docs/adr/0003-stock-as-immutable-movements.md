# 0003. Stock as immutable movements

- Status: accepted
- Date: 2026-12-27

## Context

Stock must never be negative, and employees must be able to see how it came
about and who recorded each change. Some products are measured in fractions of
a unit, such as 1.5 kg. The shop is small, and the app is the only writer to a
local SQLite file.

## Decision

- **Movements are never edited or deleted.** A mistake is corrected by
  recording the opposite movement, with an optional note. There is no separate
  correction type.
- **Stock is the sum of a product's movements** and is not stored. We rejected
  a stock column on the product because it could drift from the history.
- **An issue checks the stock and is inserted in one transaction**, so
  competing requests cannot make the stock negative.
- **Quantities are stored as integers in thousandths of the unit.** Summing
  floating-point numbers would accumulate errors. The API accepts and returns
  ordinary numbers such as `1.5`, and rejects excess precision instead of
  rounding it.
- **The server sets the time of a movement.** Backdating would require checking
  that stock was never negative at any later point.

## Consequences

- The history always explains the current stock, including past mistakes.
- Reading stock costs an aggregation over an index on the product. If that
  becomes slow, a stored stock can be added and rebuilt from the movements.
- A product's unit cannot change once it has movements, because that would
  change the meaning of its history.
- Quantities cannot be finer than a thousandth of a unit.
