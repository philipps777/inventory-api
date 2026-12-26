# 06: Reset an employee's password

Status: ready-for-agent

**Blocked by:** 03 (Create and list employees), 05 (Limit failed login attempts)

**Spec:** [Employee authentication](../spec.md)

**What to build:** An admin sets a new password for an employee who forgot theirs. The employee is logged out everywhere and can log in with the new password right away, even if their username was blocked.

- [ ] `PUT /employees/:id/password` returns `204`. The new password works and the old one does not.
- [ ] All of the employee's sessions end in the same transaction as the password change.
- [ ] The reset clears the failed login counter for that username, lifting any block.
- [ ] An admin can reset their own password, which also ends their own sessions.
- [ ] A deactivated employee's password can be reset, and they stay deactivated.
- [ ] A login with the old password that is still being verified during the reset does not create a session.
- [ ] A password that breaks the rules returns `400 validation_error`, an unknown employee returns `404 not_found`, and a storekeeper gets `403 forbidden`.
- [ ] Tests go through the HTTP interface.
- [ ] The README covers the new endpoint.
