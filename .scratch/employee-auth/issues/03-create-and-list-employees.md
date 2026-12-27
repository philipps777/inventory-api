# 03: Create and list employees

Status: done

**Blocked by:** 01 (Seed the first admin and log in)

**Spec:** [Employee authentication](../spec.md)

**What to build:** An admin adds storekeepers and other admins, who can log in right away, and sees everyone in one list. Storekeepers cannot do either.

- [x] Endpoints can be explicitly marked admin-only. Unmarked endpoints stay open to any authenticated employee.
- [x] `POST /employees` creates an employee with either role and returns `201` with the employee, without the password hash.
- [x] The new employee can log in with the given password.
- [x] Username, name, role and password follow the validation rules in the spec; violations return `400 validation_error`.
- [x] A username that is already taken, in any letter case, returns `409 username_taken`.
- [x] `GET /employees` returns all employees ordered by `id`, including deactivated ones, without password hashes.
- [x] A storekeeper gets `403 forbidden` from both endpoints, and an unauthenticated request gets `401 unauthenticated`.
- [x] A storekeeper can still use `GET /auth/me`.
- [x] Tests go through the HTTP interface.
- [x] The README covers the new endpoints and the two roles.
