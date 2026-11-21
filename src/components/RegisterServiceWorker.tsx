"use client";

import { useEffect } from "react";

/** Registers the small service worker (public/sw.js) that makes the site installable and shows an offline page. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch((err) => console.error("Service worker failed:", err));
  }, []);
  return null;
}
