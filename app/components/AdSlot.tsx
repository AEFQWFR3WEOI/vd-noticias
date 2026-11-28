"use client";

import { useEffect, useRef } from "react";
import type { PublicAd } from "../lib/ads";

// Anuncio real: cuenta la vista cuando al menos la mitad aparece en pantalla
// y el clic pasa por /api/ads/click para medirlo.
export default function AdSlot({ ad, variant }: { ad: PublicAd; variant: "leaderboard" | "inline" | "skyscraper" }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let sent = false;
    const observer = new IntersectionObserver((entries) => {
      if (sent || !entries.some((entry) => entry.isIntersecting)) return;
      sent = true;
      const url = `/api/ads/impression?id=${ad.id}`;
      if (!navigator.sendBeacon?.(url)) void fetch(url, { method: "POST", keepalive: true });
      observer.disconnect();
    }, { threshold: 0.5 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ad.id]);

  return (
    <aside className={`ad-real ad-${variant}`} aria-label="Publicidad">
      <span className="ad-real-label">Publicidad</span>
      <a ref={ref} href={`/api/ads/click?id=${ad.id}`} target="_blank" rel="sponsored noopener">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={ad.imageUrl} alt={`Anuncio de ${ad.clientName}`} loading="lazy" />
      </a>
    </aside>
  );
}
