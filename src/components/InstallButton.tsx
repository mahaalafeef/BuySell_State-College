"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void> };

/** An "Install the app" button where the browser allows it (Android, desktop Chrome and Edge), and tips for iPhone. */
export function InstallButton() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    const ua = navigator.userAgent;
    setIos(/iphone|ipad|ipod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1));

    function onPrompt(e: Event) {
      e.preventDefault(); // keep it for our own button
      setInstallEvent(e as InstallEvent);
    }
    function onInstalled() {
      setInstalled(true);
      setInstallEvent(null);
    }
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) {
    return (
      <p role="status" className="rounded-lg border border-ok/30 bg-ok/10 p-4 font-semibold">
        You&rsquo;re already using the app.
      </p>
    );
  }

  if (installEvent) {
    return (
      <button
        type="button"
        className="btn-primary"
        onClick={async () => {
          await installEvent.prompt();
          setInstallEvent(null);
        }}
      >
        Install the app
      </button>
    );
  }

  return (
    <p className="rounded-lg bg-paper p-4 text-sm">
      {ios
        ? "On iPhone and iPad, open this page in Safari, tap the Share button, then choose “Add to Home Screen”."
        : "Use your browser menu and choose “Install app” or “Add to Home screen”. If you don’t see it, open this site in Chrome (Android) or Safari (iPhone)."}
    </p>
  );
}
