# inventory-api

Inventory management API for a small shop. Built with TypeScript, Express,
Drizzle ORM and file-based SQLite. See
[docs/adr/0001-tech-stack.md](docs/adr/0001-tech-stack.md) for the reasons
behind this stack.

## Requirements

- Node.js 24+

## Getting started

```sh
npm install
cp .env.example .env   # optional
npm run dev
curl http://localhost:3000/health   # {"status":"ok"}
```

## Configuration

| Variable        | Default               | Description             |
| --------------- | --------------------- | ----------------------- |
| `PORT`          | `3000`                | HTTP port               |
| `DATABASE_PATH` | `./data/inventory.db` | Path to the SQLite file |

The app reads variables from the environment and, if present, from `.env`.

## Scripts

| Command               | Description                                      |
| --------------------- | ------------------------------------------------ |
| `npm run dev`         | Start the server in watch mode                   |
| `npm run build`       | Compile to `dist/`                               |
| `npm start`           | Run the compiled server                          |
| `npm test`            | Run the test suite                               |
| `npm run typecheck`   | Type-check without emitting                      |
| `npm run lint`        | Lint with ESLint                                 |
| `npm run format`      | Format with Prettier                             |
| `npm run db:generate` | Generate a SQL migration from `src/db/schema.ts` |
| `npm run db:migrate`  | Apply migrations to `DATABASE_PATH`              |

The server also applies pending migrations on startup.

## Endpoints

- `GET /health`: `200 {"status":"ok"}` when the server and database are up,
  `503 {"status":"error"}` when the database is unreachable.
