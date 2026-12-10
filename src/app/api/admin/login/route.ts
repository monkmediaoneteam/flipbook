import { NextResponse } from "next/server";
import { ADMIN_COOKIE, SESSION_MAX_AGE, checkCredentials, createSessionToken, missingAuthSettings } from "@/lib/auth";
import { query } from "@/lib/db";

const MAX_ATTEMPTS = 5;
const WINDOW_MINUTES = 15;

const fail = (message: string, status: number, headers?: HeadersInit) =>
  NextResponse.json({ error: message }, { status, headers });

export async function POST(req: Request) {
  const missing = missingAuthSettings();
  if (missing.length) return fail(`Sign-in is not set up. Add ${missing.join(" and ")} to the server settings.`, 500);

  const body = await req.json().catch(() => null);
  // Vercel sets these headers itself, so a visitor cannot spoof them there.
  const client = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";

  try {
    // Stored in the database because serverless instances do not share memory. The attempt is
    // recorded before it is counted, so parallel guesses cannot slip past the limit.
    await query(`DELETE FROM login_attempts WHERE attempted_at < now() - make_interval(mins => $1)`, [WINDOW_MINUTES]);
    await query(`INSERT INTO login_attempts (client) VALUES ($1)`, [client]);
    const [{ n }] = await query<{ n: number }>(`SELECT count(*)::int AS n FROM login_attempts WHERE client = $1`, [client]);
    if (n > MAX_ATTEMPTS) {
      return fail(`Too many attempts. Try again in ${WINDOW_MINUTES} minutes.`, 429, { "Retry-After": String(WINDOW_MINUTES * 60) });
    }

    if (!(await checkCredentials(body?.email, body?.password))) return fail("Email or password is incorrect.", 401);
    await query(`DELETE FROM login_attempts WHERE client = $1`, [client]);
  } catch (err) {
    console.error("Sign-in failed", err);
    return fail("Sign-in is unavailable right now. Please try again shortly.", 503);
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, await createSessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}
