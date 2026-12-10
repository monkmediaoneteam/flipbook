"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { syncOffline } from "@/lib/offline";

/** Swaps the projected book soon after an admin picks another, without leaving full screen. */
export default function DisplayWatcher({ current }: { current: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch("/api/display", { cache: "no-store" });
        if (!res.ok) return;
        const { pdfId } = (await res.json()) as { pdfId: string | null };
        if (pdfId === current) return;
        router.refresh();
        if (process.env.NODE_ENV === "production" && "caches" in window) syncOffline();
      } catch {
        // offline: keep showing the current book
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [current, router]);
  return null;
}
