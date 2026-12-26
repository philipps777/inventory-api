import { createHash } from "node:crypto";

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

interface AttemptWindow {
  attempts: number;
  endsAt: number;
}

// Usernames that belong to nobody are counted too, and they can be very long.
// Hashing them keeps every counter small.
function toKey(username: string): string {
  return createHash("sha256").update(username).digest("base64");
}

/**
 * Counts the failed logins for each lowercase username, in memory. Each app
 * instance has its own, so a restart clears all counters.
 */
export class LoginAttempts {
  readonly #windows = new Map<string, AttemptWindow>();

  /**
   * Counts an attempt before its password is verified, so that parallel
   * requests cannot get around the limit. Call `clear` if the login succeeds.
   *
   * If the username is blocked, counts nothing and returns the number of
   * seconds until the block ends.
   */
  start(username: string): number | undefined {
    const now = Date.now();
    this.#deleteExpired(now);

    const key = toKey(username);
    const window = this.#windows.get(key);
    if (!window) {
      this.#windows.set(key, { attempts: 1, endsAt: now + WINDOW_MS });
      return undefined;
    }
    if (window.attempts >= MAX_ATTEMPTS) {
      return Math.ceil((window.endsAt - now) / 1000);
    }
    window.attempts++;
    return undefined;
  }

  /** Forgets the username's failed logins, which also lifts a block. */
  clear(username: string): void {
    this.#windows.delete(toKey(username));
  }

  #deleteExpired(now: number): void {
    for (const [key, { endsAt }] of this.#windows) {
      if (endsAt <= now) this.#windows.delete(key);
    }
  }
}
