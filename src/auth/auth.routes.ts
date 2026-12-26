import express, { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { employees } from "../db/schema.js";
import { toEmployeeResponse } from "../employees/employee.js";
import { ApiError } from "../http/errors.js";
import { currentEmployee } from "./authenticate.js";
import type { LoginAttempts } from "./login-attempts.js";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "./password.js";
import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
} from "./session-cookie.js";
import { createSession, deleteSession } from "./sessions.js";

// Deliberately looser than the rules for creating an employee: a value that
// could never belong to one gets the ordinary `invalid_credentials`.
const loginSchema = z.object({
  username: z.string().min(1).toLowerCase(),
  password: z.string().min(1),
});

/** The public part of authentication: logging in. */
export function loginRouter(
  db: Db,
  loginAttempts: LoginAttempts,
  cookieSecure: boolean,
): Router {
  const router = Router();

  router.post("/auth/login", express.json(), async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);
    const employee = db
      .select()
      .from(employees)
      .where(eq(employees.username, username))
      .get();

    const retryAfter = loginAttempts.start(username);
    if (retryAfter !== undefined) {
      res.set("Retry-After", String(retryAfter));
      throw new ApiError(
        429,
        "too_many_attempts",
        "Too many failed logins. Try again later",
      );
    }

    // Always verify, so response time does not reveal which usernames exist.
    const passwordMatches = await verifyPassword(
      password,
      employee?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    const token =
      employee?.active && passwordMatches
        ? createSession(db, employee.id, readSessionCookie(req))
        : undefined;
    if (!employee || !token) {
      throw new ApiError(
        401,
        "invalid_credentials",
        "Invalid username or password",
      );
    }

    loginAttempts.clear(username);
    setSessionCookie(res, token, cookieSecure);
    res.status(200).json(toEmployeeResponse(employee));
  });

  return router;
}

/** The part of authentication that requires a session. */
export function authRouter(db: Db, cookieSecure: boolean): Router {
  const router = Router();

  router.post("/auth/logout", (req, res) => {
    const token = readSessionCookie(req);
    if (token) deleteSession(db, token);
    clearSessionCookie(res, cookieSecure);
    res.status(204).end();
  });

  router.get("/auth/me", (_req, res) => {
    res.status(200).json(toEmployeeResponse(currentEmployee(res)));
  });

  return router;
}
