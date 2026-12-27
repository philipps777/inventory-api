# 03: View a product's movement history

Status: ready-for-agent

**What to build:** An employee can page through a product's movements, newest first, and see for each one who recorded it and what stock was left. See the API section of the [spec](../spec.md).

**Blocked by:** 02 (Record receipts and issues)

- [ ] `GET /products/:id/movements` returns `200` with an array of the product's movements, newest first, in the same shape as when recording one
- [ ] Movements of other products are not included; a product without movements returns an empty array
- [ ] `limit` is 1-200 and defaults to 50; `before` is a movement id, and only older movements are returned
- [ ] Following `before` with the last id received visits every movement exactly once
- [ ] `stockAfter` counts all earlier movements of the product and is right on every page
- [ ] The author has their current name and stays visible after being deactivated
- [ ] A refused issue does not appear in the history
- [ ] Invalid query parameters return `400 validation_error`; an unknown or malformed product id returns `404 not_found`
- [ ] Admins and storekeepers can use the endpoint; without a session it returns `401`
- [ ] Tests go through the HTTP interface
- [ ] The README documents the endpoint and how to page through it
