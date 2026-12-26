import type { CookieOptions, Request, Response } from "express";
import { SESSION_DURATION_MS } from "./sessions.js";

const COOKIE_NAME = "session";

// Clearing has to use the same attributes as setting: over plain HTTP, browsers
// ignore a `Secure` cookie even when it only clears another one.
function cookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: "lax", path: "/", secure };
}

export function setSessionCookie(
  res: Response,
  token: string,
  secure: boolean,
): void {
  res.cookie(COOKIE_NAME, token, {
    ...cookieOptions(secure),
    maxAge: SESSION_DURATION_MS,
  });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(COOKIE_NAME, cookieOptions(secure));
}

export function readSessionCookie(req: Request): string | undefined {
  const prefix = `${COOKIE_NAME}=`;
  return req.headers.cookie
    ?.split(";")
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(prefix))
    ?.slice(prefix.length);
}
