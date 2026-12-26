import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createDb } from "./db/client.js";
import { runMigrations } from "./db/migrate.js";

const config = loadConfig();

const db = createDb(config.databasePath);
runMigrations(db);

const app = createApp({ db, cookieSecure: config.cookieSecure });
const server = app.listen(config.port, () => {
  console.log(`inventory-api listening on http://localhost:${config.port}`);
});

function shutdown(): void {
  server.close(() => {
    db.$client.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
