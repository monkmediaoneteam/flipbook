import { notFound } from "next/navigation";
import { getBook, getChapter, listChapters } from "@/lib/db";
import Reader from "@/components/Reader";

export const dynamic = "force-dynamic";

export default async function ReadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chapter = await getChapter(id);
  if (!chapter || chapter.status !== "ready") notFound();
  const [book, siblings] = await Promise.all([getBook(chapter.book_id), listChapters(chapter.book_id)]);
  const pos = siblings.findIndex((c) => c.id === chapter.id);

  return (
    <Reader
      key={chapter.id}
      chapter={{
        id: chapter.id,
        title: chapter.title,
        number: chapter.number,
        pageCount: chapter.page_count,
        pageWidth: chapter.page_width,
        pageHeight: chapter.page_height,
        chunkCount: chapter.chunk_count,
      }}
      book={{ id: chapter.book_id, title: book?.title ?? "" }}
      prev={pos > 0 ? { id: siblings[pos - 1].id, title: siblings[pos - 1].title } : null}
      next={pos >= 0 && pos < siblings.length - 1 ? { id: siblings[pos + 1].id, title: siblings[pos + 1].title } : null}
    />
  );
}
