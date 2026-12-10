import { revalidatePath } from "next/cache";
import { getBook, isUuid, setDisplayBook } from "@/lib/db";
import { adminRoute, error, json } from "@/lib/api";

export const PUT = adminRoute(async (req) => {
  const { bookId } = await req.json();
  const book = isUuid(bookId) ? await getBook(bookId) : null;
  if (!book?.pdf_id) return error("That book cannot be shown. Check that its PDF finished uploading.", 404);
  await setDisplayBook(book.id);
  revalidatePath("/", "layout");
  return json({ ok: true });
});
