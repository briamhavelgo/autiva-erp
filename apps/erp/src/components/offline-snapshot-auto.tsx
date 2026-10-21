"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  OFFLINE_SNAPSHOT_VERSION,
  readOfflineSnapshot,
  saveOfflineSnapshot,
  type OfflineSnapshot
} from "@/lib/offline-snapshot";

const AUTO_REFRESH_MS = 15 * 60 * 1000;

export function OfflineSnapshotAuto() {
  const pathname = usePathname();

  useEffect(() => {
    let active = true;
    let inFlight = false;

    async function prepareIfStale() {
      if (inFlight || !navigator.onLine) return;
      inFlight = true;
      try {
        const current = await readOfflineSnapshot();
        const generatedAt = current ? new Date(current.generated_at).getTime() : 0;
        if (current && current.version >= OFFLINE_SNAPSHOT_VERSION && Date.now() - generatedAt < AUTO_REFRESH_MS) return;

        const response = await fetch("/api/offline-snapshot", { cache: "no-store" });
        if (!response.ok) return;
        const snapshot = (await response.json()) as OfflineSnapshot;
        if (!active) return;
        await saveOfflineSnapshot(snapshot);
      } catch {
        // Sin red o sin permiso: se reintenta en la próxima navegación o al enfocar.
      } finally {
        inFlight = false;
      }
    }

    void prepareIfStale();
    const onVisible = () => {
      if (document.visibilityState === "visible") void prepareIfStale();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [pathname]);

  return null;
}
