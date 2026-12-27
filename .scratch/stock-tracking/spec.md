# Stock tracking

Status: ready-for-agent

## Problem Statement

The shop's employees can log in, but the API knows nothing about the goods they
work with. They cannot see how much of a product is left, how that number came
about, or who recorded a change. Nothing stops them from recording that more
left the shop than was there, and nothing tells them what to reorder.

## Solution

Employees keep a list of products, each with a name, an SKU and a unit. Stock
changes only through movements: a receipt adds to it, an issue takes from it.
An issue that exceeds the stock is refused. The product list shows the current
stock of every product and marks those that need reordering. Each product has a
history showing what changed, when, by whom and what stock was left.

Admins and storekeepers can do all of this equally.

## User Stories

### Products

1. As an employee, I want to create a product with a name, an SKU and a unit, so that I can start tracking its stock.
2. As a storekeeper, I want to create products myself, so that a delivery of something new does not wait for an admin.
3. As an employee, I want SKUs to be unique regardless of letter case, so that `ab-1` and `AB-1` cannot become two products.
4. As an employee, I want to be told when an SKU is taken, so that I can pick another or find the existing product.
5. As an employee, I want to choose the unit from a fixed list, so that the same unit is not spelled in several ways.
6. As an employee, I want to change a product's name and SKU, so that I can fix typos and follow relabelling.
7. As an employee, I want to change the unit while the product has no movements, so that I can fix a mistake made at creation.
8. As an employee, I want the unit to be locked once movements exist, so that past quantities keep their meaning.

### Receipts and issues

9. As an employee, I want to record a receipt, so that arriving goods are added to the stock.
10. As an employee, I want to record an issue, so that goods leaving for any reason are taken from the stock.
11. As an employee, I want an issue larger than the stock to be refused, so that the stock is never negative.
12. As an employee, I want to issue exactly what is left, so that the stock can reach zero.
13. As an employee, I want simultaneous issues to be checked one after another, so that two of us cannot issue the same goods.
14. As an employee, I want to record fractions such as 1.5 kg, so that weighed and measured goods are tracked accurately.
15. As an employee, I want fractions of a piece to be refused, so that typos are caught.
16. As an employee, I want too precise quantities to be refused rather than rounded, so that what is recorded is what I entered.
17. As an employee, I want stock to add up exactly, so that many small fractions do not cause errors.
18. As an employee, I want to add a note to a movement, so that others understand why it happened.
19. As an employee, I want to see the resulting stock right after recording a movement, so that I can compare it with the shelf.
20. As an employee, I want to correct a mistake by recording the opposite movement, so that both the mistake and the correction stay visible.
21. As an admin, I want movements to be impossible to edit or delete, so that the history can be trusted.
22. As an admin, I want the author of a movement to be taken from the session, so that nobody can record one in another's name.
23. As an admin, I want the server to set the time of a movement, so that it cannot be backdated.

### Stock and history

24. As an employee, I want to see the current stock of all products in one list, so that I know what the shop has.
25. As an employee, I want products with zero stock to be listed too, so that I notice what has run out.
26. As an employee, I want to see a product's movements, newest first, so that I can understand its current stock.
27. As an employee, I want every movement to show who recorded it, so that I know whom to ask.
28. As an employee, I want movements by deactivated employees to keep their author, so that the history stays complete.
29. As an employee, I want every movement to show the stock after it, so that I can find where a discrepancy began.
30. As an employee, I want to page through a long history, so that it stays quick to open.

### Reordering

31. As an employee, I want to set a minimum stock for a product, so that the shop knows when to reorder it.
32. As an employee, I want to leave out or remove the minimum stock, so that products we do not restock are not marked.
33. As an employee, I want products at or below their minimum stock to be marked, so that I can reorder in time.
34. As an employee, I want to list only the products that need reordering, so that I can prepare an order.

### Archiving

35. As an employee, I want to archive a product we no longer work with, so that the product list stays short.
36. As an employee, I want archiving to be refused while there is stock, so that goods do not disappear from view.
37. As an employee, I want to list archived products, so that I can find one to restore.
38. As an employee, I want to see an archived product's history, so that archiving loses nothing.
39. As an employee, I want movements and edits of an archived product to be refused, so that it is not changed by mistake.
40. As an employee, I want to restore an archived product, so that we can work with it again.
41. As an employee, I want an archived product's SKU to stay taken, so that restoring it never causes a conflict.
42. As an employee, I want archived products never to be marked for reordering, so that I do not order what we stopped selling.

### Access

43. As an admin, I want all of this to require a session, so that outsiders can neither see nor change the stock.

## Implementation Decisions

ADR 0003 (stock as immutable movements) governs this feature.

### Modules

- A new products module holds product and movement validation, response mapping
  and routes, in the style of the employees module. Its router is mounted after
  the global session check and has no admin-only routes.
- Converting quantities between API numbers and stored thousandths happens in
  one place.
- The README documents the new endpoints, response shapes and error codes, and
  no longer describes `not_found` as covering only routes and employees.

### Schema

- **Products:** id, SKU (unique, always uppercase), name, unit, optional minimum
  stock in thousandths, archived flag, creation time.
- **Movements:** autoincrementing id, product, employee, type (`receipt` or
  `issue`), positive quantity in thousandths, optional note, creation time.
  Product and employee are foreign keys. There is an index on product and id.
- Stock is not stored: it is the sum of receipts minus the sum of issues.
- Each ticket that changes the schema adds its own generated migration.

### Validation

- **SKU:** 1-32 characters from Latin letters, digits, `.`, `_`, `-` and `/`;
  converted to uppercase.
