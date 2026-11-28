import { CHUNK_SIZE, isUuid, listChapters, query } from "@/lib/db";
import { adminRoute, error, json } from "@/lib/api";
import { cleanCover, cleanText } from "@/lib/validate";

const MAX_FILE_SIZE = 500 * 1024 * 1024;

export const GET = adminRoute(async (req) => {
  const bookId = new URL(req.url).searchParams.get("bookId");
  if (!isUuid(bookId)) return error("bookId is required");
  return json({ chapters: await listChapters(bookId, { includeUploading: true }), chunkSize: CHUNK_SIZE });
});

/** Step 1 of an upload: register the chapter; the PDF bytes follow chunk by chunk. */
export const POST = adminRoute(async (req) => {
  const body = await req.json();
  if (!isUuid(body.bookId)) return error("bookId is required");
  const title = cleanText(body.title, 200);
  if (!title) return error("Title is required");
  const size = Number(body.fileSize);
  if (!Number.isInteger(size) || size <= 0 || size > MAX_FILE_SIZE) return error("Invalid file size (max 500 MB)");
  const pageCount = Number(body.pageCount);
  if (!Number.isInteger(pageCount) || pageCount <= 0) return error("Invalid page count");
  const pageWidth = Number(body.pageWidth) > 0 ? Number(body.pageWidth) : 595;
  const pageHeight = Number(body.pageHeight) > 0 ? Number(body.pageHeight) : 842;
  const number = Number.isInteger(body.number) ? body.number : null;

  const [chapter] = await query<{ id: string; chunk_count: number }>(
    `INSERT INTO chapters (book_id, number, title, page_count, page_width, page_height, file_size, chunk_count, thumbnail)
     VALUES ($1, COALESCE($2, (SELECT COALESCE(max(number), 0) + 1 FROM chapters WHERE book_id = $1)),
             $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, chunk_count`,
    [body.bookId, number, title, pageCount, pageWidth, pageHeight, size, Math.ceil(size / CHUNK_SIZE), cleanCover(body.thumbnail, 400_000)],
  );
  return json({ chapter, chunkSize: CHUNK_SIZE }, 201);
});
