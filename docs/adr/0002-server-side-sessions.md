# 0002. Server-side sessions

- Status: accepted
- Date: 2026-12-26

## Context

Employees must log in to use the API. When an employee is deactivated or their
password is reset, their access has to end immediately. The app is a single
process with a local SQLite file, so a session lookup on every request is cheap.

## Decision

- **Sessions live in SQLite.** Logging in creates a session row and sends a
  random 256-bit token in an `HttpOnly` cookie. We rejected JWTs because
  revoking one before it expires needs server-side state anyway.
- **Only the SHA-256 hash of the token is stored.** Backups are plain copies of
  the database file, and a leaked copy must not contain usable sessions. A fast
  hash is enough because the token is random, unlike a password.
- **Sessions last a fixed 7 days** from login and are never extended. Activity
  does not keep a stolen token alive.
- **Access is denied by default.** One global check runs before every route
  except `GET /health` and `POST /auth/login`, so a new endpoint cannot be left
  open by accident.

## Consequences

- Employees have to log in again every 7 days, even if they are active.
- Unauthenticated requests to unknown routes get `401`, not `404`.
- The cookie is `SameSite=Lax` and there are no CSRF tokens. This relies on the
  frontend being on the same site and on `GET` requests never changing data.
  A frontend on another site would require revisiting this decision.
