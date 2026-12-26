import { loadConfig } from "./config.js";
import { createDb } from "./db/client.js";
import { seedAdmin, SeedInputError } from "./employees/seed-admin.js";

const db = createDb(loadConfig().databasePath);
try {
  const result = await seedAdmin(db, process.env);
  console.log(
    result === "created"
      ? "Admin created."
      : "An admin already exists; nothing changed.",
  );
} catch (error) {
  console.error(error instanceof SeedInputError ? error.message : error);
  process.exitCode = 1;
} finally {
  db.$client.close();
}
