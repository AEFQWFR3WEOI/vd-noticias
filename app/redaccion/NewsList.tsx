"use client";
/* eslint-disable @next/next/no-img-element */
import { useMemo, useState } from "react";
import { sectionLabel, STATUS_LABEL } from "./labels";

export type NewsRow = {
  id: number;
  title: string;
  slug: string;
  categorySlug: string;
  status: string;
  heroImageUrl: string | null;
  updatedAt: string;
  publishedAt: string | null;
  isFeatured: boolean;
  byAgent?: boolean;
};

function when(value: string | null) {
  if (!value) return "";
  const date = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return "";
  const diff = (Date.now() - date.getTime()) / 60000;
  if (diff < 1) return "Ahora mismo";
  if (diff < 60) return `Hace ${Math.round(diff)} min`;
  if (diff < 60 * 24) return `Hace ${Math.round(diff / 60)} h`;
  return date.toLocaleDateString("es-DO", { day: "numeric", month: "short", year: "numeric" });
}

const FILTERS = [
  { value: "all", label: "Todas" },
  { value: "published", label: "Publicadas" },
  { value: "draft", label: "Borradores" },
  { value: "review", label: "En revisión" },
  { value: "archived", label: "Retiradas" },
];

export default function NewsList({ initial, canPublish, compact = false }: { initial: NewsRow[]; canPublish: boolean; compact?: boolean }) {
  const [rows, setRows] = useState(initial);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [toast, setToast] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) =>
      (filter === "all" || row.status === filter) &&
      (!section || row.categorySlug === section) &&
      (!q || row.title.toLowerCase().includes(q)));
  }, [rows, filter, query, section]);

  const sections = useMemo(() => [...new Set(rows.map((row) => row.categorySlug))].sort(), [rows]);

  function notify(text: string) { setToast(text); window.setTimeout(() => setToast(""), 3500); }

  async function setStatus(row: NewsRow, status: string) {
    setBusy(row.id);
    const response = await fetch(`/api/articles/${row.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(null);
    if (!response.ok) { notify(result.error ?? "No se pudo cambiar el estado"); return; }
    setRows((current) => current.map((item) => item.id === row.id ? { ...item, status, updatedAt: new Date().toISOString() } : item));
    notify(status === "published" ? "Noticia publicada" : "Noticia retirada de la web");
  }

  async function toggleFeatured(row: NewsRow) {
    setBusy(row.id);
    const isFeatured = !row.isFeatured;
    const response = await fetch(`/api/articles/${row.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: row.status, isFeatured }) });
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(null);
    if (!response.ok) { notify(result.error ?? "No se pudo cambiar"); return; }
    setRows((current) => current.map((item) => item.id === row.id ? { ...item, isFeatured } : item));
    notify(isFeatured ? "Marcada como destacada: sale en lo principal de la portada" : "Ya no es destacada");
  }

  async function remove(row: NewsRow) {
    if (!window.confirm(`¿Borrar definitivamente "${row.title}"?\n\nEsta acción no se puede deshacer.`)) return;
    setBusy(row.id);
    const response = await fetch(`/api/articles/${row.id}`, { method: "DELETE" });
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(null);
    if (!response.ok) { notify(result.error ?? "No se pudo borrar"); return; }
    setRows((current) => current.filter((item) => item.id !== row.id));
    notify("Noticia borrada");
  }

  const list = compact ? visible.slice(0, 6) : visible;

  return (
    <div className="rd-news">
      {!compact && (
        <div className="rd-news-tools">
          <div className="rd-tabs" role="tablist">
            {FILTERS.map((item) => {
              const total = item.value === "all" ? rows.length : rows.filter((row) => row.status === item.value).length;
              return <button key={item.value} type="button" role="tab" aria-selected={filter === item.value} className={filter === item.value ? "is-active" : ""} onClick={() => setFilter(item.value)}>{item.label}<em>{total}</em></button>;
            })}
          </div>
          <div className="rd-news-search">
            <input type="search" placeholder="Buscar por titular…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar noticias" />
            <select value={section} onChange={(event) => setSection(event.target.value)} aria-label="Filtrar por sección">
              <option value="">Todas las secciones</option>
              {sections.map((slug) => <option key={slug} value={slug}>{sectionLabel(slug)}</option>)}
            </select>
          </div>
        </div>
      )}
      {list.length === 0 ? (
        <div className="rd-empty">
          <b>{rows.length ? "No hay noticias con ese filtro" : "Todavía no hay noticias"}</b>
          <p>{rows.length ? "Prueba con otra palabra o cambia el filtro." : "Cuando escribas tu primera noticia aparecerá aquí."}</p>
          {!rows.length && <a className="rd-btn" href="/redaccion?v=nueva">Escribir noticia</a>}
        </div>
      ) : (
        <ul className="rd-news-list">
          {list.map((row) => (
            <li key={row.id} className={busy === row.id ? "is-busy" : undefined}>
              <a className="rd-thumb" href={`/redaccion/editar/${row.id}`} aria-hidden="true" tabIndex={-1}>
                {row.heroImageUrl ? <img src={row.heroImageUrl} alt="" loading="lazy" /> : <span>Sin foto</span>}
              </a>
              <div className="rd-news-info">
                <a href={`/redaccion/editar/${row.id}`}><b>{row.title}</b></a>
                <small>
                  <span className={`rd-pill rd-pill--${row.status}`}>{STATUS_LABEL[row.status] ?? row.status}</span>
                  {sectionLabel(row.categorySlug)} · {when(row.status === "published" ? row.publishedAt ?? row.updatedAt : row.updatedAt)}
                  {row.isFeatured && <i> · Destacada</i>}
                  {row.byAgent && row.status !== "published" && <span className="rd-pill rd-pill--ia"> Agente IA</span>}
                </small>
              </div>
              <div className="rd-news-actions">
                <a className="rd-btn rd-btn--small" href={`/redaccion/editar/${row.id}`}>Editar</a>
                {!compact && row.status === "published" && <a className="rd-btn rd-btn--small rd-btn--ghost" href={`/noticia/${row.slug}`} target="_blank" rel="noreferrer">Ver</a>}
                {!compact && canPublish && row.status === "published" && <button type="button" className={`rd-btn rd-btn--small ${row.isFeatured ? "rd-btn--star" : "rd-btn--ghost"}`} disabled={busy === row.id} onClick={() => void toggleFeatured(row)} title={row.isFeatured ? "Quitar de destacadas" : "Poner como noticia principal de la portada"}>{row.isFeatured ? "★ Destacada" : "☆ Destacar"}</button>}
                {!compact && canPublish && (row.status === "published"
                  ? <button type="button" className="rd-btn rd-btn--small rd-btn--ghost" disabled={busy === row.id} onClick={() => void setStatus(row, "draft")}>Retirar</button>
                  : <button type="button" className="rd-btn rd-btn--small rd-btn--green" disabled={busy === row.id} onClick={() => void setStatus(row, "published")}>Publicar</button>)}
                {!compact && canPublish && <button type="button" className="rd-btn rd-btn--small rd-btn--danger" disabled={busy === row.id} onClick={() => void remove(row)} aria-label={`Borrar ${row.title}`}>Borrar</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {toast && <div className="rd-toast" role="status">{toast}</div>}
    </div>
  );
}
