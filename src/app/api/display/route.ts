import { getDisplayBook } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Which PDF the projected screen should be showing. */
export async function GET() {
  const book = await getDisplayBook();
  return Response.json({ pdfId: book?.pdf_id ?? null }, { headers: { "Cache-Control": "no-store" } });
}
