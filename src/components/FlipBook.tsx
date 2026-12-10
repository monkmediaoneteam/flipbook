"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PageFlip } from "page-flip";
import { renderPageToUrl } from "@/lib/pdf-client";

export type FlipBookHandle = {
  next(): void;
  prev(): void;
  /** Turns back to the cover. */
  close(): void;
};

type Props = {
  pdf: PDFDocumentProxy;
  pageWidth: number;
  pageHeight: number;
  startPage: number;
  onFlip(pageIndex: number): void;
  /** Which page is showing on its own (closed cover, back page), or null for an open spread. */
  onLone?(lone: Lone): void;
};

export type Lone = "cover" | "back" | null;

/**
 * Two-page spread with a realistic page-turn (StPageFlip), driven through the handle. StPageFlip moves and removes DOM nodes itself, so the
 * book is built imperatively inside a host element that React never re-renders.
 * Pages are rasterised lazily by pdf.js, nearest to the open spread first.
 */
const FlipBook = forwardRef<FlipBookHandle, Props>(function FlipBook(
  { pdf, pageWidth, pageHeight, startPage, onFlip, onLone },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const flipRef = useRef<PageFlip | null>(null);
  const onFlipRef = useRef(onFlip);
  onFlipRef.current = onFlip;
  const onLoneRef = useRef(onLone);
  onLoneRef.current = onLone;
  const setLone = (lone: Lone) => {
    if (hostRef.current) hostRef.current.dataset.lone = lone ?? "";
    onLoneRef.current?.(lone);
  };

  /** A lone cover or last page fills only half the spread, so slide the book to keep it centred. */
  const centre = useCallback(
    (index: number) => {
      const loneCover = index <= 0;
      const loneLast = !loneCover && pdf.numPages % 2 === 0 && index >= pdf.numPages - 1;
      const shift = loneCover ? -pageWidth / 2 : loneLast ? pageWidth / 2 : 0;
      if (hostRef.current) hostRef.current.style.transform = `translateX(${shift}px)`;
      setLone(loneCover ? "cover" : loneLast ? "back" : null);
    },
    [pdf, pageWidth],
  );

  useImperativeHandle(ref, () => ({
    next: () => flipRef.current?.flipNext("bottom"),
    prev: () => flipRef.current?.flipPrev("bottom"),
    close: () => {
      const pf = flipRef.current;
      if (pf && pf.getCurrentPageIndex() > 0) pf.flip(0, "bottom");
    },
  }));

  useEffect(() => {
    const host = hostRef.current!;
    const pageCount = pdf.numPages;
    let cancelled = false;
    let pf: PageFlip | null = null;
    const urls: string[] = [];
    let current = startPage;

    const block = document.createElement("div");
    block.className = "flipbook";
    host.appendChild(block);

    const pages = Array.from({ length: pageCount }, (_, i) => {
      const page = document.createElement("div");
      page.className = `pf-page ${i % 2 === 0 ? "pf-right" : "pf-left"}`;
      page.innerHTML = `<div class="pf-loading"><span></span></div><img alt="" draggable="false" /><div class="pf-gutter"></div><div class="pf-num">${i + 1}</div>`;
      return page;
    });
    const rendered = new Array<boolean>(pageCount).fill(false);

    // Render at the on-screen size (× device pixel ratio) so text stays crisp on large TVs.
    const targetHeight = Math.min(Math.round(pageHeight * Math.min(window.devicePixelRatio || 1, 2)), 2800);

    async function renderLoop() {
      while (!cancelled) {
        let best = -1;
        for (let i = 0; i < pageCount; i++) {
          if (!rendered[i] && (best < 0 || Math.abs(i - current) < Math.abs(best - current))) best = i;
        }
        if (best < 0) return;
        rendered[best] = true;
        try {
          const url = await renderPageToUrl(pdf, best + 1, targetHeight);
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          urls.push(url);
          const img = pages[best].querySelector("img")!;
          img.onload = () => pages[best].classList.add("pf-ready");
          img.src = url;
        } catch (err) {
          if (cancelled) return;
          console.error(`Page ${best + 1} failed to render`, err);
          pages[best].classList.add("pf-error");
        }
      }
    }

    import("page-flip").then(({ PageFlip }) => {
      if (cancelled) return;
      pf = new PageFlip(block, {
        startPage,
        size: "fixed",
        width: pageWidth,
        height: pageHeight,
        minWidth: pageWidth,
        maxWidth: pageWidth,
        minHeight: pageHeight,
        maxHeight: pageHeight,
        drawShadow: true,
        flippingTime: 700,
        usePortrait: false, // always a two-page spread on the landscape screen
        startZIndex: 0,
        autoSize: true,
        maxShadowOpacity: 0.55,
        showCover: true, // first page opens on the right, like a real book
        mobileScrollSupport: false,
        clickEventForward: true,
        useMouseEvents: false, // gesture-controlled: no touch or mouse page turning
        swipeDistance: 30,
        showPageCorners: false,
        disableFlipByClick: true,
      });
      pf.loadFromHTML(pages);
      pf.on("flip", (e) => {
        current = Number(e.data);
        onFlipRef.current(current);
      });
      // Open the spread while the page turns; settle on the new position once it lands.
      pf.on("changeState", (e) => {
        if (e.data === "flipping") {
          host.style.transform = "translateX(0)";
          setLone(null);
        }
        else if (e.data === "read") centre(pf!.getCurrentPageIndex());
      });
      flipRef.current = pf;
      current = pf.getCurrentPageIndex();
      centre(current);
      onFlipRef.current(current);
      renderLoop();
    });

    return () => {
      cancelled = true;
      flipRef.current = null;
      if (pf) pf.destroy();
      else block.remove();
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
    // startPage is only the initial position; changing it must not rebuild the book.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf, pageWidth, pageHeight]);

  return <div ref={hostRef} className="flipbook-host" style={{ width: pageWidth * 2, height: pageHeight }} />;
});

export default FlipBook;
