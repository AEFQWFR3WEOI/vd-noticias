/* eslint-disable @next/next/no-html-link-for-pages, @next/next/no-img-element */
import type { ReactNode } from "react";
import { canManageAds, canPublish, type EditorialRole } from "../lib/editorial-auth";

export type NewsroomView =
  | "inicio" | "noticias" | "nueva" | "portadas" | "denuncias" | "buzon" | "multimedia" | "reels"
  | "emision" | "encuestas" | "audiencia" | "publicidad" | "equipo" | "cuenta";

const ICONS: Record<string, ReactNode> = {
  inicio: <path d="M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5" />,
  portadas: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="16.5" cy="9" r="2.5" /><path d="M3 17l5-5 4 4M7 20l6-6" /></>,
  nueva: <><path d="M12 5v14M5 12h14" /></>,
  noticias: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 9h8M8 13h8M8 17h5" /></>,
  denuncias: <><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></>,
  buzon: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  multimedia: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 8" /></>,
  reels: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="m10 9 5 3-5 3z" /></>,
  emision: <><circle cx="12" cy="12" r="2" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" /></>,
  encuestas: <><path d="M5 20V10M12 20V4M19 20v-7" /></>,
  audiencia: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  publicidad: <><path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1zM17 9a4 4 0 0 1 0 6" /></>,
  equipo: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" /></>,
  cuenta: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  salir: <><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></>,
  ver: <><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" /></>,
};

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

type NavItem = { view: NewsroomView; label: string; badge?: number; show?: boolean };

type ShellProps = {
  active: NewsroomView | "editar";
  displayName: string;
  roleLabel: string;
  isLocal: boolean;
  groups: { title: string; items: NavItem[] }[];
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
};

export function buildGroups(role: EditorialRole, isLocal: boolean, badges: { review?: number; tips?: number; inbox?: number } = {}) {
  return [
    { title: "", items: [{ view: "inicio" as const, label: "Inicio" }, { view: "noticias" as const, label: "Noticias", badge: badges.review || undefined }] },
    { title: "Lectores", items: [{ view: "denuncias" as const, label: "Denuncias", badge: badges.tips || undefined }, { view: "buzon" as const, label: "Mensajes", badge: badges.inbox || undefined }, { view: "encuestas" as const, label: "Encuestas", show: canPublish(role) }] },
    { title: "Contenido", items: [{ view: "portadas" as const, label: "Creador de portadas" }, { view: "multimedia" as const, label: "Fotos y videos" }, { view: "reels" as const, label: "Reels de Instagram" }, { view: "emision" as const, label: "TV en vivo y programas", show: canPublish(role) }] },
    { title: "Negocio", items: [{ view: "audiencia" as const, label: "Visitas" }, { view: "publicidad" as const, label: "Publicidad", show: canManageAds(role) }] },
    { title: "Ajustes", items: [{ view: "equipo" as const, label: "Equipo", show: role === "administrator" }, { view: "cuenta" as const, label: "Mi cuenta", show: !isLocal }] },
  ];
}

export const ROLE_LABELS: Record<string, string> = {
  administrator: "Administrador",
  editor: "Editor",
  journalist: "Periodista",
  reporter: "Periodista",
  commercial: "Comercial",
};

export default function Shell({ active, displayName, roleLabel, isLocal, groups, title, subtitle, actions, children }: ShellProps) {
  const initials = displayName.split(/\s+/).map((part) => part[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  return (
    <main className="rd">
      <aside className="rd-side">
        <a className="rd-brand" href="/redaccion" aria-label="Inicio de la Redacción">
          <img src="/vd-noticias-logo.png" alt="VD Noticias" />
        </a>
        <a className={`rd-cta${active === "nueva" ? " is-active" : ""}`} href="/redaccion?v=nueva"><Icon name="nueva" /> Escribir noticia</a>
        <nav className="rd-nav" aria-label="Secciones de la Redacción">
          {groups.map((group) => {
            const items = group.items.filter((item) => item.show !== false);
            if (!items.length) return null;
            return (
              <div key={group.title} className="rd-nav-group">
                {group.title && <span>{group.title}</span>}
                {items.map((item) => (
                  <a key={item.view} href={item.view === "inicio" ? "/redaccion" : `/redaccion?v=${item.view}`} className={active === item.view || (active === "editar" && item.view === "noticias") ? "is-active" : undefined} aria-current={active === item.view ? "page" : undefined}>
                    <Icon name={item.view} />
                    <em>{item.label}</em>
                    {item.badge ? <b>{item.badge}</b> : null}
                  </a>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="rd-user">
          <i>{initials || "VD"}</i>
          <div><b>{displayName}</b><small>{roleLabel}</small></div>
          {isLocal ? <small>Modo local</small> : (
            <form action="/api/auth/logout" method="post">
              <input type="hidden" name="returnTo" value="/" />
              <button type="submit" title="Cerrar sesión" aria-label="Cerrar sesión"><Icon name="salir" size={18} /></button>
            </form>
          )}
        </div>
      </aside>
      <section className="rd-main">
        <header className="rd-top">
          <div>
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <div className="rd-top-actions">
            {actions}
            <a className="rd-btn rd-btn--ghost" href="/" target="_blank" rel="noreferrer"><Icon name="ver" size={16} /> Ver periódico</a>
          </div>
        </header>
        <div className="rd-body">{children}</div>
      </section>
    </main>
  );
}
