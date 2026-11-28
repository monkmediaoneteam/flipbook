// Copies the pdf.js (legacy, i.e. polyfilled for older TV browsers) worker, CMaps, standard fonts
// and wasm decoders into /public so the reader loads them from the same origin (needed for
// Gujarati / CID-keyed fonts), and writes a file list the kiosk uses to save them for offline use.
import { cpSync, mkdirSync, existsSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = dirname(require.resolve("pdfjs-dist/package.json"));
const out = join(process.cwd(), "public", "pdfjs");

mkdirSync(out, { recursive: true });
cpSync(join(root, "legacy", "build", "pdf.worker.min.mjs"), join(out, "pdf.worker.min.mjs"));
for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
  const src = join(root, dir);
  if (existsSync(src)) cpSync(src, join(out, dir), { recursive: true });
}

const files = ["pdf.worker.min.mjs"];
for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
  if (!existsSync(join(out, dir))) continue;
  for (const f of readdirSync(join(out, dir))) if (!f.startsWith("LICENSE")) files.push(`${dir}/${f}`);
}
writeFileSync(join(out, "manifest.json"), JSON.stringify(files.map((f) => `/pdfjs/${f}`)));
console.log(`pdf.js assets copied to public/pdfjs (${files.length} files)`);
