import express, { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { employees } from "../db/schema.js";
import { toEmployeeResponse } from "../employees/employee.js";
import { ApiError } from "../http/errors.js";
import { currentEmployee } from "./authenticate.js";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "./password.js";
import { setSessionCookie } from "./session-cookie.js";
import { createSession } from "./sessions.js";

// Deliberately looser than the rules for creating an employee: a value that
// could never belong to one gets the ordinary `invalid_credentials`.
const loginSchema = z.object({
  username: z.string().min(1).toLowerCase(),
  password: z.string().min(1),
});

/** The public part of authentication: logging in. */
export function loginRouter(db: Db, cookieSecure: boolean): Router {
  const router = Router();

  router.post("/auth/login", express.json(), async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);
    const employee = db
      .select()
      .from(employees)
      .where(eq(employees.username, username))
      .get();

    // Always verify, so response time does not reveal which usernames exist.
    const passwordMatches = await verifyPassword(
      password,
      employee?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (!employee || !employee.active || !passwordMatches) {
      throw new ApiError(
        401,
        "invalid_credentials",
        "Invalid username or password",
      );
    }

    setSessionCookie(res, createSession(db, employee.id), cookieSecure);
    res.status(200).json(toEmployeeResponse(employee));
  });

  return router;
}

/** The part of authentication that requires a session. */
export function authRouter(): Router {
  const router = Router();

  router.get("/auth/me", (_req, res) => {
    res.status(200).json(toEmployeeResponse(currentEmployee(res)));
  });

  return router;
}
