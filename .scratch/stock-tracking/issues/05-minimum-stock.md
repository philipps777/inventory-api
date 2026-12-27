# 05: Set minimum stock and mark products to reorder

Status: done

**What to build:** An employee can set a minimum stock for a product. Products at or below it are marked in the list, and the list can be narrowed to them. See the Validation and API sections of the [spec](../spec.md).

**Blocked by:** 04 (Edit a product)

- [x] `POST /products` and `PATCH /products/:id` take an optional `minStock`; `null` means none, and in an update it removes the current one
- [x] `minStock` follows the same rules as a movement's quantity, including the precision of the product's unit, and is stored in thousandths
- [x] An update is validated against the resulting product: changing the unit to `pcs` while the minimum stock is fractional returns `400 validation_error`, unless the same update fixes the minimum stock
- [x] This check runs inside the update's existing immediate transaction
- [x] Products have `minStock` (or `null`) and `needsReorder` wherever they are returned
- [x] `needsReorder` is true when the stock is below or equal to the minimum stock, and always false without one
- [x] `needsReorder` follows the stock as receipts and issues are recorded
- [x] `GET /products?needsReorder=true` or `false` returns only the matching products; any other value returns `400 validation_error`
- [x] A generated migration adds the column; existing products have no minimum stock
- [x] Tests go through the HTTP interface
- [x] The README documents the fields and the filter
