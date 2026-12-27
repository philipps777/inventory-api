import express, { type Express } from "express";
import { authRouter, loginRouter } from "./auth/auth.routes.js";
import { authenticate } from "./auth/authenticate.js";
import { LoginAttempts } from "./auth/login-attempts.js";
import type { Db } from "./db/client.js";
import { employeesRouter } from "./employees/employees.routes.js";
import { healthRouter } from "./health/health.routes.js";
import { errorHandler, notFound } from "./http/errors.js";
import { productsRouter } from "./products/products.routes.js";

export interface AppDeps {
  db: Db;
  /** Whether the session cookie is sent over HTTPS only. */
  cookieSecure?: boolean;
}

export function createApp({ db, cookieSecure = true }: AppDeps): Express {
  const app = express();
  const loginAttempts = new LoginAttempts();

  // Public routes.
  app.use(healthRouter(db));
  app.use(loginRouter(db, loginAttempts, cookieSecure));

  // Everything below requires a session, including unknown routes.
  app.use(authenticate(db));
  app.use(authRouter(db, cookieSecure));
  app.use(employeesRouter(db, loginAttempts));
  app.use(productsRouter(db));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
