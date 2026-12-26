import {
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";

// OWASP's recommended scrypt parameters. They are stored with every hash, so
// raising them here keeps existing passwords working.
const COST = { N: 2 ** 17, r: 8, p: 1 };
const SALT_BYTES = 16;
const KEY_BYTES = 32;

function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  { N, r, p }: { N: number; r: number; p: number },
): Promise<Buffer> {
  // Node's default memory limit is too low for these parameters.
  const options: ScryptOptions = { N, r, p, maxmem: 256 * N * r };
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

function encode(salt: Buffer, key: Buffer): string {
  const { N, r, p } = COST;
  return [
    "scrypt",
    N,
    r,
    p,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

/**
 * Verified when the username is unknown, so that the response takes as long as
 * for a real employee. No password is known to match it.
 */
export const DUMMY_PASSWORD_HASH = encode(
  Buffer.alloc(SALT_BYTES),
  Buffer.alloc(KEY_BYTES),
);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  return encode(salt, await deriveKey(password, salt, KEY_BYTES, COST));
}

export async function verifyPassword(
  password: string,
  passwordHash: string,
): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = passwordHash.split("$");
  if (scheme !== "scrypt" || !salt || !key) {
    throw new Error("Unsupported password hash format");
  }
  const expected = Buffer.from(key, "base64");
  const actual = await deriveKey(
    password,
    Buffer.from(salt, "base64"),
    expected.length,
    { N: Number(N), r: Number(r), p: Number(p) },
  );
  return timingSafeEqual(actual, expected);
}
