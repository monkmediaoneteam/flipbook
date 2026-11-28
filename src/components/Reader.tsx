"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PDFDocumentProxy } from "pdfjs-dist";
import FlipBook, { type FlipBookHandle } from "./FlipBook";
import { downloadChapter, openPdf } from "@/lib/pdf-client";

type ChapterInfo = {
  id: string;
  title: string;
  number: number;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  chunkCount: number;
};
type Sibling = { id: string; title: string } | null;

type Props = {
  chapter: ChapterInfo;
  book: { id: string; title: string };
  prev: Sibling;
  next: Sibling;
};

/** Largest page size whose two-page spread fits the stage, keeping the PDF's aspect ratio. */
function fitSpread(stageW: number, stageH: number, aspect: number) {
  let h = stageH;
  let w = h * aspect;
  if (w * 2 > stageW) {
    w = stageW / 2;
    h = w / aspect;
  }
  return { width: Math.floor(w), height: Math.floor(h) };
}

/** Which pages are visible for StPageFlip's current index (cover shown alone, then spreads). */
function visiblePages(index: number, count: number) {
  if (index <= 0) return [1];
  const left = index % 2 === 1 ? index : index - 1;
  return left + 1 < count ? [left + 1, left + 2] : [left + 1];
}

export default function Reader({ chapter, book, prev, next }: Props) {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<FlipBookHandle>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [aspect, setAspect] = useState(chapter.pageWidth / chapter.pageHeight);
  const [pageIndex, setPageIndex] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);

  // Download + open the PDF.
  useEffect(() => {
    const ctrl = new AbortController();
    let doc: PDFDocumentProxy | null = null;
    setError(null);
    setProgress(0);
    (async () => {
      try {
        const bytes = await downloadChapter(chapter.id, chapter.chunkCount, setProgress, ctrl.signal);
        doc = await openPdf(bytes);
        if (ctrl.signal.aborted) return;
        const first = await doc.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        setAspect(vp.width / vp.height);
        setPdf(doc);
      } catch (err) {
        if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Could not open this chapter");
      }
    })();
    return () => {
      ctrl.abort();
      doc?.loadingTask.destroy();
    };
  }, [chapter.id, chapter.chunkCount, attempt]);

  // Size the book to the stage (re-measured if the screen changes).
  useEffect(() => {
    const stage = stageRef.current!;
    const measure = () => {
      const r = stage.getBoundingClientRect();
      setSize((old) => {
        const s = fitSpread(r.width, r.height, aspect);
        return old && old.width === s.width && old.height === s.height ? old : s;
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [aspect]);

  // Keyboard / presenter-remote support.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown") bookRef.current?.next();
      if (e.key === "ArrowLeft" || e.key === "PageUp") bookRef.current?.prev();
      if (e.key === "Escape") router.push(`/book/${book.id}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [book.id, router]);

  const onFlip = useCallback((i: number) => setPageIndex(i), []);

  const total = pdf?.numPages ?? chapter.pageCount;
  const visible = visiblePages(scrub ?? pageIndex, total);
  const atStart = pageIndex <= 0;
  const atEnd = visible[visible.length - 1] >= total;

  return (
    <main className="reader">
      <div className="reader-body">
        <button
          className="nav-arrow"
          onClick={() => bookRef.current?.prev()}
          disabled={!pdf || atStart}
          aria-label="Previous page"
        >
          <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden>
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <div className="stage" ref={stageRef}>
          {error ? (
            <div className="reader-status">
              <p>{error}</p>
              <button className="btn btn-primary" onClick={() => setAttempt((a) => a + 1)}>
                Try again
              </button>
            </div>
          ) : !pdf || !size ? (
            <div className="reader-status">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="loader-mark" src="/brand/emblem.png" alt="" />
              <p>પુસ્તક ખુલી રહ્યું છે… Opening chapter</p>
              <div className="progress">
                <div style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            </div>
          ) : (
            <FlipBook
              ref={bookRef}
              key={`${size.width}x${size.height}`}
              pdf={pdf}
              pageWidth={size.width}
              pageHeight={size.height}
              startPage={pageIndex}
              onFlip={onFlip}
            />
          )}
        </div>

        <button
          className="nav-arrow"
          onClick={() => bookRef.current?.next()}
          disabled={!pdf || atEnd}
          aria-label="Next page"
        >
          <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden>
            <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <footer className="reader-dock">
        <div className="dock-group">
          <Link href={`/book/${book.id}`} className="btn btn-secondary">
            <span aria-hidden>←</span> Chapters
          </Link>
          <Link href="/" className="btn btn-secondary">
            Home
          </Link>
        </div>
        <div className="reader-title">
          <span className="reader-chapter-title">{chapter.title}</span>
          <span className="reader-book">
            {book.title} · પ્રકરણ {chapter.number}
          </span>
        </div>
        <div className="scrubber">
          <span className="page-label">
            {visible.length === 2 ? `${visible[0]}–${visible[1]}` : visible[0]} / {total}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(total - 1, 0)}
            value={scrub ?? pageIndex}
            disabled={!pdf}
            aria-label="Jump to page"
            onChange={(e) => setScrub(Number(e.target.value))}
            onPointerUp={() => {
              if (scrub !== null) bookRef.current?.goTo(scrub);
              setScrub(null);
            }}
            onKeyUp={() => {
              if (scrub !== null) bookRef.current?.goTo(scrub);
              setScrub(null);
            }}
          />
        </div>
        <div className="dock-group">
          {prev && (
            <Link href={`/read/${prev.id}`} className="btn btn-secondary" title={prev.title} aria-label="Previous chapter">
              <span aria-hidden>‹</span> Prev
            </Link>
          )}
          {next && (
            <Link
              href={`/read/${next.id}`}
              className={`btn ${atEnd && pdf ? "btn-primary" : "btn-secondary"}`}
              title={next.title}
            >
              Next <span aria-hidden>›</span>
            </Link>
          )}
        </div>
      </footer>
    </main>
  );
}
