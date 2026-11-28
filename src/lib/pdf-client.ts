"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

const ASSETS = "/pdfjs";

let pdfjsPromise: Promise<typeof import("pdfjs-dist/legacy/build/pdf.mjs")> | null = null;

export function loadPdfjs() {
  if (!pdfjsPromise) {
    // The legacy build bundles polyfills, so it also runs on the older Chromium found in smart TVs.
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

/** Downloads every stored slice of a chapter (a few in parallel) and joins them into the PDF bytes. */
export async function downloadChapter(
  chapterId: string,
  chunkCount: number,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
) {
  const parts: Uint8Array[] = new Array(chunkCount);
  let done = 0;
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < chunkCount) {
      const i = nextIndex++;
      let lastError: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(`/api/chapters/${chapterId}/chunks/${i}`, { signal });
          if (!res.ok) throw new Error(`Failed to load part ${i + 1} (${res.status})`);
          parts[i] = new Uint8Array(await res.arrayBuffer());
          lastError = null;
          break;
        } catch (err) {
          if (signal?.aborted) throw err;
          lastError = err;
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        }
      }
      if (lastError) throw lastError;
      onProgress(++done / chunkCount);
    }
  }

  await Promise.all(Array.from({ length: Math.min(4, chunkCount) }, worker));

  const total = parts.reduce((n, p) => n + p.length, 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    bytes.set(p, offset);
    offset += p.length;
  }
  return bytes;
}

export async function openPdf(data: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfjs();
  return pdfjs.getDocument({
    data,
    cMapUrl: `${ASSETS}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${ASSETS}/standard_fonts/`,
    wasmUrl: `${ASSETS}/wasm/`,
  }).promise;
}

/** Renders one PDF page to an object URL (JPEG) whose image height is `targetHeight` pixels. */
export async function renderPageToUrl(pdf: PDFDocumentProxy, pageNumber: number, targetHeight: number) {
  const page = await pdf.getPage(pageNumber);
  try {
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: targetHeight / base.height });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d", { alpha: false })!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("Could not render page");
    return URL.createObjectURL(blob);
  } finally {
    page.cleanup();
  }
}

/** First-page preview + page geometry, computed in the admin's browser before uploading. */
export async function inspectPdf(file: File) {
  const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
  try {
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const url = await renderPageToUrl(pdf, 1, 520);
    const thumbnail = await imageUrlToDataUrl(url, 520);
    URL.revokeObjectURL(url);
    return { pageCount: pdf.numPages, pageWidth: vp.width, pageHeight: vp.height, thumbnail };
  } finally {
    pdf.loadingTask.destroy();
  }
}

/** Loads an image (object URL or File) and re-encodes it as a JPEG data URL no taller than maxHeight. */
export async function imageUrlToDataUrl(src: string, maxHeight: number, quality = 0.82) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, maxHeight / img.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}
