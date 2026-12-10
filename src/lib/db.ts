import "server-only";
import { neon, neonConfig, type NeonQueryFunction } from "@neondatabase/serverless";

/**
 * PDFs are stored in Neon as fixed-size binary chunks (see chapter_chunks).
 * Vercel functions cap request/response bodies at 4.5 MB, so every chunk must stay
 * well under that limit both when uploaded and when served to the reader.
 */
export const CHUNK_SIZE = 3 * 1024 * 1024;

let client: NeonQueryFunction<false, false> | null = null;

function getClient() {
  if (!client) {
    const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Connect a Neon database (see README).");
    // Local development against a Neon HTTP proxy (e.g. local-neon-http-proxy in Docker).
    if (process.env.NEON_FETCH_ENDPOINT) neonConfig.fetchEndpoint = process.env.NEON_FETCH_ENDPOINT;
    client = neon(url);
  }
  return client;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS books (
     id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     title       text NOT NULL,
     subtitle    text NOT NULL DEFAULT '',
     cover       text,
     sort_order  integer NOT NULL DEFAULT 0,
     created_at  timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS chapters (
     id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     book_id      uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
     number       integer NOT NULL DEFAULT 1,
     title        text NOT NULL,
     page_count   integer NOT NULL DEFAULT 0,
     page_width   real NOT NULL DEFAULT 595,
     page_height  real NOT NULL DEFAULT 842,
     file_size    bigint NOT NULL,
     chunk_count  integer NOT NULL,
     thumbnail    text,
     status       text NOT NULL DEFAULT 'uploading',
     created_at   timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS chapters_book_idx ON chapters (book_id, number)`,
  `CREATE TABLE IF NOT EXISTS settings (
     key    text PRIMARY KEY,
     value  text NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
     client        text NOT NULL,
     attempted_at  timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS chapter_chunks (
     chapter_id  uuid NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
     idx         integer NOT NULL,
     data        bytea NOT NULL,
     PRIMARY KEY (chapter_id, idx)
   )`,
];

let schemaReady: Promise<void> | null = null;

/** Creates the tables on first use (idempotent), so a fresh Neon database needs no manual setup. */
export function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      const sql = getClient();
      for (const stmt of SCHEMA) await sql.query(stmt);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  return (await getClient().query(text, params)) as T[];
}

export type Book = {
  id: string;
  title: string;
  subtitle: string;
  cover: string | null;
  sort_order: number;
  /** The book's PDF (a row in `chapters`), or null if no upload has completed. */
  pdf_id: string | null;
  page_total: number;
  page_width: number;
  page_height: number;
  file_size: number;
};

export type Chapter = {
  id: string;
  book_id: string;
  number: number;
  title: string;
  page_count: number;
  page_width: number;
  page_height: number;
  file_size: number;
  chunk_count: number;
  thumbnail: string | null;
  status: "uploading" | "ready";
};

const CHAPTER_COLS = `id, book_id, number, title, page_count, page_width, page_height,
  file_size::float8 AS file_size, chunk_count, thumbnail, status`;

// One book is one PDF. It is stored as the book's first chapter row; the cover is the PDF's
// first page unless an admin has chosen a different picture.
const BOOK_SELECT = `
  SELECT b.id, b.title, b.subtitle, COALESCE(b.cover, p.thumbnail) AS cover, b.sort_order,
         p.id AS pdf_id, COALESCE(p.page_count, 0) AS page_total,
         COALESCE(p.page_width, 595) AS page_width, COALESCE(p.page_height, 842) AS page_height,
         COALESCE(p.file_size, 0)::float8 AS file_size
    FROM books b
    LEFT JOIN LATERAL (
      SELECT id, page_count, page_width, page_height, file_size, thumbnail FROM chapters
       WHERE book_id = b.id AND status = 'ready'
       ORDER BY number, created_at LIMIT 1
    ) p ON true`;

export async function listBooks(opts: { readableOnly?: boolean } = {}) {
  return query<Book>(`${BOOK_SELECT} ${opts.readableOnly ? "WHERE p.id IS NOT NULL" : ""} ORDER BY b.sort_order, b.created_at`);
}

export async function getBook(id: string) {
  if (!isUuid(id)) return null;
  const rows = await query<Book>(`${BOOK_SELECT} WHERE b.id = $1`, [id]);
  return rows[0] ?? null;
}

/** The book on the projected screen: the admin's choice, else the first readable book. */
export async function getDisplayBook() {
  const books = await listBooks({ readableOnly: true });
  const [chosen] = await query<{ value: string }>(`SELECT value FROM settings WHERE key = 'display_book'`);
  return books.find((b) => b.id === chosen?.value) ?? books[0] ?? null;
}

export async function setDisplayBook(bookId: string) {
  await query(
    `INSERT INTO settings (key, value) VALUES ('display_book', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [bookId],
  );
}

export async function listChapters(bookId: string, opts: { includeUploading?: boolean } = {}) {
  if (!isUuid(bookId)) return [];
  return query<Chapter>(
    `SELECT ${CHAPTER_COLS} FROM chapters
      WHERE book_id = $1 ${opts.includeUploading ? "" : "AND status = 'ready'"}
      ORDER BY number, created_at`,
    [bookId],
  );
}

export async function getChapter(id: string) {
  if (!isUuid(id)) return null;
  const rows = await query<Chapter>(`SELECT ${CHAPTER_COLS} FROM chapters WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
