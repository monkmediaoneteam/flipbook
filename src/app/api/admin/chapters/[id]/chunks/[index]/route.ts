import { CHUNK_SIZE, getChapter, query } from "@/lib/db";
import { adminRoute, error, json } from "@/lib/api";

type Ctx = { params: Promise<{ id: string; index: string }> };

/** Step 2 of an upload: store one raw binary slice of the PDF (≤ CHUNK_SIZE bytes). */
export const PUT = adminRoute<Ctx>(async (req, { params }) => {
  const { id, index } = await params;
  const idx = Number(index);
  const chapter = await getChapter(id);
  if (!chapter) return error("Chapter not found", 404);
  if (chapter.status !== "uploading") return error("Chapter is already complete", 409);
  if (!Number.isInteger(idx) || idx < 0 || idx >= chapter.chunk_count) return error("Invalid chunk index");

  const bytes = Buffer.from(await req.arrayBuffer());
  const expected = idx === chapter.chunk_count - 1 ? chapter.file_size - idx * CHUNK_SIZE : CHUNK_SIZE;
  if (bytes.length !== expected) return error(`Chunk ${idx} should be ${expected} bytes, got ${bytes.length}`);

  await query(
    `INSERT INTO chapter_chunks (chapter_id, idx, data) VALUES ($1, $2, decode($3, 'base64'))
     ON CONFLICT (chapter_id, idx) DO UPDATE SET data = EXCLUDED.data`,
    [id, idx, bytes.toString("base64")],
  );
  return json({ ok: true });
});
