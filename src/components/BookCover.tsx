import type { Book } from "@/lib/db";

// Flat cloth colours from the design palette (no gradients between brand colours).
const CLOTH = [
  { bg: "#1A6098", ink: "#ffffff" },
  { bg: "#C94C25", ink: "#ffffff" },
  { bg: "#F6B000", ink: "#0F1D40" },
  { bg: "#232C78", ink: "#ffffff" },
];

export function clothFor(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CLOTH[h % CLOTH.length];
}

/** A portrait book cover: the uploaded cover image, or a generated flat-colour cover. */
export default function BookCover({ book }: { book: Pick<Book, "id" | "title" | "subtitle" | "cover"> }) {
  if (book.cover) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="cover-img" src={book.cover} alt={book.title} draggable={false} />;
  }
  const cloth = clothFor(book.id);
  return (
    <div className="cover-generated" style={{ background: cloth.bg, color: cloth.ink }}>
      <span className="cover-title">{book.title}</span>
      {book.subtitle && <span className="cover-subtitle">{book.subtitle}</span>}
    </div>
  );
}
