import type { RequestHandler, Response } from "express";
import type { Db } from "../db/client.js";
import type { Employee } from "../employees/employee.js";
import { ApiError } from "../http/errors.js";
import { readSessionCookie } from "./session-cookie.js";
import { findSessionEmployee } from "./sessions.js";

/** Lets a request through only if it presents a valid session. */
export function authenticate(db: Db): RequestHandler {
  return (req, res, next) => {
    const token = readSessionCookie(req);
    const employee = token ? findSessionEmployee(db, token) : undefined;
    if (!employee) {
      throw new ApiError(401, "unauthenticated", "Log in to continue");
    }
    res.locals.employee = employee;
    next();
  };
}

/** The logged-in employee. Only for routes that run after `authenticate`. */
export function currentEmployee(res: Response): Employee {
  return res.locals.employee as Employee;
}
