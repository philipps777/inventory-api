import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { employees, sessions } from "../db/schema.js";
import type { Employee } from "../employees/employee.js";

export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_BYTES = 32;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Starts a session and returns its token, which is not stored anywhere. Deletes
 * the session it replaces, if any, and all expired ones, so they do not pile up.
 *
 * Takes the employee as read before their password was verified. Returns
 * `undefined` and changes nothing if they are no longer active or that password
 * is no longer current. The check belongs here because they may be deactivated
 * or have their password reset during the verification.
 */
export function createSession(
  db: Db,
  { id: employeeId, passwordHash }: Pick<Employee, "id" | "passwordHash">,
  replacedToken?: string,
): string | undefined {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const now = Date.now();
  return db.transaction((tx) => {
    const unchangedEmployee = tx
      .select({ id: employees.id })
      .from(employees)
      .where(
        and(
          eq(employees.id, employeeId),
          eq(employees.active, true),
          eq(employees.passwordHash, passwordHash),
        ),
      )
      .get();
    if (!unchangedEmployee) return undefined;

    if (replacedToken) deleteSession(tx, replacedToken);
    tx.delete(sessions)
      .where(lte(sessions.expiresAt, new Date(now)))
      .run();
    tx.insert(sessions)
      .values({
        tokenHash: hashToken(token),
        employeeId,
        expiresAt: new Date(now + SESSION_DURATION_MS),
      })
      .run();
    return token;
  });
}

/** Ends the session the token belongs to, if there is one. */
export function deleteSession(db: Pick<Db, "delete">, token: string): void {
  db.delete(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)))
    .run();
}

/** Ends all of the employee's sessions, on every device. */
export function deleteEmployeeSessions(
  db: Pick<Db, "delete">,
  employeeId: number,
): void {
  db.delete(sessions).where(eq(sessions.employeeId, employeeId)).run();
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
