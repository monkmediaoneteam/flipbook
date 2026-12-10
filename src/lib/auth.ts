// Admin session: the cookie is "<expiry>.<HMAC>". The signature covers the expiry and the admin
// credentials, so it can be checked statelessly (proxy and route handlers) with Web Crypto,
// stops working when it expires, and is revoked by changing the email or password.
export const ADMIN_COOKIE = "vg_admin";
export const SESSION_MAX_AGE = 60 * 60 * 12;

const normaliseEmail = (email: string) => email.trim().toLowerCase();

/** The names of required settings that are missing (empty when sign-in is configured). */
export function missingAuthSettings() {
  return ["ADMIN_EMAIL", "ADMIN_PASSWORD"].filter((name) => !process.env[name]?.trim());
}

function secret() {
  return process.env.SESSION_SECRET || `vg:${process.env.ADMIN_PASSWORD}`;
}

async function hmac(key: string, message: string) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function sign(expires: number) {
  const who = JSON.stringify([normaliseEmail(process.env.ADMIN_EMAIL!), process.env.ADMIN_PASSWORD]);
  return hmac(secret(), `conclave-library-admin:v2:${expires}:${who}`);
}

export async function createSessionToken(now = Date.now()) {
  const expires = Math.floor(now / 1000) + SESSION_MAX_AGE;
  return `${expires}.${await sign(expires)}`;
}

export async function isValidSessionToken(token: string | undefined, now = Date.now()) {
  if (!token || missingAuthSettings().length) return false;
  const [expiresText, signature, extra] = token.split(".");
  const expires = Number(expiresText);
  if (extra !== undefined || !signature || !Number.isInteger(expires) || expires * 1000 <= now) return false;
  return safeEqual(signature, await sign(expires));
}

export async function checkCredentials(email: unknown, password: unknown) {
  if (missingAuthSettings().length || typeof email !== "string" || typeof password !== "string") return false;
  // Compare digests so timing does not depend on length, and always check both fields.
  const [emailOk, passwordOk] = await Promise.all([
    hmac("email", normaliseEmail(email)).then(async (h) => safeEqual(h, await hmac("email", normaliseEmail(process.env.ADMIN_EMAIL!)))),
    hmac("pw", password).then(async (h) => safeEqual(h, await hmac("pw", process.env.ADMIN_PASSWORD!))),
  ]);
  return emailOk && passwordOk;
}
