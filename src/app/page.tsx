import Link from "next/link";
import { listBooks, listChapters, type Book } from "@/lib/db";
import BookView from "@/components/BookView";
import OfflineBadge from "@/components/OfflineBadge";
import BookCover from "@/components/BookCover";
import SetupNotice from "@/components/SetupNotice";
import StatRow from "@/components/StatRow";
import BrandMark from "@/components/BrandMark";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  let books: Book[];
  try {
    books = await listBooks({ onlyWithChapters: true });
  } catch (err) {
    console.error(err);
    return <SetupNotice message="The library is not available right now. Please check the database connection." />;
  }

  if (books.length === 0) {
    return <SetupNotice message="No books yet. Upload chapters from the admin panel (/admin)." />;
  }
  // With a single book there is nothing to choose: show its chapters right here (rendered in
  // place rather than redirected, so the offline copy of "/" works on its own).
  if (books.length === 1) {
    return <BookView book={books[0]} chapters={await listChapters(books[0].id)} showLibraryLink={false} />;
  }

  const chapters = books.reduce((n, b) => n + b.chapter_count, 0);
  const pages = books.reduce((n, b) => n + b.page_total, 0);

  return (
    <main className="screen library">
      <header className="hero">
        <BrandMark />
        <h1 className="hero-title">
          ડિજિટલ પુસ્તકાલય
        </h1>
        <p className="lead">પુસ્તક પસંદ કરો અને વાંચવાનું શરૂ કરો · Touch a book to start reading</p>
        <StatRow
          stats={[
            { value: books.length, label: "પુસ્તકો · Books" },
            { value: chapters, label: "પ્રકરણો · Chapters" },
            { value: pages, label: "પાનાં · Pages" },
          ]}
        />
      </header>

      <section className="shelf" aria-label="Books">
        {books.map((book, i) => (
          <Link
            key={book.id}
            href={`/book/${book.id}`}
            className="shelf-book"
            prefetch
            style={{ animationDelay: `${i * 0.6}s` }}
          >
            <div className="book-3d">
              <BookCover book={book} />
            </div>
            <div className="shelf-caption">
              <span className="shelf-title">{book.title}</span>
              <span className="shelf-meta">
                {book.chapter_count} chapters · {book.page_total} pages
              </span>
            </div>
          </Link>
        ))}
      </section>
      <OfflineBadge />
    </main>
  );
}
