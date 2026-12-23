import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";
import { loadConfig } from "./src/config.js";
import { ensureDatabaseDir } from "./src/db/client.js";

// drizzle-kit runs outside the app, so load .env the same way the app does.
if (existsSync(".env")) process.loadEnvFile(".env");

const { databasePath } = loadConfig();
ensureDatabaseDir(databasePath);

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: databasePath,
  },
});
