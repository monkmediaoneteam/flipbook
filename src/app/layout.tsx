import type { Metadata, Viewport } from "next";
import { Hind_Vadodara, Inter } from "next/font/google";
import KioskShell from "@/components/KioskShell";
import "./globals.css";

// Startup Conclave theme: Inter for Latin, Hind Vadodara for Gujarati/Hindi. Inter has no
// Gujarati glyphs, so the browser falls back to Hind Vadodara glyph by glyph.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-inter" });
const gujarati = Hind_Vadodara({ subsets: ["latin", "gujarati"], weight: ["400", "500", "600", "700"], variable: "--font-gu" });

export const metadata: Metadata = {
  title: "Digital Library | Startup Conclave 2026",
  description: "Interactive chapter-wise book reader for touch screens",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="gu" className={`${inter.variable} ${gujarati.variable}`}>
      <body>
        <KioskShell>{children}</KioskShell>
      </body>
    </html>
  );
}
