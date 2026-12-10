"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { startOffline } from "@/lib/offline";

/**
 * Kiosk behaviour for the public screens: no long-press menus and no pinch-zoom of the page.
 */
export default function KioskShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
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

  return <>{children}</>;
}
