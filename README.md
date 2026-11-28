# Startup Conclave 2026 Digital Library — touch-screen book reader

A chapter-wise PDF reader built for a **landscape (horizontal) interactive touch TV**.
Admins upload each chapter as a PDF; visitors pick a book, pick a chapter, and read it
as an open book — portrait pages shown as a two-page spread with a realistic page-turn.

- **Frontend (kiosk):** `/` library → `/book/[id]` chapter picker → `/read/[id]` flip-book reader
- **Backend (admin):** `/admin` — password-protected panel to create books and upload chapter PDFs
- **Stack:** Next.js 16 (App Router) on Vercel · Neon Postgres for all data *including the PDF files* · pdf.js for rendering · StPageFlip for the page-turn effect

## How it works

| Piece | Details |
| --- | --- |
| PDF storage | Each PDF is split into 3 MB slices stored as `bytea` rows in Neon (`chapter_chunks`). Slicing keeps every request and response under Vercel's 4.5 MB function body limit, so chapters of any size (up to 500 MB) work. |
| Upload | The admin's browser reads the PDF (page count, page size, first-page thumbnail), registers the chapter, uploads the slices one by one with retries, then calls `complete`, which checks every byte arrived before the chapter becomes visible. |
| Reading | The reader downloads the slices in parallel, joins them, and renders pages with pdf.js nearest-first, at the screen's real resolution. Slices are immutable and served with long-lived `Cache-Control`, so Vercel's CDN and the TV's browser cache them and Neon is read once per chapter. |
| Touch TV | Two-page spread sized to the screen; turn pages by dragging a corner/edge, swiping, tapping a page, the large side arrows, or the page slider. No text selection, long-press menus or pinch-zoom; returns to the home screen after inactivity. Arrow keys / PageUp / PageDown also work (presenter remotes). |
| Design | Startup Conclave theme: Inter + Hind Vadodara, white content screens, orange primary buttons, navy reading stage with one slim control bar. |
| Fonts | pdf.js CMaps and standard fonts are served locally so Gujarati PDFs render correctly. pdf.js's legacy build is used so older TV browsers work. |

| Offline | After the kiosk loads once online, it saves every page, script, font, pdf.js asset and every chapter PDF into the browser (a service worker + Cache Storage). If the network or database goes away, the whole library keeps working — browsing, opening any chapter, turning pages. A small pill in the top-right shows "Saving for offline · %", "✓ Available offline" or "Offline mode". While online it re-syncs every 15 minutes (and when the connection returns), so newly uploaded chapters appear and deleted ones are removed. |
| Motion | Page turns, hover feedback and a one-time card reveal. Reduced when the device requests reduced motion. |

The database tables are created automatically on first request — no migration step.

**Offline tip:** let the TV stay on the home screen online until the pill shows "✓ Available offline" (once per new upload). Use a normal (not incognito/guest) browser profile so the saved copy survives restarts.

## Deploy to Vercel + Neon

1. Import this repository in Vercel (framework preset: Next.js).
2. In the Vercel project, go to **Storage → Create/Connect Database → Neon**. This sets `DATABASE_URL` for you.
   (Or create a database at neon.tech and add its connection string as `DATABASE_URL`.)
3. Add environment variables:
   - `ADMIN_PASSWORD` — password for `/admin` (required)
   - `SESSION_SECRET` — optional random string to sign admin sessions
   - `NEXT_PUBLIC_IDLE_TIMEOUT_SECONDS` — optional, default `180`; `0` disables the auto-return to home
4. Deploy, open `https://<your-app>/admin`, create a book, and drop in the chapter PDFs.
5. On the TV, open `https://<your-app>/` in the browser's full-screen / kiosk mode
   (e.g. Chrome `--kiosk https://<your-app>/`).

If there is only one book, the home screen goes straight to its chapters.

## Local development

```bash
npm install            # also copies pdf.js worker/fonts into public/pdfjs
cp .env.example .env.local   # fill in DATABASE_URL (a Neon dev branch works well) and ADMIN_PASSWORD
npm run dev
```

## Project layout

```
src/app/page.tsx                     library (book shelf)
src/app/book/[id]/page.tsx           chapter picker
src/app/read/[id]/page.tsx           reader page (server) → src/components/Reader.tsx
src/components/FlipBook.tsx          page-turn book (StPageFlip + lazy pdf.js rendering)
src/components/KioskShell.tsx        kiosk behaviour + inactivity timer
src/app/admin/                       admin panel (login, books, chapter uploads)
src/app/api/admin/...                admin API (books, chapters, chunk upload, complete)
src/app/api/chapters/[id]/chunks/... public, cacheable PDF slices
src/lib/db.ts                        Neon client + schema
src/proxy.ts                         protects /admin and /api/admin
```
