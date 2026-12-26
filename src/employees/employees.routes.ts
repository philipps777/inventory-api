import express, { Router } from "express";
import { z } from "zod";
import { requireAdmin } from "../auth/authenticate.js";
import { hashPassword } from "../auth/password.js";
import type { Db } from "../db/client.js";
import { employees } from "../db/schema.js";
import { ApiError } from "../http/errors.js";
import {
  nameSchema,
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

export function employeesRouter(db: Db): Router {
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

  return router;
}
