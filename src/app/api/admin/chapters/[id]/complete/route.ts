import { revalidatePath } from "next/cache";
import { getChapter, query } from "@/lib/db";
import { adminRoute, error, json } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

/** Step 3 of an upload: verify every chunk arrived, then publish the chapter. */
export const POST = adminRoute<Ctx>(async (_req, { params }) => {
  const { id } = await params;
  const chapter = await getChapter(id);
  if (!chapter) return error("Chapter not found", 404);
  const [{ n, bytes }] = await query<{ n: number; bytes: number }>(
    `SELECT count(*)::int AS n, COALESCE(sum(length(data)), 0)::float8 AS bytes FROM chapter_chunks WHERE chapter_id = $1`,
    [id],
  );
  if (n !== chapter.chunk_count || bytes !== chapter.file_size) {
    return error(`Upload incomplete: ${n}/${chapter.chunk_count} chunks received`, 409);
  }
  await query(`UPDATE chapters SET status = 'ready' WHERE id = $1`, [id]);
  revalidatePath("/", "layout");
  return json({ ok: true });
});
