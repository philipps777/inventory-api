# 01: Create and list products

Status: ready-for-agent

**What to build:** An employee of either role can create a product with a name, an SKU and a unit, and see it in the list of products. The SKU is unique regardless of letter case. See the Validation, API and Errors sections of the [spec](../spec.md).

**Blocked by:** None (can start immediately)

- [ ] `POST /products` takes `sku`, `name` and `unit` and returns `201` with `id`, `sku`, `name`, `unit` and `createdAt`; later tickets add the remaining fields
- [ ] The SKU is 1-32 characters from Latin letters, digits, `.`, `_`, `-` and `/`, and is stored and returned in uppercase
- [ ] The name is trimmed and 1-100 characters long; the unit is one of `pcs`, `kg`, `g`, `l`, `ml` and `m`
- [ ] Invalid bodies return `400 validation_error`
- [ ] An SKU that is already taken, also in a different letter case, returns `409 sku_taken`; the unique constraint itself detects this
- [ ] `GET /products` returns `200` with an array of all products ordered by id
- [ ] Admins and storekeepers can use both endpoints; without a session they return `401`
- [ ] A generated migration adds the products table
- [ ] Tests go through the HTTP interface
- [ ] The README documents the endpoints, the product and the new error code
