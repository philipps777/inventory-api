# Employee authentication

Status: ready-for-agent

## Problem Statement

The inventory API has no notion of who is calling it. Before stock endpoints are added, the shop needs to be sure that only its own employees can reach them, that only admins can manage employees, and that someone who leaves the shop loses access at once.

## Solution

Employees log in with a username and password and stay logged in on that device for 7 days, or until they log out. Everything except the health check and login requires a session, and future endpoints are protected without anyone having to remember to do it.

Admins create employees, list them, deactivate and reactivate them, and reset their passwords. There is no public registration: the first admin is created with a seed script.

## User Stories

### Logging in and out

1. As an employee, I want to log in with my username and password, so that I can use the inventory API.
2. As an employee, I want my username to work regardless of letter case, so that capitalization does not lock me out.
3. As an employee, I want to stay logged in for 7 days, so that I do not have to enter my password every shift.
4. As an employee, I want to be logged in on several devices at once, so that logging in on one does not log me out of another.
5. As an employee, I want to log out, so that nobody can continue my session on that device.
6. As an employee, I want logging out to end only my current session, so that my other devices keep working.
7. As an employee, I want logging in again in the same browser to replace my old session, so that forgotten sessions do not pile up.
8. As an employee, I want a failed login to leave my current session alone, so that a typo does not log me out.
9. As a frontend developer, I want to ask the API who is logged in and with which role, so that I can show the right interface even though the cookie is not readable from JavaScript.

### Access control

10. As a shop owner, I want every endpoint except the health check and login to require a session, so that outsiders cannot see or change anything.
11. As a developer, I want new endpoints to require authentication by default, so that I cannot expose one by accident.
12. As a developer, I want to mark an endpoint as admin-only explicitly, so that restrictions are visible where the endpoint is defined.
13. As a storekeeper, I want to use every endpoint that is not admin-only, so that I can do my job without extra permissions.
14. As a shop owner, I want storekeepers to be refused when they try to manage employees, so that only admins control access.
15. As an operator, I want the health check to stay public and unchanged, so that existing monitoring keeps working.

### Managing employees

16. As an admin, I want to create an employee with a username, name, role and initial password, so that a new hire can start working.
17. As an admin, I want to create both storekeepers and other admins, so that I can share the management work.
18. As an admin, I want a clear error when a username is taken, so that I can choose another one.
19. As an admin, I want to list all employees, including deactivated ones, so that I can see who has access.
20. As an admin, I want to deactivate an employee, so that someone who has left loses access immediately on every device.
21. As an admin, I want deactivated employees to be kept, so that future stock history can still refer to them.
22. As an admin, I want to reactivate an employee, so that I can undo a mistake or welcome someone back.
23. As an admin, I want to be prevented from deactivating myself, so that the shop always has an active admin.
24. As an admin, I want to reset an employee's password, so that someone who forgot it can work again.
25. As an admin, I want a password reset to end all of that employee's sessions, so that anyone who knew the old password loses access.
26. As an admin, I want a password reset to lift a login block, so that the employee can log in right away.
27. As an admin, I want to change my own password through the same reset, so that I am not stuck with the seeded one.

### Security

28. As an employee, I want my password stored only as a slow, salted hash, so that a leaked database does not reveal it.
29. As a shop owner, I want session tokens stored only as hashes, so that a leaked backup cannot be used to log in.
30. As a shop owner, I want repeated failed logins to be blocked for a while, so that passwords cannot be guessed.
31. As a shop owner, I want login errors not to reveal whether a username exists or is deactivated, so that attackers cannot collect usernames.
32. As a shop owner, I want sessions to end 7 days after login regardless of activity, so that a stolen token does not work forever.

### Setup and operation

33. As an operator, I want to create the first admin with a script that reads environment variables, so that I can set up a new installation.
34. As an operator, I want rerunning the script to change nothing once an admin exists, so that it is safe to include in a deployment.
35. As an operator, I want the script to fail with a clear message when its input is missing or invalid, so that I can fix it.
36. As an operator, I want to run the script from the production build, so that I do not need development dependencies on the server.
37. As a developer, I want to turn off the secure cookie flag locally, so that I can work over plain HTTP.

