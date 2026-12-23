import express, { type Express } from "express";
import type { Db } from "./db/client.js";
import { healthRouter } from "./health/health.routes.js";

export interface AppDeps {
  db: Db;
}

export function createApp({ db }: AppDeps): Express {
  const app = express();
  app.use(healthRouter(db));
  return app;
}
