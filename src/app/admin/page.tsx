"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { imageUrlToDataUrl, inspectPdf, openPdf, renderPageToUrl } from "@/lib/pdf-client";
import BrandMark from "@/components/BrandMark";
import type { Book } from "@/lib/db";

type PdfDetails = { pageCount: number; pageWidth: number; pageHeight: number; thumbnail: string; cover: string };
type Draft = {
  key: string;
  file: File;
  title: string;
  state: "reading" | "ready" | "uploading" | "error";
  details?: PdfDetails;
  progress: number;
  message?: string;
};

async function api<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    window.location.href = "/admin/login";
    throw new Error("Signed out");
  }
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}
const jsonBody = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const isPdf = (file: File) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
const titleFromFile = (name: string) => name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();

function formatSize(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

/** Page size, page count and the first page as the book's cover, all worked out from the PDF. */
async function readPdf(file: File): Promise<PdfDetails> {
  const details = await inspectPdf(file);
  const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
  try {
    const url = await renderPageToUrl(pdf, 1, 900);
    const cover = await imageUrlToDataUrl(url, 900, 0.85);
    URL.revokeObjectURL(url);
    return { ...details, cover };
  } finally {
    pdf.loadingTask.destroy();
  }
}

async function pictureToCover(file: File) {
  const url = URL.createObjectURL(file);
  try {
    return await imageUrlToDataUrl(url, 900, 0.85);
  } catch {
    throw new Error("This picture could not be opened. Try a JPG or PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Creates the book and stores its PDF. A failed upload removes the half-made book. */
async function publishBook(draft: Draft, onProgress: (fraction: number) => void) {
  const { cover, ...info } = draft.details!;
  let bookId: string | null = null;
  try {
    const { book } = await api<{ book: { id: string } }>("/api/admin/books", jsonBody("POST", { title: draft.title, cover }));
    bookId = book.id;
    const { chapter, chunkSize } = await api<{ chapter: { id: string; chunk_count: number }; chunkSize: number }>(
      "/api/admin/chapters",
      jsonBody("POST", { bookId, title: draft.title, number: 1, fileSize: draft.file.size, ...info }),
    );
    for (let i = 0; i < chapter.chunk_count; i++) {
      const slice = draft.file.slice(i * chunkSize, (i + 1) * chunkSize);
      for (let attempt = 1; ; attempt++) {
        try {
          await api(`/api/admin/chapters/${chapter.id}/chunks/${i}`, {
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream" },
            body: slice,
          });
          break;
        } catch (e) {
          if (attempt >= 3) throw e;
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
      }
      onProgress((i + 1) / chapter.chunk_count);
    }
    await api(`/api/admin/chapters/${chapter.id}/complete`, { method: "POST" });
  } catch (e) {
    if (bookId) await fetch(`/api/admin/books/${bookId}`, { method: "DELETE" }).catch(() => {});
    throw e;
  }
}

export default function AdminPage() {
  const router = useRouter();
  const [books, setBooks] = useState<Book[] | null>(null);
  const [displayId, setDisplayId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const queue = useRef(Promise.resolve()); // PDFs are read one at a time to spare memory

  const loadBooks = useCallback(async () => {
    try {
      const data = await api<{ books: Book[]; displayId: string | null }>("/api/admin/books");
      setBooks(data.books);
      setDisplayId(data.displayId);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);

  const updateDraft = (key: string, patch: Partial<Draft>) =>
    setDrafts((cur) => cur.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  function addFiles(files: FileList) {
    const all = Array.from(files);
    const pdfs = all.filter(isPdf);
    setNotice(null);
    setError(pdfs.length < all.length ? "Only PDF files can be added as books." : null);
    for (const file of pdfs) {
      const key = `${file.name}-${file.size}-${Math.random()}`;
      setDrafts((cur) => [...cur, { key, file, title: titleFromFile(file.name), state: "reading", progress: 0 }]);
      queue.current = queue.current.then(async () => {
        try {
          updateDraft(key, { details: await readPdf(file), state: "ready" });
        } catch (e) {
          console.warn("Could not read PDF", e); // the draft shows the message
          updateDraft(key, { state: "error", message: "This PDF could not be opened. It may be damaged or password protected." });
        }
      });
    }
  }

  const publishable = drafts.filter((d) => d.details && d.title.trim() && (d.state === "ready" || d.state === "error"));

  async function publishAll() {
    setPublishing(true);
    setError(null);
    let published = 0;
    for (const draft of publishable) {
      updateDraft(draft.key, { state: "uploading", progress: 0, message: undefined });
      try {
        await publishBook(draft, (progress) => updateDraft(draft.key, { progress }));
        setDrafts((cur) => cur.filter((d) => d.key !== draft.key));
        published++;
      } catch (e) {
        updateDraft(draft.key, { state: "error", message: (e as Error).message });
      }
    }
    await loadBooks();
    setPublishing(false);
    if (published) setNotice(`${published} ${published === 1 ? "book is" : "books are"} now in the library.`);
  }

  async function signOut() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.replace("/admin/login");
  }

  return (
    <main className="admin">
      <header className="admin-header">
        <div className="admin-brand">
          <BrandMark height="44px" />
          <h1>
            Digital Library <span className="eyebrow-tag">Admin</span>
          </h1>
        </div>
        <div className="admin-actions">
          <Link href="/" className="btn btn-secondary" target="_blank">
            Open screen ↗
          </Link>
          <button className="btn btn-secondary" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      <div className="admin-body">
        {error && (
          <p className="admin-error" role="alert">
            {error}{" "}
            <button onClick={() => setError(null)} aria-label="Dismiss">
              ×
            </button>
          </p>
        )}
        {notice && (
          <p className="admin-notice" role="status">
            {notice}
          </p>
        )}

        <section className="admin-card">
          <h2>Add books</h2>
          <DropZone onFiles={addFiles} disabled={publishing} />
          {drafts.length > 0 && (
            <>
              <ul className="draft-list">
                {drafts.map((d) => (
                  <li key={d.key} className="draft">
                    <div className="draft-cover">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {d.details ? <img src={d.details.cover} alt="Cover from the first page" /> : <span />}
                    </div>
                    <div className="draft-info">
                      <label>
                        Book title
                        <input value={d.title} disabled={d.state === "uploading"} onChange={(e) => updateDraft(d.key, { title: e.target.value })} />
                      </label>
                      <p className="muted">
                        {d.details ? `${d.details.pageCount} pages · ` : ""}
                        {formatSize(d.file.size)} · {d.file.name}
                      </p>
                      {d.state === "reading" && <p role="status">Reading the PDF…</p>}
                      {d.state === "uploading" && (
                        <div className="bar" role="progressbar" aria-valuenow={Math.round(d.progress * 100)}>
                          <div style={{ width: `${Math.round(d.progress * 100)}%` }} />
                        </div>
                      )}
                      {d.message && (
                        <p className="admin-error-inline" role="alert">
                          {d.message}
                        </p>
                      )}
                    </div>
                    {!publishing && (
                      <button className="link" onClick={() => setDrafts((cur) => cur.filter((x) => x.key !== d.key))}>
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <button className="btn" onClick={publishAll} disabled={publishing || !publishable.length}>
                {publishing ? "Publishing…" : publishable.length > 1 ? `Publish ${publishable.length} books` : "Publish book"}
              </button>
            </>
          )}
        </section>

        <section className="admin-card">
          <h2>Your books{books?.length ? ` (${books.length})` : ""}</h2>
          <p className="muted section-hint">The projected screen shows one book. A change appears there within a few seconds.</p>
          {books === null ? (
            <p className="muted">Loading…</p>
          ) : books.length === 0 ? (
            <p className="muted">No books yet. Add a PDF above.</p>
          ) : (
            <ul className="book-grid">
              {books.map((book) => (
                <BookCard key={`${book.id}-${book.title}`} book={book} onScreen={book.id === displayId} onChanged={loadBooks} onError={setError} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function DropZone({ onFiles, disabled }: { onFiles(files: FileList): void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={`dropzone ${over ? "over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) onFiles(e.dataTransfer.files);
      }}
    >
      <button type="button" className="btn" disabled={disabled} onClick={() => input.current?.click()}>
        Choose PDF books
      </button>
      <p className="muted">or drop them here. One PDF is one book, and its first page becomes the cover.</p>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

type BookCardProps = { book: Book; onScreen: boolean; onChanged(): void; onError(msg: string): void };

function BookCard({ book, onScreen, onChanged, onError }: BookCardProps) {
  const [title, setTitle] = useState(book.title);
  const cover = useRef<HTMLInputElement>(null);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      onChanged();
    } catch (e) {
      onError((e as Error).message);
    }
  }

  const changed = title.trim() !== book.title && title.trim() !== "";

  return (
    <li className="book-card">
      <div className="book-card-cover">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {book.cover ? <img src={book.cover} alt="" /> : <span className="muted">No cover</span>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) run(() => api(`/api/admin/books/${book.id}`, jsonBody("PATCH", { title })));
        }}
      >
        <input aria-label="Book title" value={title} onChange={(e) => setTitle(e.target.value)} />
        {changed && <button className="btn">Save title</button>}
      </form>
      <p className="muted">{book.pdf_id ? `${book.page_total} pages · ${formatSize(book.file_size)}` : "No PDF. Delete this and add the book again."}</p>
      {book.pdf_id &&
        (onScreen ? (
          <p className="on-screen">✓ On screen now</p>
        ) : (
          <button className="btn" onClick={() => run(() => api("/api/admin/display", jsonBody("PUT", { bookId: book.id })))}>
            Show on screen
          </button>
        ))}
      <div className="book-card-actions">
        {book.pdf_id && (
          <Link className="link" href={`/read/${book.pdf_id}`} target="_blank">
            Preview
          </Link>
        )}
        <button className="link" onClick={() => cover.current?.click()}>
          Change cover
        </button>
        <button
          className="link danger"
          onClick={() => {
            if (confirm(`Delete "${book.title}"? This cannot be undone.`)) run(() => api(`/api/admin/books/${book.id}`, { method: "DELETE" }));
          }}
        >
          Delete
        </button>
        <input
          ref={cover}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (!file.type.startsWith("image/")) return onError("A cover must be a picture (JPG, PNG or WebP).");
            run(async () => api(`/api/admin/books/${book.id}`, jsonBody("PATCH", { cover: await pictureToCover(file) })));
          }}
        />
      </div>
    </li>
  );
}
