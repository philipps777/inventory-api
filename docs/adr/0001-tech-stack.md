# 0001. Tech stack

- Status: accepted
- Date: 2026-12-23

## Context

We are building an inventory API for a small shop from scratch. It runs as a
single process for a single shop, so it needs no separate database server and
should be simple to run, test and back up.

## Decision

- **Language and runtime:** TypeScript (`strict`) on Node.js 24, ES modules.
  `tsx` runs the code in development, and `tsc` builds it to `dist/` for
  production.
- **Package manager:** npm.
- **HTTP:** Express. `createApp({ db })` builds the app without listening, so
  tests can drive it in-process; `src/server.ts` is the only part of the app
  that opens the database file and a port.
- **Database:** SQLite in a single file (`DATABASE_PATH`, default
  `./data/inventory.db`), accessed through Drizzle ORM with the
  `better-sqlite3` driver. `better-sqlite3` is synchronous, fast and the most
  mature SQLite driver for Drizzle. We rejected `node:sqlite` because it is
  still experimental, and `libsql` because we don't need its async/remote
  features.
- **Migrations:** `drizzle-kit generate` writes SQL migrations to `drizzle/`,
  which is committed. The server applies them with Drizzle's `migrate()` on
  startup; tests apply them the same way. `drizzle.config.ts` takes the
  database path from the app's `loadConfig()` and reads `.env` too, so
  `drizzle-kit` always works on the same file as the app.
- **Tests:** Vitest with supertest, against the app's HTTP interface and a
  fresh in-memory SQLite database (`:memory:`) per test.
- **Configuration:** environment variables only (`PORT`, `DATABASE_PATH`),
  loaded from an optional `.env` through Node's `--env-file-if-exists`; no
  `dotenv`.
- **Code quality:** ESLint (typescript-eslint, flat config), Prettier, and
  `tsc --noEmit`, run in GitHub Actions on every push and pull request.

## Consequences

- Backup is a file copy, but the app can run only one writer process at a time.
  That is fine for one shop.
- Synchronous database calls block the event loop. This is negligible at this
  scale, but long queries would need care.
- `better-sqlite3` is a native module, so it needs a prebuilt binary or a build
  toolchain on install.
