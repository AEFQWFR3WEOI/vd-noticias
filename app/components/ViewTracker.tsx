"use client";
import { useEffect } from "react";

/** Registra una visita por página y por sesión del navegador. */
export default function ViewTracker() {
  useEffect(() => {
    const path = window.location.pathname;
    if (path.startsWith("/redaccion") || path.startsWith("/api")) return;
    try {
      const key = `vd-view:${path}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch { /* modo privado */ }
    const sent = navigator.sendBeacon?.("/api/track", new Blob([path], { type: "text/plain" }));
    if (!sent) void fetch("/api/track", { method: "POST", body: path, keepalive: true }).catch(() => undefined);
  }, []);
  return null;
}
