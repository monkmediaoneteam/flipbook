import { getChapter, getDisplayBook } from "@/lib/db";
import DisplayWatcher from "@/components/DisplayWatcher";
import Reader from "@/components/Reader";
import SetupNotice from "@/components/SetupNotice";

export const dynamic = "force-dynamic";

/** The projected screen: the one book the admin has chosen. */
export default async function DisplayPage() {
  let book, pdf;
  try {
    book = await getDisplayBook();
    pdf = book?.pdf_id ? await getChapter(book.pdf_id) : null;
  } catch (err) {
    console.error(err);
    return (
      <>
        <SetupNotice message="The library is not available right now. Please check the database connection." />
        <DisplayWatcher current={null} />
      </>
    );
  }

  return (
    <>
      {book && pdf ? (
        <Reader
          key={pdf.id}
          pdfInfo={{
            id: pdf.id,
            pageCount: pdf.page_count,
            pageWidth: pdf.page_width,
            pageHeight: pdf.page_height,
            chunkCount: pdf.chunk_count,
          }}
          title={book.title}
        />
      ) : (
        <SetupNotice message="No books yet. Add a PDF from the admin panel (/admin)." />
      )}
      <DisplayWatcher current={pdf?.id ?? null} />
    </>
  );
}
