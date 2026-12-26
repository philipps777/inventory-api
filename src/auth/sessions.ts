import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { employees, sessions } from "../db/schema.js";
import type { Employee } from "../employees/employee.js";

export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_BYTES = 32;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Starts a session and returns its token, which is not stored anywhere. */
export function createSession(db: Db, employeeId: number): string {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  db.insert(sessions)
    .values({
      tokenHash: hashToken(token),
      employeeId,
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    })
    .run();
  return token;
}

/** The employee whose unexpired session the token belongs to. */
export function findSessionEmployee(
  db: Db,
  token: string,
): Employee | undefined {
  return db
    .select({ employee: employees })
    .from(sessions)
    .innerJoin(employees, eq(sessions.employeeId, employees.id))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .get()?.employee;
}
