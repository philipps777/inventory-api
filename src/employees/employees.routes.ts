import express, { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { currentEmployee, requireAdmin } from "../auth/authenticate.js";
import type { LoginAttempts } from "../auth/login-attempts.js";
import { hashPassword } from "../auth/password.js";
import { deleteEmployeeSessions } from "../auth/sessions.js";
import type { Db } from "../db/client.js";
import { employees } from "../db/schema.js";
import { ApiError } from "../http/errors.js";
import { nameSchema } from "../validation.js";
import {
  passwordSchema,
  roleSchema,
  toEmployeeResponse,
  usernameSchema,
} from "./employee.js";

const createEmployeeSchema = z.object({
  username: usernameSchema,
  name: nameSchema,
  role: roleSchema,
  password: passwordSchema,
});

const resetPasswordSchema = z.object({ password: passwordSchema });

function employeeNotFound(): ApiError {
  return new ApiError(404, "not_found", "Employee not found");
}

/** An id that could never belong to an employee is simply not found. */
function parseEmployeeId(id: unknown): number {
  if (typeof id !== "string" || !/^[1-9]\d*$/.test(id)) {
    throw employeeNotFound();
  }
  return Number(id);
}

function setActive(db: Pick<Db, "update">, id: number, active: boolean): void {
  const { changes } = db
    .update(employees)
    .set({ active })
    .where(eq(employees.id, id))
    .run();
  if (changes === 0) throw employeeNotFound();
}

export function employeesRouter(db: Db, loginAttempts: LoginAttempts): Router {
  const router = Router();

  router.post("/employees", requireAdmin, express.json(), async (req, res) => {
    const { password, ...input } = createEmployeeSchema.parse(req.body);
    const passwordHash = await hashPassword(password);
    // The insert itself detects a taken username, so requests that compete for
    // one while hashing cannot both succeed.
    const [employee] = db
      .insert(employees)
      .values({ ...input, passwordHash })
      .onConflictDoNothing({ target: employees.username })
      .returning()
      .all();
    if (!employee) {
      throw new ApiError(
        409,
        "username_taken",
        `Username "${input.username}" is already taken`,
      );
    }
    res.status(201).json(toEmployeeResponse(employee));
  });

  router.get("/employees", requireAdmin, (_req, res) => {
    const all = db.select().from(employees).orderBy(employees.id).all();
    res.status(200).json(all.map(toEmployeeResponse));
  });

  router.post("/employees/:id/deactivate", requireAdmin, (req, res) => {
    const id = parseEmployeeId(req.params.id);
    if (id === currentEmployee(res).id) {
      throw new ApiError(
        409,
        "cannot_deactivate_self",
        "You cannot deactivate yourself",
      );
    }
    db.transaction((tx) => {
      setActive(tx, id, false);
      deleteEmployeeSessions(tx, id);
    });
    res.status(204).end();
  });

  router.post("/employees/:id/reactivate", requireAdmin, (req, res) => {
    setActive(db, parseEmployeeId(req.params.id), true);
    res.status(204).end();
  });

  router.put(
    "/employees/:id/password",
    requireAdmin,
    express.json(),
    async (req, res) => {
      const id = parseEmployeeId(req.params.id);
      const { password } = resetPasswordSchema.parse(req.body);
      const passwordHash = await hashPassword(password);
      const username = db.transaction((tx) => {
        const [employee] = tx
          .update(employees)
          .set({ passwordHash })
          .where(eq(employees.id, id))
          .returning({ username: employees.username })
          .all();
        if (!employee) throw employeeNotFound();
        deleteEmployeeSessions(tx, id);
        return employee.username;
      });
      loginAttempts.clear(username);
      res.status(204).end();
    },
  );

  return router;
}
