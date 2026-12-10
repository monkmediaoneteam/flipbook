# Startup Conclave 2026 Digital Library — touch-screen book reader

A touch-free PDF book reader for a **projected screen**, controlled by air gestures. The screen shows only the book the admin has chosen, full screen.
Each PDF is one book, and its first page is the cover; visitors tap a book and read it
as an open book — portrait pages shown as a two-page spread with a realistic page-turn.

- **Frontend (kiosk):** `/` the chosen book, full screen (`/read/[id]` is the signed-in admin's preview)
- **Backend (admin):** `/admin` — password-protected panel to add books by choosing their PDFs
- **Stack:** Next.js 16 (App Router) on Vercel · Neon Postgres for all data *including the PDF files* · pdf.js for rendering · StPageFlip for the page-turn effect

## How it works

| Piece | Details |
| --- | --- |
| PDF storage | Each PDF is split into 3 MB slices stored as `bytea` rows in Neon (`chapter_chunks`). Slicing keeps every request and response under Vercel's 4.5 MB function body limit, so chapters of any size (up to 500 MB) work. |
| Upload | The admin's browser reads the PDF (page count, page size, first-page thumbnail), registers the chapter, uploads the slices one by one with retries, then calls `complete`, which checks every byte arrived before the chapter becomes visible. |
| Reading | The reader downloads the slices in parallel, joins them, and renders pages with pdf.js nearest-first, at the screen's real resolution. Slices are immutable and served with long-lived `Cache-Control`, so Vercel's CDN and the TV's browser cache them and Neon is read once per chapter. |
| Gesture screen | No touch. The sensor acts as a USB keyboard: swipe left = Left Arrow (back), swipe right = Right Arrow (forward), hand held over it = Escape (close the book). The mapping is in `src/lib/gestures.ts`. An open book also closes after the idle time. |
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
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` — sign-in for `/admin` (both required; 5 attempts per 15 minutes per IP, sessions last 12 hours)
   - `SESSION_SECRET` — optional random string to sign admin sessions
   - `NEXT_PUBLIC_IDLE_TIMEOUT_SECONDS` — optional, default `180`; `0` disables the auto-return to home
4. Deploy, open `https://<your-app>/admin`, and add the book PDFs.
5. On the TV, open `https://<your-app>/` in the browser's full-screen / kiosk mode
   (e.g. Chrome `--kiosk https://<your-app>/`).

The database still calls a book's PDF a `chapter`; the interface has no chapters.

## Local development

```bash
npm install            # also copies pdf.js worker/fonts into public/pdfjs
cp .env.example .env.local   # fill in DATABASE_URL (a Neon dev branch works well), ADMIN_EMAIL and ADMIN_PASSWORD
npm run dev
```

## Project layout

```
src/app/page.tsx                     library (book shelf)
src/app/book/[id]/page.tsx           redirects old book links to the reader
src/app/read/[id]/page.tsx           reader page (server) → src/components/Reader.tsx
src/components/FlipBook.tsx          page-turn book (StPageFlip + lazy pdf.js rendering)
src/components/KioskShell.tsx        kiosk behaviour + inactivity timer
src/app/admin/                       admin panel (login, books, chapter uploads)
src/app/api/admin/...                admin API (books, chapters, chunk upload, complete)
src/app/api/chapters/[id]/chunks/... public, cacheable PDF slices
src/lib/db.ts                        Neon client + schema
src/proxy.ts                         protects /admin and /api/admin
```

## Projected screen setup

**Until the sensor is fitted, use the mouse:** drag left = next page, drag right = previous page (the page follows your hand), press and hold still (about 1 second) = close. When the sensor works, set `NEXT_PUBLIC_MOUSE_CONTROL=0` and redeploy.

Start Chrome in kiosk mode so there is no address bar or tabs: `chrome --kiosk https://<your-app>/`.
In an ordinary window, press **F** (or double-click) for full screen. Sensor key presses reach the page only while its window is focused.
