import { revalidatePath } from "next/cache";
import { getDisplayBook, listBooks, query } from "@/lib/db";
import { adminRoute, error, json } from "@/lib/api";
import { cleanCover, cleanText } from "@/lib/validate";

export const GET = adminRoute(async () => json({ books: await listBooks(), displayId: (await getDisplayBook())?.id ?? null }));

export const POST = adminRoute(async (req) => {
  const body = await req.json();
  const title = cleanText(body.title, 200);
  if (!title) return error("Title is required");
  const [book] = await query(
    `INSERT INTO books (title, subtitle, cover, sort_order)
     VALUES ($1, $2, $3, COALESCE((SELECT max(sort_order) + 1 FROM books), 0))
     RETURNING id`,
    [title, cleanText(body.subtitle, 300) ?? "", cleanCover(body.cover)],
  );
  revalidatePath("/", "layout");
  return json({ book }, 201);
});
