"use client";
import { useState } from "react";
import { BRAND_ICONS } from "../lib/brand-icons";

type Props = { url: string; title: string; variant: "rail" | "bar" | "end" };
type Net = { key: string; label: string; color: string; icon: string; href?: (u: string, t: string) => string; copyHint?: string };

const NETWORKS: Net[] = [
  { key: "whatsapp", label: "WhatsApp", color: "#25D366", icon: BRAND_ICONS.whatsapp, href: (u, t) => `https://wa.me/?text=${t}%20${u}` },
  { key: "facebook", label: "Facebook", color: "#0866FF", icon: BRAND_ICONS.facebook, href: (u) => `https://www.facebook.com/sharer/sharer.php?u=${u}` },
  { key: "x", label: "X", color: "#000000", icon: BRAND_ICONS.x, href: (u, t) => `https://x.com/intent/post?text=${t}&url=${u}` },
  { key: "instagram", label: "Instagram", color: "#E4405F", icon: BRAND_ICONS.instagram, copyHint: "Instagram" },
  { key: "tiktok", label: "TikTok", color: "#000000", icon: BRAND_ICONS.tiktok, copyHint: "TikTok" },
  { key: "threads", label: "Threads", color: "#000000", icon: BRAND_ICONS.threads, href: (u, t) => `https://www.threads.net/intent/post?text=${t}%20${u}` },
  { key: "telegram", label: "Telegram", color: "#26A5E4", icon: BRAND_ICONS.telegram, href: (u, t) => `https://t.me/share/url?url=${u}&text=${t}` },
];
const LINK_ICON = "M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0zM13.4 16.2l-2.1 2.1a4 4 0 0 1-5.6-5.6l2.1-2.1a1 1 0 0 1 1.4 1.4l-2.1 2.1a2 2 0 0 0 2.8 2.8l2.1-2.1a1 1 0 0 1 1.4 1.4zm2.8-2.8a1 1 0 0 1-1.4-1.4l2.1-2.1a2 2 0 0 0-2.8-2.8l-2.1 2.1a1 1 0 1 1-1.4-1.4l2.1-2.1a4 4 0 0 1 5.6 5.6z";
const MAIL_ICON = "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2.3V17h16V7.3l-7.4 5.2a1 1 0 0 1-1.2 0zM5.6 7l6.4 4.5L18.4 7z";

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d={d} /></svg>;

export default function ShareButtons({ url, title, variant }: Props) {
  const [notice, setNotice] = useState("");
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(`${title} — VD Noticias`);

  async function copy(hint?: string) {
    // En el teléfono, Instagram y TikTok aparecen en el menú nativo de compartir.
    if (hint && typeof navigator.share === "function") {
      try { await navigator.share({ title, url }); return; } catch { /* cancelado */ }
    }
    try { await navigator.clipboard.writeText(url); } catch { /* sin permiso */ }
    setNotice(hint ? `Enlace copiado. Pégalo en tu historia o publicación de ${hint}.` : "Enlace copiado");
    window.setTimeout(() => setNotice(""), 3200);
  }

  return <div className={`vd-share vd-share--${variant}`}>
    {variant === "end" && <p className="vd-share-title">Comparte esta noticia</p>}
    {variant === "rail" && <span className="vd-share-label">Compartir</span>}
    <div className="vd-share-list">
      {NETWORKS.map((net) => net.href
        ? <a key={net.key} className={`vd-share-btn is-${net.key}`} style={{ "--net": net.color } as React.CSSProperties} href={net.href(u, t)} target="_blank" rel="noopener noreferrer" aria-label={`Compartir en ${net.label}`} title={net.label}><Icon d={net.icon} />{variant === "end" && <span>{net.label}</span>}</a>
        : <button key={net.key} type="button" className={`vd-share-btn is-${net.key}`} style={{ "--net": net.color } as React.CSSProperties} onClick={() => void copy(net.copyHint)} aria-label={`Compartir en ${net.label}`} title={net.label}><Icon d={net.icon} />{variant === "end" && <span>{net.label}</span>}</button>)}
      <a className="vd-share-btn is-mail" style={{ "--net": "#5b6476" } as React.CSSProperties} href={`mailto:?subject=${t}&body=${u}`} aria-label="Compartir por correo" title="Correo"><Icon d={MAIL_ICON} />{variant === "end" && <span>Correo</span>}</a>
      <button type="button" className="vd-share-btn is-copy" style={{ "--net": "#0b1430" } as React.CSSProperties} onClick={() => void copy()} aria-label="Copiar enlace" title="Copiar enlace"><Icon d={LINK_ICON} />{variant === "end" && <span>Copiar enlace</span>}</button>
    </div>
    {notice && <p className="vd-share-notice" role="status">{notice}</p>}
  </div>;
}
