"use client";

import { useSyncExternalStore } from "react";
import { offlineStore, type OfflineState } from "@/lib/offline";

const SERVER_STATE: OfflineState = { status: "idle" };

/** Small status pill: how much of the library is saved on this screen for offline reading. */
export default function OfflineBadge() {
  const s = useSyncExternalStore(offlineStore.subscribe, offlineStore.get, () => SERVER_STATE);
  if (s.status === "saving") {
    const pct = s.total ? Math.floor((s.done / s.total) * 100) : 0;
    return (
      <span className="offline-badge">
        <span className="offline-ring" style={{ ["--p" as string]: `${pct}%` }} />
        Saving for offline · {pct}%
      </span>
    );
  }
  if (s.status === "ready") return <span className="offline-badge is-ready">✓ Available offline</span>;
  if (s.status === "offline") return <span className="offline-badge is-offline">Offline mode</span>;
  return null;
}
