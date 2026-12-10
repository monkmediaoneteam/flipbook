"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import FlipBook, { type FlipBookHandle } from "./FlipBook";
import { downloadChapter, openPdf } from "@/lib/pdf-client";
import { HOLD_MS, HOLD_SLACK_PX, actionForDrag, actionForKey, createGestureGate, type GestureAction } from "@/lib/gestures";

/** Seconds without a gesture before an open book closes for the next visitor (0 = never). */
const IDLE_SECONDS = Number(process.env.NEXT_PUBLIC_IDLE_TIMEOUT_SECONDS ?? 180);

/** On until the sensor is fitted. */
const MOUSE_CONTROL = process.env.NEXT_PUBLIC_MOUSE_CONTROL !== "0";

type PdfInfo = {
  id: string;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  chunkCount: number;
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

/**
 * The projected screen: only the book, as large as the screen allows. It is controlled by air
 * gestures (see lib/gestures.ts), so there are no buttons, bars or pointer.
 */
export default function Reader({ pdfInfo, title }: { pdfInfo: PdfInfo; title: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<FlipBookHandle>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [aspect, setAspect] = useState(pdfInfo.pageWidth / pdfInfo.pageHeight);
  const [pageIndex, setPageIndex] = useState(0);

  // Download + open the PDF.
  useEffect(() => {
    const ctrl = new AbortController();
    let doc: PDFDocumentProxy | null = null;
    setError(null);
    setProgress(0);
    (async () => {
      try {
        const bytes = await downloadChapter(pdfInfo.id, pdfInfo.chunkCount, setProgress, ctrl.signal);
        doc = await openPdf(bytes);
        if (ctrl.signal.aborted) return;
        const first = await doc.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        setAspect(vp.width / vp.height);
        setPdf(doc);
      } catch (err) {
        if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Could not open this book");
      }
    })();
    return () => {
      ctrl.abort();
      doc?.loadingTask.destroy();
    };
  }, [pdfInfo.id, pdfInfo.chunkCount, attempt]);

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

  // Nobody can press "Try again" on a touch-free screen, so retry by itself.
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setAttempt((a) => a + 1), 8000);
    return () => window.clearTimeout(timer);
  }, [error]);

  // Sensor gestures, plus F (or a double-click) for the operator to enter full screen.
  useEffect(() => {
    const gate = createGestureGate();
    let pending: number | undefined;
    let idle: number | undefined;
    const restartIdle = () => {
      window.clearTimeout(idle);
      if (IDLE_SECONDS > 0) idle = window.setTimeout(() => bookRef.current?.close(), IDLE_SECONDS * 1000);
    };
    const fullScreen = () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen().catch(() => {});
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "f" || e.key === "F") return fullScreen();
      const action = actionForKey(e.key);
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return; // a hand resting over the sensor is one gesture
      perform(action);
    };
    const perform = (action: GestureAction) => {
      restartIdle();
      const wait = gate(action, performance.now());
      if (wait === null) return;
      window.clearTimeout(pending);
      pending = window.setTimeout(() => bookRef.current?.[action](), wait);
    };

    // Mouse: drag = swipe, press and hold still = hand over the sensor.
    let press: { x: number; y: number } | null = null;
    let hold: number | undefined;
    const release = () => {
      window.clearTimeout(hold);
      press = null;
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      e.preventDefault(); // no text selection or image dragging
      press = { x: e.clientX, y: e.clientY };
      window.clearTimeout(hold);
      hold = window.setTimeout(() => {
        press = null; // the hold used up this press
        perform("close");
      }, HOLD_MS);
    };
    const onMove = (e: PointerEvent) => {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > HOLD_SLACK_PX) window.clearTimeout(hold);
    };
    const onUp = (e: PointerEvent) => {
      const action = press && actionForDrag(e.clientX - press.x, e.clientY - press.y);
      release();
      if (action) perform(action);
    };
    const mouse = [["pointerdown", onDown], ["pointermove", onMove], ["pointerup", onUp], ["pointercancel", release], ["blur", release]] as const;
    if (MOUSE_CONTROL) mouse.forEach(([type, fn]) => window.addEventListener(type, fn as EventListener));
    restartIdle();
    window.addEventListener("keydown", onKey);
    window.addEventListener("dblclick", fullScreen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("dblclick", fullScreen);
      mouse.forEach(([type, fn]) => window.removeEventListener(type, fn as EventListener));
      release();
      window.clearTimeout(pending);
      window.clearTimeout(idle);
    };
  }, []);

  const onFlip = useCallback((i: number) => setPageIndex(i), []);

  return (
    <main className={MOUSE_CONTROL ? "reader reader-mouse" : "reader"} aria-label={title} data-page={pageIndex + 1}>
      <div className="stage" ref={stageRef}>
        {error || !pdf || !size ? (
          <div className="reader-status" role="status">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="loader-mark" src="/brand/emblem.png" alt="" />
            {error ? (
              <p>{error}</p>
            ) : (
              <div className="progress">
                <div style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            )}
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
    </main>
  );
}
