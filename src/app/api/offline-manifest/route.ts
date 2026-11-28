import { listBooks, query } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Everything the kiosk needs to save for offline use: page URLs and every PDF slice. */
export async function GET() {
  const [books, chapters] = await Promise.all([
    listBooks({ onlyWithChapters: true }),
    query<{ id: string; chunk_count: number }>(`SELECT id, chunk_count FROM chapters WHERE status = 'ready' ORDER BY number`),
  ]);
  const pages = ["/", ...books.map((b) => `/book/${b.id}`), ...chapters.map((c) => `/read/${c.id}`)];
  const chunks = chapters.flatMap((c) => Array.from({ length: c.chunk_count }, (_, i) => `/api/chapters/${c.id}/chunks/${i}`));
  return Response.json({ pages, chunks }, { headers: { "Cache-Control": "no-store" } });
}
