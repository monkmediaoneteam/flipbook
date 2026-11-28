import { isUuid, query } from "@/lib/db";

type Ctx = { params: Promise<{ id: string; index: string }> };

/**
 * Serves one binary slice of a chapter PDF. The reader downloads all slices and joins them.
 * A chapter's bytes never change (re-uploading creates a new chapter id), so slices are cached
 * aggressively by the browser and Vercel's CDN, keeping Neon reads to a minimum.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const { id, index } = await params;
  const idx = Number(index);
  if (!isUuid(id) || !Number.isInteger(idx) || idx < 0) return new Response("Not found", { status: 404 });

  const rows = await query<{ b64: string }>(
    `SELECT encode(k.data, 'base64') AS b64
       FROM chapter_chunks k JOIN chapters c ON c.id = k.chapter_id
      WHERE k.chapter_id = $1 AND k.idx = $2 AND c.status = 'ready'`,
    [id, idx],
  );
  if (!rows.length) return new Response("Not found", { status: 404 });

  const bytes = Buffer.from(rows[0].b64, "base64");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
    },
  });
}
