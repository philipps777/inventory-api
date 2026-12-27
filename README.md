# inventory-api

Inventory management API for a small shop. Built with TypeScript, Express,
Drizzle ORM and file-based SQLite. See
[docs/adr/0001-tech-stack.md](docs/adr/0001-tech-stack.md) for the reasons
behind this stack.

## Requirements

- Node.js 24+

## Getting started

```sh
npm install
cp .env.example .env   # then fill in the ADMIN_* variables
npm run seed:admin     # create the first admin
npm run dev
curl http://localhost:3000/health   # {"status":"ok"}
```

## Configuration

| Variable         | Default               | Description                                                                                           |
| ---------------- | --------------------- | ----------------------------------------------------------------------------------------------------- |
| `PORT`           | `3000`                | HTTP port                                                                                             |
| `DATABASE_PATH`  | `./data/inventory.db` | Path to the SQLite file                                                                               |
| `COOKIE_SECURE`  | `true`                | `true` or `false`: whether the session cookie is sent over HTTPS only                                 |
| `ADMIN_USERNAME` | none                  | Username of the first admin: 3-32 characters from `a-z`, `0-9`, `.`, `_`, `-`; letter case is ignored |
| `ADMIN_PASSWORD` | none                  | Password of the first admin: 12-128 characters                                                        |
| `ADMIN_NAME`     | none                  | Display name of the first admin: 1-100 characters                                                     |

The app reads variables from the environment and, if present, from `.env`.
Only the seed scripts use the `ADMIN_*` variables.

Production must be served over HTTPS with `COOKIE_SECURE` left at `true`. Over
plain HTTP, browsers do not keep a secure cookie and logging in appears to have
no effect, so set `COOKIE_SECURE=false` for local development.

## Scripts

| Command                   | Description                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `npm run dev`             | Start the server in watch mode                                                                |
| `npm run build`           | Compile to `dist/`                                                                            |
| `npm start`               | Run the compiled server                                                                       |
| `npm run seed:admin`      | Create the first admin, from source                                                           |
| `npm run seed:admin:prod` | The same from the production build (`npm run build` first); needs no development dependencies |
| `npm test`                | Run the test suite                                                                            |
| `npm run typecheck`       | Type-check without emitting                                                                   |
| `npm run lint`            | Lint with ESLint                                                                              |
| `npm run format`          | Format with Prettier                                                                          |
| `npm run db:generate`     | Generate a SQL migration from `src/db/schema.ts`                                              |
| `npm run db:migrate`      | Apply migrations to `DATABASE_PATH`                                                           |

The server also applies pending migrations on startup.

### Creating the first admin

There is no public registration. The seed scripts apply pending migrations and
create an admin from the `ADMIN_*` variables. If any admin exists, even a
deactivated one, they change nothing and exit with code 0, so they are safe to
run on every deployment. Missing or invalid input, or a username that belongs to
a storekeeper, makes them exit with a non-zero code. Remove `ADMIN_PASSWORD`
from the environment once the admin exists.

## Endpoints

- `GET /health`: `200 {"status":"ok"}` when the server and database are up,
  `503 {"status":"error"}` when the database is unreachable. Public.