### Errors

38. As a frontend developer, I want every error to have the same shape and a stable code, so that I can handle errors without parsing messages.

## Implementation Decisions

Terms follow `GLOSSARY.md`. ADR-0001 (tech stack) and ADR-0002 (server-side sessions) apply.

### Data model

- **Employees:** auto-incrementing integer `id`, unique `username` stored in lowercase, `name`, `role` (`admin` or `storekeeper`), `active` (true by default), password hash, and creation time. Employees are never deleted.
- **Sessions:** SHA-256 hash of the token (unique), a reference to the employee, and expiry time.
- The tables are added with a generated, committed migration.

### Validation

- `zod` is added as a dependency and used for all request bodies and the seed script's input.
- Username: 3–32 characters from `a-z`, `0-9`, `.`, `_`, `-`, after converting to lowercase.
- Name: 1–100 characters after trimming.
- Password: 12–128 characters, with no composition rules. It is never trimmed or otherwise changed.
- Role is required when creating an employee.
- Login only requires both fields to be non-empty strings. Values that could never belong to an employee get the ordinary `invalid_credentials` response.

### API contract

| Endpoint                         | Access        | Success                                |
| -------------------------------- | ------------- | -------------------------------------- |
| `POST /auth/login`               | public        | `200`, employee, session cookie set    |
| `POST /auth/logout`              | authenticated | `204`, session deleted, cookie cleared |
| `GET /auth/me`                   | authenticated | `200`, current employee                |
| `POST /employees`                | admin         | `201`, created employee                |
| `GET /employees`                 | admin         | `200`, array of all employees, unpaged |
| `POST /employees/:id/deactivate` | admin         | `204`, also when already deactivated   |
| `POST /employees/:id/reactivate` | admin         | `204`, also when already active        |
| `PUT /employees/:id/password`    | admin         | `204`                                  |

- Request bodies are JSON. Login takes `username` and `password`; creating an employee takes `username`, `name`, `role` and `password`; a password reset takes `password`.
- An employee is returned as `id`, `username`, `name`, `role`, `active` and `createdAt` (ISO 8601, UTC). The password hash is never returned.
- The list is ordered by `id`.

### Errors

New endpoints return errors as an `error` object with a stable `code` and an English `message`. The health check keeps its current format.

| Status | Code                     | When                                                     |
| ------ | ------------------------ | -------------------------------------------------------- |
| `400`  | `validation_error`       | Invalid or malformed request body                        |
| `401`  | `unauthenticated`        | No valid session                                         |
| `401`  | `invalid_credentials`    | Unknown username, wrong password or deactivated employee |
| `403`  | `forbidden`              | A storekeeper calls an admin-only endpoint               |
| `404`  | `not_found`              | Unknown route or employee, for authenticated requests    |
| `409`  | `username_taken`         | The username belongs to any employee, active or not      |
| `409`  | `cannot_deactivate_self` | An admin tries to deactivate themselves                  |
| `429`  | `too_many_attempts`      | The username is blocked; includes `Retry-After`          |
| `500`  | `internal_error`         | Unexpected failure; no internal details are exposed      |

### Access control

- One global authentication check runs after the public health check and login and before everything else, including unknown routes. An unauthenticated request to an unknown route therefore gets `401`.
- Endpoints are open to any authenticated employee unless explicitly marked admin-only.
- `GET` requests never change data, because the CSRF protection relies on `SameSite=Lax`.

### Sessions

- The token is 256 random bits, sent only in the `session` cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, lasting 7 days, and `Secure` unless disabled.
- Expiry is fixed at login, never extended, and checked on every request.
- A successful login deletes the session the browser presented, if any, and all expired sessions, then creates a new one.
- Deactivating an employee or resetting their password deletes all their sessions in the same transaction. This includes admins resetting their own password.
- Reactivation does not restore old sessions or change the password.
- A password can be reset for a deactivated employee; they stay deactivated.

