export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max);
  return s || null;
}

/** Covers and thumbnails are small JPEG/PNG/WebP data URLs produced in the admin browser. */
export function cleanCover(v: unknown, maxBytes = 1_500_000): string | null {
  if (typeof v !== "string" || !v) return null;
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) return null;
  return v.length <= maxBytes ? v : null;
}
