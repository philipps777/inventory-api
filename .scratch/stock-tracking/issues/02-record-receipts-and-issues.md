# 02: Record receipts and issues

Status: ready-for-agent

**What to build:** An employee can record a receipt or an issue of a product, and the product list shows the resulting stock. An issue that exceeds the stock is refused, also when several are sent at once. Follow ADR 0003 and the Atomicity section of the [spec](../spec.md).

**Blocked by:** 01 (Create and list products)

- [ ] `POST /products/:id/movements` takes `type` (`receipt` or `issue`), `quantity` and an optional `note`, and returns `201` with `id`, `productId`, `type`, `quantity`, `note`, `stockAfter`, `employee` (`id`, `name`) and `createdAt`
- [ ] The employee comes from the session and the time from the server; values for them in the body have no effect
- [ ] The quantity is above 0 and at most 1,000,000, whole for `pcs` and with at most 3 decimal places for other units; anything else returns `400 validation_error` and is not rounded
- [ ] Quantities are stored as integers in thousandths and returned as ordinary numbers; fractions such as 0.1 + 0.2 add up exactly
- [ ] The note is trimmed and at most 500 characters long; a missing or empty note is returned as `null`
- [ ] Products have a `stock` field, both when created (0) and in the list, computed from the movements and not stored
- [ ] An issue of exactly the remaining stock leaves 0; a larger one returns `409 insufficient_stock` and changes nothing
- [ ] The product lookup, the checks that depend on it, the insert and the computation of `stockAfter` run in one synchronous Drizzle transaction with `behavior: "immediate"` and no `await` inside
- [ ] A test sends several simultaneous issues that together exceed the stock: only as many succeed as the stock allows, the rest return `insufficient_stock`, and the final stock is right
- [ ] An unknown or malformed product id returns `404 not_found`
- [ ] Admins and storekeepers can record movements; without a session the endpoint returns `401`
- [ ] No endpoint edits or deletes movements
- [ ] A generated migration adds the movements table with its foreign keys and an index on product and id
- [ ] The README documents the endpoint, the movement, how to correct a mistake and the new error code
