# 04: Edit a product

Status: ready-for-agent

**What to build:** An employee can change a product's name and SKU at any time, and its unit until the first movement is recorded. After that the unit is locked, so that past quantities keep their meaning. See the API and Atomicity sections of the [spec](../spec.md).

**Blocked by:** 02 (Record receipts and issues)

- [ ] `PATCH /products/:id` takes any of `sku`, `name` and `unit` and returns `200` with the whole updated product, including its stock; fields left out do not change
- [ ] The fields follow the same rules as at creation; an invalid body, or one without any of these fields, returns `400 validation_error`
- [ ] An SKU that belongs to another product, also in a different letter case, returns `409 sku_taken`; sending the product's own SKU is allowed
- [ ] Changing the unit of a product with movements returns `409 unit_locked` and changes none of the fields; sending the current unit is allowed
- [ ] The checks and the update run in one synchronous Drizzle transaction with `behavior: "immediate"` and no `await` inside
- [ ] An unknown or malformed product id returns `404 not_found`
- [ ] Admins and storekeepers can use the endpoint; without a session it returns `401`
- [ ] Tests go through the HTTP interface
- [ ] The README documents the endpoint and the new error code
