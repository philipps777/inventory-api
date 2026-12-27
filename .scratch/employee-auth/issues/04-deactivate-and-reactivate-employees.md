# 04: Deactivate and reactivate employees

Status: done

**Blocked by:** 03 (Create and list employees)

**Spec:** [Employee authentication](../spec.md)

**What to build:** An admin deactivates an employee who has left, which ends their access on every device at once, and can reactivate them later.

- [x] `POST /employees/:id/deactivate` returns `204`, and all of the employee's sessions stop working immediately. The status change and session deletion happen in one transaction.
- [x] A deactivated employee who tries to log in gets the same `401 invalid_credentials` as for a wrong password.
- [x] A deactivated employee stays in the list with `active` set to false, and their username stays taken.
- [x] `POST /employees/:id/reactivate` returns `204`. The employee can log in with their previous password, but old sessions stay ended.
- [x] Repeating either action returns `204`.
- [x] An admin who tries to deactivate themselves gets `409 cannot_deactivate_self` and stays logged in.
- [x] Deactivating an employee while their login is being verified does not leave them with a session.
- [x] An unknown employee returns `404 not_found`, and a storekeeper gets `403 forbidden`.
- [x] Tests go through the HTTP interface.
- [x] The README covers the new endpoints.
