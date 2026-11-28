import Link from "next/link";
import type { Book, Chapter } from "@/lib/db";
import BrandMark from "./BrandMark";
import BookCover from "./BookCover";
import OfflineBadge from "./OfflineBadge";
import StatRow from "./StatRow";


/** Chapter picker for one book (also the home screen when the library has a single book). */
export default function BookView({ book, chapters, showLibraryLink }: { book: Book; chapters: Chapter[]; showLibraryLink: boolean }) {
  return (
    <main className="screen book-screen">
      <aside className="book-aside">
        <BrandMark />
        {showLibraryLink && (
          <Link href="/" className="btn btn-secondary">
            <span aria-hidden>←</span> Library
          </Link>
        )}
        <div className="book-3d book-aside-cover">
          <BookCover book={book} />
        </div>
        <h1 className="book-title">{book.title}</h1>
        {book.subtitle && <p className="book-subtitle">{book.subtitle}</p>}
        <StatRow
          stats={[
            { value: book.chapter_count, label: "પ્રકરણો · Chapters" },
            { value: book.page_total, label: "પાનાં · Pages" },
          ]}
        />
      </aside>

      <section className="book-main">
        <div className="section-head">
          <h2 className="display-md">પ્રકરણ પસંદ કરો · Choose a chapter</h2>
        </div>
        <div className="chapter-grid" aria-label="Chapters">
          {chapters.length === 0 && <p className="lead">No chapters have been uploaded for this book yet.</p>}
          {chapters.map((ch, i) => (
            <Link key={ch.id} href={`/read/${ch.id}`} className="chapter-card" style={{ animationDelay: `${i * 70}ms` }}>
              <div className="chapter-thumb" style={{ aspectRatio: `${ch.page_width} / ${ch.page_height}` }}>
                {ch.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={ch.thumbnail} alt="" draggable={false} />
                ) : (
                  <span className="chapter-thumb-num">{ch.number}</span>
                )}
              </div>
              <div className="chapter-info">
                <span className="chapter-num">પ્રકરણ {ch.number}</span>
                <span className="chapter-title">{ch.title}</span>
                <span className="chapter-pages">{ch.page_count} pages</span>
                <span className="text-link">વાંચો · Read →</span>
              </div>
            </Link>
          ))}
        </div>
      </section>
      <OfflineBadge />
    </main>
  );
}
