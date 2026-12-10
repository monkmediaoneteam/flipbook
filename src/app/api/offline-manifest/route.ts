import { getChapter, getDisplayBook } from "@/lib/db";

export const dynamic = "force-dynamic";

/** What the projected screen saves for offline use: its page and the chosen book's PDF slices. */
export async function GET() {
  const book = await getDisplayBook();
  const pdf = book?.pdf_id ? await getChapter(book.pdf_id) : null;
  const chunks = pdf ? Array.from({ length: pdf.chunk_count }, (_, i) => `/api/chapters/${pdf.id}/chunks/${i}`) : [];
  return Response.json({ pages: ["/"], chunks }, { headers: { "Cache-Control": "no-store" } });
}
