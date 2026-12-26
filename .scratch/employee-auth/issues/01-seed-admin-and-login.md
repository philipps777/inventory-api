# 01: Seed the first admin and log in

Status: ready-for-agent

**Blocked by:** None (can start immediately)

**Spec:** [Employee authentication](../spec.md)

**What to build:** An operator creates the first admin with a script. That admin logs in, stays logged in for 7 days, and can ask the API who they are. Everything except the health check and login now requires a session.

- [ ] The employees and sessions tables are added with a generated, committed migration.
- [ ] `npm run seed:admin` creates an admin from `ADMIN_USERNAME`, `ADMIN_PASSWORD` and `ADMIN_NAME`, applying pending migrations first. `npm run seed:admin:prod` does the same from the production build, without development dependencies.
- [ ] If any admin exists, even a deactivated one, the script changes nothing, says so and exits with code 0, without needing the input variables.
- [ ] Missing or invalid input, or a username that belongs to a storekeeper, makes the script exit with a non-zero code and a clear message. The password is never printed.
- [ ] `POST /auth/login` returns `200`, the employee and a `session` cookie with the attributes in the spec. The username works regardless of letter case.
- [ ] An unknown username, a wrong password and a deactivated employee all get the same `401 invalid_credentials`. An unknown username still costs a password verification.
- [ ] `GET /auth/me` returns the current employee, without the password hash.
- [ ] A session stops working 7 days after login, and activity does not extend it.
- [ ] An employee can be logged in on several devices at once.
- [ ] Without a valid session, every route except the health check and login returns `401 unauthenticated`, including unknown routes. With a session, unknown routes return `404 not_found`.
- [ ] Errors use the shared format, including `400 validation_error` for invalid or malformed bodies and `500 internal_error` without internal details. The health check is unchanged.
- [ ] The database holds only a salted `scrypt` hash of the password and a SHA-256 hash of the token.
- [ ] The cookie is `Secure` unless `COOKIE_SECURE=false`. Values other than `true` and `false` stop startup with an error.
- [ ] Tests use the two seams in the spec: the HTTP interface and the `seedAdmin` function. Both npm scripts are also checked by running them.
- [ ] The README and the example environment file cover the new variables, scripts and endpoints.
