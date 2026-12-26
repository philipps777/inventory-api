export interface Config {
  port: number;
  databasePath: string;
  /** Whether the session cookie is sent over HTTPS only. */
  cookieSecure: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${env.PORT}`);
  }

  const cookieSecure = env.COOKIE_SECURE ?? "true";
  if (cookieSecure !== "true" && cookieSecure !== "false") {
    throw new Error(
      `Invalid COOKIE_SECURE: "${cookieSecure}" (expected "true" or "false")`,
    );
  }

  return {
    port,
    databasePath: env.DATABASE_PATH ?? "./data/inventory.db",
    cookieSecure: cookieSecure === "true",
  };
}
