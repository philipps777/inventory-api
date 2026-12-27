# 06: Reset an employee's password

Status: done

**Blocked by:** 03 (Create and list employees), 05 (Limit failed login attempts)

**Spec:** [Employee authentication](../spec.md)

**What to build:** An admin sets a new password for an employee who forgot theirs. The employee is logged out everywhere and can log in with the new password right away, even if their username was blocked.

- [x] `PUT /employees/:id/password` returns `204`. The new password works and the old one does not.
- [x] All of the employee's sessions end in the same transaction as the password change.
- [x] The reset clears the failed login counter for that username, lifting any block.
- [x] An admin can reset their own password, which also ends their own sessions.
- [x] A deactivated employee's password can be reset, and they stay deactivated.
- [x] A login with the old password that is still being verified during the reset does not create a session.
- [x] A password that breaks the rules returns `400 validation_error`, an unknown employee returns `404 not_found`, and a storekeeper gets `403 forbidden`.
- [x] Tests go through the HTTP interface.
- [x] The README covers the new endpoint.
