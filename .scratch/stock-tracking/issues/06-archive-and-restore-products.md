# 06: Archive and restore products

Status: ready-for-agent

**What to build:** An employee can archive a product the shop no longer works with once its stock is zero, and restore it later. An archived product leaves the normal list and cannot be changed, but its history stays available. See the API, Errors and Atomicity sections of the [spec](../spec.md).

**Blocked by:** 03 (View a product's movement history), 05 (Set minimum stock and mark products to reorder)

- [ ] `POST /products/:id/archive` and `POST /products/:id/restore` return `204`, also when the product is already in that state
- [ ] Archiving a product with stock returns `409 stock_not_empty` and changes nothing
- [ ] Archiving checks the stock and updates the product in one synchronous Drizzle transaction with `behavior: "immediate"` and no `await` inside
- [ ] Products have an `archived` field wherever they are returned
- [ ] `GET /products` leaves out archived products and `?archived=true` returns only them; `?archived=false` is the same as the default, and any other value returns `400 validation_error`
- [ ] The `archived` and `needsReorder` filters can be combined
- [ ] Recording a movement of an archived product or editing it returns `409 product_archived` and changes nothing; both work again after it is restored
- [ ] That check runs inside the existing immediate transactions
- [ ] The history of an archived product can still be read
- [ ] `needsReorder` is always false for an archived product; its minimum stock is kept
- [ ] The SKU of an archived product stays taken
- [ ] An unknown or malformed product id returns `404 not_found`
- [ ] Admins and storekeepers can use both endpoints; without a session they return `401`
- [ ] A generated migration adds the column; existing products are not archived
- [ ] Tests go through the HTTP interface
- [ ] The README documents the endpoints, the filter and the new error codes