- **Name:** trimmed, 1-100 characters, the same as an employee's name.
- **Unit:** `pcs`, `kg`, `g`, `l`, `ml` or `m`.
- **Quantity:** a JSON number above 0 and at most 1,000,000. Whole for `pcs`, at
  most 3 decimal places for other units. Excess precision is an error.
- **Minimum stock:** optional; the same rules as a quantity. `null` or a missing
  value at creation means none; `null` in an update removes it.
- **Note:** optional, trimmed, at most 500 characters. An empty note is stored as
  none.

### API

- `POST /products` takes `sku`, `name`, `unit` and optional `minStock`. Returns
  `201` with the product.
- `GET /products` returns `200` with an array of products ordered by id, without
  archived ones. `archived=true` returns only archived products.
  `needsReorder=true` or `false` filters by that mark. Both parameters accept
  only `true` and `false`.
- `PATCH /products/:id` takes any of `sku`, `name`, `unit` and `minStock`, at
  least one. Returns `200` with the product.
- `POST /products/:id/archive` and `POST /products/:id/restore` return `204`, also
  when the product is already in that state.
- `POST /products/:id/movements` takes `type`, `quantity` and optional `note`.
  Returns `201` with the movement.
- `GET /products/:id/movements` returns `200` with an array of movements, newest
  first. `limit` is 1-200, 50 by default. `before` is a movement id: only older
  movements are returned. The next page starts before the last id received.

A product has `id`, `sku`, `name`, `unit`, `stock`, `minStock` (or `null`),
`needsReorder`, `archived` and `createdAt`.

A movement has `id`, `productId`, `type`, `quantity`, `note` (or `null`),
`stockAfter`, `employee` (`id` and current `name`) and `createdAt`.

- `needsReorder` is true when the product is not archived, has a minimum stock,
  and its stock is less than or equal to it.
- `stockAfter` counts all of the product's movements up to and including this
  one, regardless of paging.
- A time or an employee sent in a movement's body has no effect.

### Errors

New codes, in the shared error format:

- `409 sku_taken`: the SKU belongs to any product, archived or not.
- `409 insufficient_stock`: the issue exceeds the stock.
- `409 unit_locked`: the unit would change although movements exist. Sending the
  current unit is not a change.
- `409 stock_not_empty`: the product to archive still has stock.
- `409 product_archived`: a movement or an edit targets an archived product.

An unknown or malformed product id gives `404 not_found`, as for employees.
Invalid bodies and query parameters give `400 validation_error`, including
quantities that do not suit the product's unit. An update is validated against
the resulting product, so changing the unit to `pcs` with a fractional minimum
stock is a `400`.

### Atomicity

Each of these checks and the write that depends on it run in one synchronous
Drizzle transaction with `behavior: "immediate"`:

- **Recording a movement:** the product exists and is not archived, the quantity
  suits its unit, and for an issue the stock is sufficient; then the insert and
  the computation of `stockAfter`.
- **Updating a product:** it exists and is not archived, the unit is unchanged
  or there are no movements, and the minimum stock suits the resulting unit;
  then the update.
- **Archiving:** the stock is zero; then the update.

An immediate transaction takes SQLite's write lock before the first read, so no
other connection can write between the check and the write. The callback contains
no `await`: `better-sqlite3` is synchronous, so requests within the process
cannot interleave either. Everything asynchronous, such as reading the body,
happens before the transaction. A failed check throws an `ApiError`, which rolls
the transaction back, so nothing is recorded.

SKU uniqueness is enforced by the unique constraint in the write itself, for
both creation and update, and reported as `sku_taken`.

## Testing Decisions

- Good tests check behaviour that an API client can observe: statuses, bodies and
  the state later requests return. They do not inspect tables or call internal
  functions, so the implementation can change freely.
- **There is one seam, the existing one:** the app's HTTP interface, driven by
  supertest with a fresh in-memory SQLite database per test.
- Prior art: the employee tests, for structure, unknown ids, roles and error
  assertions, and the shared auth helpers for logging in as either role. Product
  and movement request helpers follow the same style.
- The products module is tested entirely through this seam. The cases that matter
  most:
  - Several simultaneous issues that together exceed the stock: only as many
    succeed as the stock allows, the rest get `insufficient_stock`, and the final
    stock and history agree.
  - A refused issue leaves the stock and the history unchanged.
  - Fractions that are inexact in floating point, such as 0.1 + 0.2, add up
    exactly, and issuing the exact remainder leaves 0.
  - `stockAfter` is right on every page of the history, not only the first.
  - The boundaries of quantity, precision and minimum stock.
  - Locked units, archived products and SKU conflicts that differ only in case.
  - Both roles can use every endpoint; without a session they get `401`.
- The write lock between separate connections is not tested. The app runs as one
  process (ADR 0001), and the HTTP seam cannot observe it. `behavior:
"immediate"` must therefore be checked in review.

## Out of Scope

- Prices, suppliers, customers and structured reasons for movements.
- Documents that group several movements, such as delivery notes.
- Several warehouses or locations, and transfers between them.
- Backdated movements, and editing or deleting movements.
- Deleting products.
- Converting between units, and custom units.
- Notifications about products that need reordering.
- Searching or paging the product list, and fetching a single product.
- History across all products, or filtered by employee, type or date.
- Idempotency keys. A movement sent twice is recorded twice and corrected with the
  opposite movement.

## Further Notes

- Terms follow `GLOSSARY.md`. In particular, an issue covers goods leaving for any
  reason, not only write-offs.
- The API field is `minStock`; the domain term is minimum stock.
