// Admin session: the cookie holds an HMAC of a fixed label keyed by the session secret,
// so it can be verified statelessly (in the proxy and in route handlers) with Web Crypto.
export const ADMIN_COOKIE = "vg_admin";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

function secret() {
  const s = process.env.SESSION_SECRET || (process.env.ADMIN_PASSWORD ? `vg:${process.env.ADMIN_PASSWORD}` : "");
  return s;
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

export async function createSessionToken() {
  return hmac(secret(), "conclave-library-admin:v1");
}

export async function isValidSessionToken(token: string | undefined) {
  if (!token || !secret()) return false;
  return safeEqual(token, await createSessionToken());
}

export async function checkPassword(password: unknown) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof password !== "string") return false;
  // Compare digests so the comparison time does not depend on the password length.
  return safeEqual(await hmac("pw", password), await hmac("pw", expected));
}
