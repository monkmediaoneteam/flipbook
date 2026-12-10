import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE, isValidSessionToken } from "./auth";

export async function isAdmin() {
  const jar = await cookies();
  return isValidSessionToken(jar.get(ADMIN_COOKIE)?.value);
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function error(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Wraps an admin route handler: rejects unauthenticated calls and turns thrown errors into JSON. */
export function adminRoute<C>(handler: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    if (!(await isAdmin())) return error("Not signed in", 401);
    try {
      return await handler(req, ctx);
    } catch (err) {
      console.error(err);
      // Details stay in the server log: messages can contain file paths, SQL or connection info.
      return error("Something went wrong on the server. Please try again.", 500);
    }
  };
}
