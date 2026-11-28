import { notFound } from "next/navigation";
import { getBook, listBooks, listChapters } from "@/lib/db";
import BookView from "@/components/BookView";

export const dynamic = "force-dynamic";

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [book, chapters, books] = await Promise.all([getBook(id), listChapters(id), listBooks({ onlyWithChapters: true })]);
  if (!book) notFound();
  return <BookView book={book} chapters={chapters} showLibraryLink={books.length > 1} />;
}
