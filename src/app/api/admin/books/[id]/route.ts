import { revalidatePath } from "next/cache";
import { isUuid, query } from "@/lib/db";
import { adminRoute, error, json } from "@/lib/api";
import { cleanCover, cleanText } from "@/lib/validate";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = adminRoute<Ctx>(async (req, { params }) => {
  const { id } = await params;
  if (!isUuid(id)) return error("Not found", 404);
  const body = await req.json();
  const sets: string[] = [];
  const values: unknown[] = [];
  const add = (col: string, v: unknown) => {
    values.push(v);
    sets.push(`${col} = $${values.length}`);
  };
  if ("title" in body) {
    const title = cleanText(body.title, 200);
    if (!title) return error("Title is required");
    add("title", title);
  }
  if ("subtitle" in body) add("subtitle", cleanText(body.subtitle, 300) ?? "");
  if ("cover" in body) add("cover", cleanCover(body.cover));
  if ("sort_order" in body && Number.isInteger(body.sort_order)) add("sort_order", body.sort_order);
  if (!sets.length) return error("Nothing to update");
  values.push(id);
  const rows = await query(`UPDATE books SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING id`, values);
  if (!rows.length) return error("Not found", 404);
  revalidatePath("/", "layout");
  return json({ ok: true });
});

export const DELETE = adminRoute<Ctx>(async (_req, { params }) => {
  const { id } = await params;
  if (!isUuid(id)) return error("Not found", 404);
  await query(`DELETE FROM books WHERE id = $1`, [id]);
  revalidatePath("/", "layout");
  return json({ ok: true });
});
