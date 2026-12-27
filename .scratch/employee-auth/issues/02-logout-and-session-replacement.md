# 02: Log out and replace old sessions

Status: done

**Blocked by:** 01 (Seed the first admin and log in)

**Spec:** [Employee authentication](../spec.md)

**What to build:** An employee can log out on one device without affecting the others. Logging in again in the same browser replaces the old session, so unused sessions do not pile up.

- [x] `POST /auth/logout` returns `204`, deletes the current session from the database and clears the cookie.
- [x] After logout, the old token gets `401 unauthenticated`, while the employee's other sessions keep working.
- [x] Logging out without a valid session returns `401 unauthenticated`.
- [x] A successful login that presents an existing session deletes that session and creates a new one.
- [x] A failed login leaves the presented session working.
- [x] A successful login deletes all expired sessions from the database.
- [x] Tests go through the HTTP interface. Checking that expired sessions are deleted may read the database directly.
- [x] The README covers the new endpoint.
