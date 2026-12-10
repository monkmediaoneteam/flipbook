import { notFound } from "next/navigation";
import { getBook, getChapter } from "@/lib/db";
import Reader from "@/components/Reader";

export const dynamic = "force-dynamic";

/** Admin preview of any book, exactly as the projected screen shows it (protected in proxy.ts). */
export default async function ReadPage({ params }: { params: Promise<{ id: string }> }) {
  const pdf = await getChapter((await params).id);
  if (!pdf || pdf.status !== "ready") notFound();
  const book = await getBook(pdf.book_id);

  return (
    <Reader
      key={pdf.id}
      pdfInfo={{
        id: pdf.id,
        pageCount: pdf.page_count,
        pageWidth: pdf.page_width,
        pageHeight: pdf.page_height,
        chunkCount: pdf.chunk_count,
      }}
      title={book?.title ?? pdf.title}
    />
  );
}
