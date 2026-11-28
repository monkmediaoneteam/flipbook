"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { startOffline } from "@/lib/offline";

const IDLE_SECONDS = Number(process.env.NEXT_PUBLIC_IDLE_TIMEOUT_SECONDS ?? 180);

/**
 * Kiosk behaviour for the public screens: no long-press menus, no pinch-zoom of the page,
 * and an inactivity timer that brings the screen back to the library for the next visitor.
 */
export default function KioskShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAdmin = pathname.startsWith("/admin");

  useEffect(() => {
    if (isAdmin) return;
    document.documentElement.classList.add("kiosk");
    const block = (e: Event) => e.preventDefault();
    document.addEventListener("contextmenu", block);
    document.addEventListener("gesturestart", block);
    return () => {
      document.documentElement.classList.remove("kiosk");
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("gesturestart", block);
    };
  }, [isAdmin]);

  // Offline support (production only, so development builds are never served from cache).
  useEffect(() => {
    if (!isAdmin && process.env.NODE_ENV === "production") startOffline();
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin || pathname === "/" || !(IDLE_SECONDS > 0)) return;
    let timer = window.setTimeout(goHome, IDLE_SECONDS * 1000);
    function goHome() {
      router.push("/");
    }
    function reset() {
      window.clearTimeout(timer);
      timer = window.setTimeout(goHome, IDLE_SECONDS * 1000);
    }
    const events = ["pointerdown", "touchstart", "keydown", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [isAdmin, pathname, router]);

  return <>{children}</>;
}