### Passwords

- Passwords are hashed with asynchronous `scrypt` from Node's standard library, with a random salt per password. The cost parameters follow current OWASP guidance and are stored with the hash, so they can be raised later.
- Login also verifies the password against a dummy hash when the username is unknown, so that response time does not reveal which usernames exist.
- Hashing is asynchronous, so the employee may change while it runs. A session is created only if the employee is still active and the verified password hash is still current.

### Login attempt limit

- Failed attempts are counted per lowercase username, in the memory of one application instance. Unknown usernames are counted in the same way.
- The 15-minute window starts at the first failed attempt. After 5 failures, every login for that username gets `429` until the window ends, even with the right password.
- Attempts still being verified count towards the limit, so parallel requests cannot get around it.
- A successful login or a password reset clears the counter. Expired counters are removed so that memory does not grow without bound.
- Restarting the app clears all counters.

### Seed script

- `npm run seed:admin` runs from source and `npm run seed:admin:prod` runs from the production build. Both read `.env` if present, use the configured database, and apply pending migrations first.
- Input: `ADMIN_USERNAME`, `ADMIN_PASSWORD` and `ADMIN_NAME`, under the same rules as creating an employee.
- If any admin exists, even a deactivated one, the script changes nothing, says so, and exits with code 0. The input variables are not needed in that case.
- If the input is missing or invalid, or the username belongs to a storekeeper, it exits with a non-zero code and a clear message. It never prints the password.

### Configuration and documentation

- `COOKIE_SECURE` accepts `true` (the default) or `false`; any other value stops startup with an error. The application factory receives the setting as a parameter.
- The README and the example environment file cover the new variables, scripts and endpoints.

## Testing Decisions

A good test exercises the feature the way its caller does and checks only visible results: status, body, headers, cookies and later requests. It should survive any refactoring that keeps behavior the same.

There are two seams:

1. **The HTTP interface** (existing, primary). Tests build the app with its factory, drive it with supertest, and use a fresh, migrated `:memory:` database each. The existing health check tests are the prior art. This seam covers login, cookies, logout, access control, employee management, the attempt limit and error responses.
2. **The `seedAdmin` function** (new). It is called directly with a database and environment variables, because no endpoint creates the first admin. Its result is checked mainly over HTTP, by logging in as the seeded admin. The thin command-line wrappers have no automated tests and are checked by running them, including the production build.

Further decisions:

- Hashing, sessions, the attempt limit and middleware get no unit tests of their own, because their behavior is visible over HTTP.
- As the one exception, one or two tests read the database directly to confirm that neither the session token nor the password is stored in plain form.
- Session expiry and the 15-minute window are tested by faking `Date` in Vitest, without adding a clock parameter to the code.
- The attempt counter belongs to an application instance, so tests do not affect each other.
- The `Secure` flag is tested both on and off.
- The default-deny rule is tested with an unknown route: `401` without a session and `404` with one.

## Out of Scope

- Public registration.
- Employees changing their own password.
- Changing an employee's role, name or username.
- Deleting employees.
- Email, and password recovery without an admin.
- Listing sessions or ending them one by one.
- Roles beyond admin and storekeeper, and finer-grained permissions.
- CORS and CSRF tokens; the frontend is on the same site.
- Attempt limits per IP address, or limits that survive a restart.
- An audit log.
- Stock endpoints.

## Further Notes

- **Admins know storekeepers' passwords**, because they set them and employees cannot change them. Actions therefore cannot be reliably attributed to a storekeeper. This is accepted for a small shop, and should be revisited before stock history is used for accountability.
- **Anyone can block a colleague's login** for up to 15 minutes by failing it 5 times. This is accepted; an admin can lift the block with a password reset.
- Production must be served over HTTPS. Otherwise browsers will not keep the `Secure` cookie, and logging in will appear to have no effect.
