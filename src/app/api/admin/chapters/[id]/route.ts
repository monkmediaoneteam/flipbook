import { revalidatePath } from "next/cache";
import { isUuid, query } from "@/lib/db";
import { adminRoute, error, json } from "@/lib/api";
import { cleanText } from "@/lib/validate";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = adminRoute<Ctx>(async (req, { params }) => {
  const { id } = await params;
  if (!isUuid(id)) return error("Not found", 404);
  const body = await req.json();
  const title = "title" in body ? cleanText(body.title, 200) : undefined;
  if (title === null) return error("Title is required");
  const number = "number" in body ? Number(body.number) : undefined;
  if (number !== undefined && !Number.isInteger(number)) return error("Chapter number must be a whole number");
  const rows = await query(
    `UPDATE chapters SET title = COALESCE($1, title), number = COALESCE($2, number) WHERE id = $3 RETURNING id`,
    [title ?? null, number ?? null, id],
  );
  if (!rows.length) return error("Not found", 404);
  revalidatePath("/", "layout");
  return json({ ok: true });
});

export const DELETE = adminRoute<Ctx>(async (_req, { params }) => {
  const { id } = await params;
  if (!isUuid(id)) return error("Not found", 404);
  await query(`DELETE FROM chapters WHERE id = $1`, [id]);
  revalidatePath("/", "layout");
  return json({ ok: true });
});
