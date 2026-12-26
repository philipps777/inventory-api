# 04: Deactivate and reactivate employees

Status: ready-for-agent

**Blocked by:** 03 (Create and list employees)

**Spec:** [Employee authentication](../spec.md)

**What to build:** An admin deactivates an employee who has left, which ends their access on every device at once, and can reactivate them later.

- [ ] `POST /employees/:id/deactivate` returns `204`, and all of the employee's sessions stop working immediately. The status change and session deletion happen in one transaction.
- [ ] A deactivated employee who tries to log in gets the same `401 invalid_credentials` as for a wrong password.
- [ ] A deactivated employee stays in the list with `active` set to false, and their username stays taken.
- [ ] `POST /employees/:id/reactivate` returns `204`. The employee can log in with their previous password, but old sessions stay ended.
- [ ] Repeating either action returns `204`.
- [ ] An admin who tries to deactivate themselves gets `409 cannot_deactivate_self` and stays logged in.
- [ ] Deactivating an employee while their login is being verified does not leave them with a session.
- [ ] An unknown employee returns `404 not_found`, and a storekeeper gets `403 forbidden`.
- [ ] Tests go through the HTTP interface.
- [ ] The README covers the new endpoints.
