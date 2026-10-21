"use client";

import { useEffect } from "react";

export function PwaRegister() {
  useEffect(() => {
    // En desarrollo el service worker cachea chunks de más y rompe el HMR.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      // La app sigue funcionando sin service worker; solo se pierde el fallback offline.
    });
  }, []);

  return null;
}