- `POST /auth/login`: takes `{"username", "password"}`, returns `200` with the
  employee and sets the `session` cookie. Replaces the session the request
  presents, if any; a failed login leaves it alone. Failed logins are
  [limited](#login-attempt-limit). Public.
- `POST /auth/logout`: ends the current session, clears the cookie and returns
  `204`. The employee's other sessions keep working.
- `GET /auth/me`: `200` with the logged-in employee.
- `POST /employees`: takes `{"username", "name", "role", "password"}` and returns
  `201` with the created employee, who can log in right away. The rules are the
  same as for the `ADMIN_*` variables; `role` is `admin` or `storekeeper`.
  Admin only.
- `GET /employees`: `200` with an array of all employees, including deactivated
  ones, ordered by `id`. Admin only.
- `POST /employees/:id/deactivate`: ends all of the employee's sessions at once,
  stops them from logging in and returns `204`, also when they are already
  deactivated. Their record is kept and their username stays taken. Admins
  cannot deactivate themselves. Admin only.
- `POST /employees/:id/reactivate`: lets the employee log in again with their
  current password and returns `204`, also when they are already active. Old
  sessions stay ended. Admin only.
- `PUT /employees/:id/password`: takes `{"password"}` (12-128 characters), sets
  it as the employee's new password and returns `204`. Ends all of the
  employee's sessions at once and lifts a
  [login block](#login-attempt-limit). Admins can reset their own password,
  which logs them out too. A deactivated employee stays deactivated. Admin only.
- `POST /products`: takes `{"sku", "name", "unit"}` and an optional `"minStock"`
  and returns `201` with the created [product](#products).
- `GET /products`: `200` with an array of products, ordered by `id`, without
  archived ones. `archived=true` returns only archived products, and
  `archived=false` is the same as the default. `needsReorder=true` returns only
  the products that need reordering, and `needsReorder=false` only those that do
  not. The two filters can be combined. Any other value is refused.
- `PATCH /products/:id`: takes any of `"sku"`, `"name"`, `"unit"` and
  `"minStock"`, at least one, and returns `200` with the updated
  [product](#products). Fields left out do not change. The unit can change only
  until the product's first movement, and not to `pcs` while the minimum stock is
  fractional, unless the same update fixes it. An archived product cannot be
  edited.
- `POST /products/:id/archive`: [archives](#archived-products) the product and
  returns `204`, also when it is already archived. A product with stock is
  refused.
- `POST /products/:id/restore`: restores an archived product and returns `204`,
  also when it is not archived.
- `POST /products/:id/movements`: takes `{"type", "quantity"}` and an optional
  `"note"`, records a receipt or an issue of the product and returns `201` with
  the [movement](#movements). An issue that exceeds the stock is refused,
  and so is any movement of an archived product.
- `GET /products/:id/movements`: `200` with an array of the product's
  [movements](#movements), newest first, one
  [page](#paging-through-movements) at a time. Works for archived products too.

Every other route, including unknown ones, requires the `session` cookie. A
session ends 7 days after login, regardless of activity, and an employee can be
logged in on several devices at once.

### Login attempt limit

After 5 failed logins for a username, every login for it returns `429` until 15
minutes have passed since the first failure, even with the right password. The
`Retry-After` header says how many seconds are left. Logins still being checked
count as failed until they succeed. A successful login or a password reset
clears the count.

Unknown usernames are limited in the same way, and letter case is ignored.
Employees who are already logged in are not affected. The counts are kept in
memory, so restarting the app clears them.

### Employees and roles

Every employee has one of two roles:

- A **storekeeper** can use every endpoint that is not marked admin only.
- An **admin** can also manage employees.

An employee looks like this:

```json
{
  "id": 1,
  "username": "olena",
  "name": "Olena K.",
  "role": "admin",
  "active": true,
  "createdAt": "2026-12-26T09:00:00.000Z"
}
```

### Products

A product is something the shop keeps in stock. It looks like this:

```json
{
  "id": 1,
  "sku": "COF-1",
  "name": "Coffee beans",
  "unit": "kg",
  "stock": 3.5,
  "minStock": 5,
  "needsReorder": true,
  "archived": false,
  "createdAt": "2026-12-27T09:00:00.000Z"
}
```

- `sku`: the unique code of the product, 1-32 characters from Latin letters,
  digits, `.`, `_`, `-` and `/`. Letter case is ignored: it is stored and
  returned in uppercase.
- `name`: 1-100 characters, without leading and trailing spaces.
- `unit`: what the product is measured in: `pcs`, `kg`, `g`, `l`, `ml` or `m`.
  It is locked once the product has [movements](#movements), so that past
  quantities keep their meaning.
- `stock`: how much of the product the shop has now. It starts at 0 and changes
  only through [movements](#movements).
- `minStock`: the minimum stock, the level at which the product needs
  reordering, or `null` if there is none. It follows the same rules as a
  movement's [`quantity`](#movements). Send `null` to remove it.
- `needsReorder`: whether the stock is at or below the minimum stock. Always
  `false` without one and for an archived product.
- `archived`: whether the product is [archived](#archived-products).

#### Archived products

Archive a product the shop no longer works with once its stock is 0. It leaves
the normal list, and it cannot be edited or have movements recorded until it is
restored. Its history, its minimum stock and its SKU are kept, so no other
product can take the SKU.

### Movements

A movement is a permanent record of a product's stock going up or down. It
looks like this:

```json
{
  "id": 2,
  "productId": 1,
  "type": "issue",
  "quantity": 1.5,
  "note": "Damaged in transit",
  "stockAfter": 3.5,
  "employee": { "id": 1, "name": "Olena K." },
  "createdAt": "2026-12-27T10:00:00.000Z"
}
```

- `type`: a `receipt` adds to the stock. An `issue` takes from it for any reason,
  such as a sale, damage or loss.
- `quantity`: a number above 0 and at most 1,000,000. It must be whole for `pcs`
  and have at most 3 decimal places for other units. Quantities that are too
  precise are refused, not rounded.
- `note`: up to 500 characters, without leading and trailing spaces, or `null` if
  there is none.
- `stockAfter`: the product's stock right after the movement.
- `employee`: who recorded the movement, with their current name, even if they
  have been deactivated since. The server takes the employee from the
  session and sets `createdAt` itself; values sent for them are ignored.

Movements cannot be edited or deleted. To correct a mistake, record the opposite
movement, for example a receipt of 2 after an issue of 2 too many, and explain it
in the note.

#### Paging through movements

`GET /products/:id/movements` takes two optional query parameters:

- `limit`: how many movements to return, 1-200. The default is 50.
- `before`: a movement id. Only movements older than it are returned.

Start without `before`. For each next page, pass the `id` of the last movement
you received, until a page is empty:

```
GET /products/1/movements?limit=100
GET /products/1/movements?limit=100&before=<last id received>
```

Movements recorded in the meantime do not shift the pages.

### Errors

Apart from the health check, errors have one format, with a stable `code`:

```json
{ "error": { "code": "unauthenticated", "message": "Log in to continue" } }
```

| Status | Code                     | When                                                           |
| ------ | ------------------------ | -------------------------------------------------------------- |
| `400`  | `validation_error`       | Invalid or malformed request body or query parameters          |
| `401`  | `unauthenticated`        | No valid session                                               |
| `401`  | `invalid_credentials`    | Unknown username, wrong password or deactivated employee       |
| `403`  | `forbidden`              | A storekeeper calls an admin-only endpoint                     |
| `404`  | `not_found`              | Unknown route, employee or product, for authenticated requests |
| `409`  | `username_taken`         | The username belongs to any employee, active or not            |
| `409`  | `cannot_deactivate_self` | An admin tries to deactivate themselves                        |
| `409`  | `sku_taken`              | The SKU belongs to another product, archived or not            |
| `409`  | `insufficient_stock`     | The issue exceeds the product's stock                          |
| `409`  | `unit_locked`            | The unit would change although the product has movements       |
| `409`  | `stock_not_empty`        | The product to archive still has stock                         |
| `409`  | `product_archived`       | A movement or an edit targets an archived product              |
| `429`  | `too_many_attempts`      | Too many failed logins; includes `Retry-After`                 |
| `500`  | `internal_error`         | Unexpected failure                                             |
