"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { imageUrlToDataUrl, inspectPdf } from "@/lib/pdf-client";
import BrandMark from "@/components/BrandMark";

type Book = { id: string; title: string; subtitle: string; cover: string | null; chapter_count: number };
type Chapter = {
  id: string;
  number: number;
  title: string;
  page_count: number;
  file_size: number;
  chunk_count: number;
  thumbnail: string | null;
  status: "uploading" | "ready";
};
type Pending = {
  key: string;
  file: File;
  title: string;
  number: number;
  state: "queued" | "reading" | "uploading" | "done" | "error";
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

function formatSize(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

async function fileToCover(file: File) {
  const url = URL.createObjectURL(file);
  try {
    return await imageUrlToDataUrl(url, 900, 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function AdminPage() {
  const router = useRouter();
  const [books, setBooks] = useState<Book[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [uploading, setUploading] = useState(false);

  const selected = books.find((b) => b.id === selectedId) ?? null;

  const loadBooks = useCallback(async () => {
    try {
      const { books } = await api<{ books: Book[] }>("/api/admin/books");
      setBooks(books);
      setSelectedId((cur) => (cur && books.some((b) => b.id === cur) ? cur : books[0]?.id ?? null));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const loadChapters = useCallback(async (bookId: string) => {
    try {
      const { chapters } = await api<{ chapters: Chapter[] }>(`/api/admin/chapters?bookId=${bookId}`);
      setChapters(chapters);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);

  useEffect(() => {
    setPending([]);
    if (selectedId) loadChapters(selectedId);
    else setChapters([]);
  }, [selectedId, loadChapters]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function signOut() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.replace("/admin/login");
  }

  // ---------- chapter uploads ----------
  function addFiles(files: FileList | File[]) {
    const pdfs = Array.from(files).filter((f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
    if (!pdfs.length) return;
    pdfs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    setPending((cur) => {
      let next = Math.max(0, ...chapters.map((c) => c.number), ...cur.map((p) => p.number)) + 1;
      return [
        ...cur,
        ...pdfs.map((file) => ({
          key: `${file.name}-${file.size}-${Math.random()}`,
          file,
          title: file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim(),
          number: next++,
          state: "queued" as const,
          progress: 0,
        })),
      ];
    });
  }

  const updatePending = (key: string, patch: Partial<Pending>) =>
    setPending((cur) => cur.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  async function uploadOne(item: Pending, bookId: string) {
    let chapterId: string | null = null;
    try {
      updatePending(item.key, { state: "reading", message: undefined });
      const info = await inspectPdf(item.file);

      updatePending(item.key, { state: "uploading", progress: 0 });
      const { chapter, chunkSize } = await api<{ chapter: { id: string; chunk_count: number }; chunkSize: number }>(
        "/api/admin/chapters",
        jsonBody("POST", {
          bookId,
          title: item.title,
          number: item.number,
          fileSize: item.file.size,
          ...info,
        }),
      );
      chapterId = chapter.id;

      for (let i = 0; i < chapter.chunk_count; i++) {
        const slice = item.file.slice(i * chunkSize, (i + 1) * chunkSize);
        let attempt = 0;
        for (;;) {
          try {
            await api(`/api/admin/chapters/${chapter.id}/chunks/${i}`, {
              method: "PUT",
              headers: { "Content-Type": "application/octet-stream" },
              body: slice,
            });
            break;
          } catch (e) {
            if (++attempt >= 3) throw e;
            await new Promise((r) => setTimeout(r, 1000 * attempt));
          }
        }
        updatePending(item.key, { progress: (i + 1) / chapter.chunk_count });
      }
      await api(`/api/admin/chapters/${chapter.id}/complete`, { method: "POST" });
      updatePending(item.key, { state: "done", progress: 1 });
    } catch (e) {
      if (chapterId) await fetch(`/api/admin/chapters/${chapterId}`, { method: "DELETE" }).catch(() => {});
      updatePending(item.key, { state: "error", message: (e as Error).message });
    }
  }

  async function uploadAll() {
    if (!selectedId) return;
    setUploading(true);
    for (const item of pending.filter((p) => p.state === "queued" || p.state === "error")) {
      await uploadOne(item, selectedId);
    }
    setUploading(false);
    await Promise.all([loadChapters(selectedId), loadBooks()]);
    setPending((cur) => cur.filter((p) => p.state !== "done"));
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
            Open kiosk ↗
          </Link>
          <button className="btn btn-secondary" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      {error && (
        <p className="admin-error" role="alert">
          {error} <button onClick={() => setError(null)}>×</button>
        </p>
      )}

      <div className="admin-columns">
        <aside className="admin-card">
          <h2>Books</h2>
          <ul className="book-list">
            {books.map((b) => (
              <li key={b.id}>
                <button className={b.id === selectedId ? "active" : ""} onClick={() => setSelectedId(b.id)}>
                  <span>{b.title}</span>
                  <small>{b.chapter_count} chapters</small>
                </button>
              </li>
            ))}
            {!books.length && <li className="muted">No books yet — create one below.</li>}
          </ul>
          <NewBookForm onCreate={(id) => run(async () => { await loadBooks(); setSelectedId(id); })} onError={setError} />
        </aside>

        <section className="admin-main">
          {selected ? (
            <>
              <BookEditor
                key={selected.id}
                book={selected}
                onSaved={() => run(loadBooks)}
                onDeleted={() => run(async () => { setSelectedId(null); await loadBooks(); })}
                onError={setError}
              />

              <div className="admin-card">
                <h2>Upload chapters</h2>
                <DropZone onFiles={addFiles} disabled={uploading} />
                {pending.length > 0 && (
                  <>
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>No.</th>
                          <th>Chapter title</th>
                          <th>File</th>
                          <th>Status</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {pending.map((p) => (
                          <tr key={p.key}>
                            <td>
                              <input
                                type="number"
                                className="num-input"
                                value={p.number}
                                disabled={p.state !== "queued" && p.state !== "error"}
                                onChange={(e) => updatePending(p.key, { number: Number(e.target.value) })}
                              />
                            </td>
                            <td>
                              <input
                                value={p.title}
                                disabled={p.state !== "queued" && p.state !== "error"}
                                onChange={(e) => updatePending(p.key, { title: e.target.value })}
                              />
                            </td>
                            <td className="muted">
                              {p.file.name} · {formatSize(p.file.size)}
                            </td>
                            <td>
                              {p.state === "uploading" ? (
                                <div className="bar"><div style={{ width: `${Math.round(p.progress * 100)}%` }} /></div>
                              ) : p.state === "error" ? (
                                <span className="admin-error-inline">{p.message}</span>
                              ) : p.state === "reading" ? (
                                "Reading PDF…"
                              ) : p.state === "done" ? (
                                "✓ Uploaded"
                              ) : (
                                "Ready"
                              )}
                            </td>
                            <td>
                              {(p.state === "queued" || p.state === "error") && !uploading && (
                                <button className="link" onClick={() => setPending((cur) => cur.filter((x) => x.key !== p.key))}>
                                  Remove
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <button
                      className="btn"
                      onClick={uploadAll}
                      disabled={uploading || !pending.some((p) => p.state === "queued" || p.state === "error")}
                    >
                      {uploading ? "Uploading…" : `Upload ${pending.filter((p) => p.state === "queued" || p.state === "error").length} chapter(s)`}
                    </button>
                  </>
                )}
              </div>

              <div className="admin-card">
                <h2>Chapters</h2>
                {chapters.length === 0 ? (
                  <p className="muted">No chapters uploaded yet.</p>
                ) : (
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>No.</th>
                        <th />
                        <th>Title</th>
                        <th>Pages</th>
                        <th>Size</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {chapters.map((c) => (
                        <ChapterRow
                          key={c.id}
                          chapter={c}
                          onChanged={() => run(() => loadChapters(selected.id))}
                          onDeleted={() => run(async () => { await loadChapters(selected.id); await loadBooks(); })}
                          onError={setError}
                        />
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          ) : (
            <div className="admin-card">
              <p className="muted">Create a book to start uploading chapters.</p>
            </div>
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
      onClick={() => !disabled && input.current?.click()}
    >
      <p>
        <strong>Drop chapter PDFs here</strong> or click to choose files.
      </p>
      <p className="muted">One PDF per chapter. Select several at once — they are numbered in file-name order.</p>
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

function NewBookForm({ onCreate, onError }: { onCreate(id: string): void; onError(msg: string): void }) {
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [cover, setCover] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { book } = await api<{ book: { id: string } }>(
        "/api/admin/books",
        jsonBody("POST", { title, subtitle, cover: cover ? await fileToCover(cover) : null }),
      );
      setTitle("");
      setSubtitle("");
      setCover(null);
      (e.target as HTMLFormElement).reset();
      onCreate(book.id);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <h3>New book</h3>
      <input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      <input placeholder="Subtitle (optional)" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
      <label className="muted">
        Cover image (optional, portrait)
        <input type="file" accept="image/*" onChange={(e) => setCover(e.target.files?.[0] ?? null)} />
      </label>
      <button className="btn" disabled={busy}>
        {busy ? "Creating…" : "Create book"}
      </button>
    </form>
  );
}

function BookEditor({
  book,
  onSaved,
  onDeleted,
  onError,
}: {
  book: Book;
  onSaved(): void;
  onDeleted(): void;
  onError(msg: string): void;
}) {
  const [title, setTitle] = useState(book.title);
  const [subtitle, setSubtitle] = useState(book.subtitle);
  const [busy, setBusy] = useState(false);

  async function save(patch: Record<string, unknown>) {
    setBusy(true);
    try {
      await api(`/api/admin/books/${book.id}`, jsonBody("PATCH", patch));
      onSaved();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Delete "${book.title}" and all of its chapters? This cannot be undone.`)) return;
    try {
      await api(`/api/admin/books/${book.id}`, { method: "DELETE" });
      onDeleted();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <div className="admin-card book-editor">
      <div className="book-editor-cover">
        {book.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={book.cover} alt="" />
        ) : (
          <span className="muted">No cover</span>
        )}
        <label className="link">
          {book.cover ? "Replace cover" : "Add cover"}
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) save({ cover: await fileToCover(f) });
            }}
          />
        </label>
        {book.cover && (
          <button className="link" onClick={() => save({ cover: null })}>
            Remove cover
          </button>
        )}
      </div>
      <form
        className="stack grow"
        onSubmit={(e) => {
          e.preventDefault();
          save({ title, subtitle });
        }}
      >
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label>
          Subtitle
          <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
        </label>
        <div className="row">
          <button className="btn" disabled={busy || (title === book.title && subtitle === book.subtitle)}>
            Save
          </button>
          <Link className="btn btn-secondary" href={`/book/${book.id}`} target="_blank">
            Preview ↗
          </Link>
          <span className="grow" />
          <button type="button" className="btn btn-danger" onClick={remove}>
            Delete book
          </button>
        </div>
      </form>
    </div>
  );
}

function ChapterRow({
  chapter,
  onChanged,
  onDeleted,
  onError,
}: {
  chapter: Chapter;
  onChanged(): void;
  onDeleted(): void;
  onError(msg: string): void;
}) {
  const [title, setTitle] = useState(chapter.title);
  const [number, setNumber] = useState(chapter.number);
  const dirty = title !== chapter.title || number !== chapter.number;

  async function save() {
    try {
      await api(`/api/admin/chapters/${chapter.id}`, jsonBody("PATCH", { title, number }));
      onChanged();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  async function remove() {
    if (!confirm(`Delete chapter "${chapter.title}"?`)) return;
    try {
      await api(`/api/admin/chapters/${chapter.id}`, { method: "DELETE" });
      onDeleted();
    } catch (err) {
      onError((err as Error).message);
    }
  }

  return (
    <tr className={chapter.status !== "ready" ? "incomplete" : ""}>
      <td>
        <input type="number" className="num-input" value={number} onChange={(e) => setNumber(Number(e.target.value))} />
      </td>
      <td>
        {chapter.thumbnail && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="thumb" src={chapter.thumbnail} alt="" />
        )}
      </td>
      <td>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
        {chapter.status !== "ready" && <small className="admin-error-inline">Upload incomplete — delete and re-upload</small>}
      </td>
      <td>{chapter.page_count}</td>
      <td className="muted">{formatSize(chapter.file_size)}</td>
      <td>
        <div className="row">
        {dirty && (
          <button className="btn" onClick={save}>
            Save
          </button>
        )}
        {chapter.status === "ready" && (
          <Link className="btn btn-secondary" href={`/read/${chapter.id}`} target="_blank">
            Open ↗
          </Link>
        )}
        <button className="btn btn-danger" onClick={remove}>
          Delete
        </button>
        </div>
      </td>
    </tr>
  );
}
