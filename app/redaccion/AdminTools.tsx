"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { FormEvent, useEffect, useState } from "react";
import { LOTTERY_DRAWS as LOTTERY_DRAWS_ADMIN } from "../lib/lotteries";

type TeamMember = { id: number; email: string; displayName: string; role: string; active: boolean };

export function TeamManager() {
  const [message, setMessage] = useState("");
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [currentUserEmail, setCurrentUserEmail] = useState("");

  async function loadMembers() {
    const response = await fetch("/api/team");
    const result = await response.json() as { users?: TeamMember[]; currentUserEmail?: string; error?: string };
    if (!response.ok) {
      setMessage(result.error ?? "No se pudo cargar el equipo");
      return;
    }
    setMembers(result.users ?? []);
    setCurrentUserEmail(result.currentUserEmail ?? "");
  }

  useEffect(() => { void loadMembers(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = Object.fromEntries(new FormData(form).entries());
    const response = await fetch("/api/team", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
    const result = await response.json() as { member?: { email: string }; error?: string };
    setMessage(response.ok ? `${result.member?.email} ya puede iniciar sesión. Pídele que cambie la contraseña en «Mi cuenta» al entrar.` : result.error ?? "No se pudo guardar");
    if (response.ok) { form.reset(); await loadMembers(); }
  }

  async function revoke(email: string) {
    const response = await fetch(`/api/team?email=${encodeURIComponent(email)}`, { method: "DELETE" });
    const result = await response.json() as { error?: string };
    setMessage(response.ok ? `Acceso revocado para ${email}` : result.error ?? "No se pudo revocar");
    if (response.ok) await loadMembers();
  }

  return <div className="team-manager"><form className="mini-admin-form" onSubmit={submit}><label>Nombre<input name="displayName" placeholder="Nombre del periodista" /></label><label>Correo<input name="email" type="email" required placeholder="periodista@medio.com" /></label><label>Contraseña inicial<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" placeholder="Mínimo 12 caracteres" /></label><label>Rol<select name="role" defaultValue="journalist"><option value="journalist">Periodista</option><option value="editor">Editor</option><option value="commercial">Comercial</option><option value="administrator">Administrador</option></select></label><button>Crear acceso</button>{message && <p>{message}</p>}</form><div className="team-access-list"><header><b>Personas autorizadas</b><span>{members.filter((member) => member.active).length} activas</span></header>{members.filter((member) => member.active).map((member) => <article key={member.id}><div><b>{member.displayName}</b><small>{member.email}</small></div><span>{member.role}</span>{member.email === currentUserEmail ? <em>Tu cuenta</em> : <button type="button" onClick={() => void revoke(member.email)}>Revocar</button>}</article>)}</div></div>;
}

type CampaignRow = { id: number; clientName: string; contactEmail: string; placementCode: string; creativeMediaId: number | null; destinationUrl: string | null; startsAt: string; endsAt: string; status: string; impressions: number; clicks: number };
const PLACEMENT_LABELS: Record<string, string> = { "homepage-top": "Impacto principal · arriba (970×90)", "homepage-middle": "Portada premium · mitad (970×90)", "article-inline": "Dentro de noticia (728×90 o 300×250)", "sidebar-300x600": "Robapágina · columna de noticia (300×600)" };
const CAMPAIGN_STATUS: Record<string, string> = { proposal: "Propuesta", approved: "Aprobada", active: "Activa", paused: "Pausada", completed: "Finalizada" };

export function CampaignManager() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);

  async function load() {
    const response = await fetch("/api/campaigns");
    const result = await response.json() as { campaigns?: CampaignRow[] };
    setCampaigns(result.campaigns ?? []);
  }
  useEffect(() => { void load(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries()) as Record<string, FormDataEntryValue>;
    setBusy(true); setMessage("");
    let creativeMediaId: number | null = null;
    const file = values.creative as File;
    if (file && file.size) {
      try {
        const { uploadMediaFile } = await import("./media-upload");
        const asset = await uploadMediaFile(file, `Anuncio ${String(values.clientName)}`, (progress) => setMessage(`Subiendo anuncio… ${progress}%`));
        creativeMediaId = asset.id;
      } catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo subir la imagen"); setBusy(false); return; }
    }
    const { creative: _creative, ...rest } = values;
    const response = await fetch("/api/campaigns", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...rest, creativeMediaId }) });
    const result = await response.json() as { campaign?: { id: number }; error?: string };
    setMessage(response.ok ? `Campaña #${result.campaign?.id} guardada` : result.error ?? "No se pudo guardar");
    if (response.ok) { form.reset(); await load(); }
    setBusy(false);
  }

  async function update(id: number, status: string) {
    const response = await fetch("/api/campaigns", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, status }) });
    const result = await response.json() as { error?: string };
    setMessage(response.ok ? "Campaña actualizada" : result.error ?? "No se pudo actualizar");
    if (response.ok) await load();
  }

  function copyReport(campaign: CampaignRow) {
    const ctr = campaign.impressions ? ((campaign.clicks / campaign.impressions) * 100).toFixed(2) : "0.00";
    const text = `Reporte de campaña · VD Noticias\nCliente: ${campaign.clientName}\nPosición: ${PLACEMENT_LABELS[campaign.placementCode] ?? campaign.placementCode}\nPeriodo: ${campaign.startsAt} al ${campaign.endsAt}\nVistas del anuncio: ${campaign.impressions.toLocaleString("es-DO")}\nClics: ${campaign.clicks.toLocaleString("es-DO")}\nTasa de clics (CTR): ${ctr} %`;
    void navigator.clipboard?.writeText(text).then(() => setMessage("Reporte copiado. Pégalo en un correo o WhatsApp al cliente."), () => setMessage(text));
  }

  return <div className="campaigns-manager">
    <form className="mini-admin-form campaign-form" onSubmit={submit}>
      <label>Cliente<input name="clientName" required /></label>
      <label>Correo del cliente<input name="contactEmail" type="email" required /></label>
      <label>Posición<select name="placementCode">{Object.entries(PLACEMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Enlace de destino<input name="destinationUrl" type="url" placeholder="https://" /></label>
      <label>Inicio<input name="startsAt" type="date" required /></label>
      <label>Fin<input name="endsAt" type="date" required /></label>
      <label>Imagen del anuncio<input name="creative" type="file" accept="image/*" /></label>
      <label>Estado<select name="status" defaultValue="active"><option value="active">Activa (sale en el sitio en las fechas)</option><option value="proposal">Propuesta (no sale todavía)</option></select></label>
      <button disabled={busy}>{busy ? "Guardando…" : "Guardar campaña"}</button>
      {message && <p>{message}</p>}
    </form>
    <div className="campaign-list">
      {campaigns.map((campaign) => {
        const ctr = campaign.impressions ? ((campaign.clicks / campaign.impressions) * 100).toFixed(2) : "0.00";
        return <article key={campaign.id} className={`campaign-item is-${campaign.status}`}>
          {campaign.creativeMediaId ? <img src={`/api/media/${campaign.creativeMediaId}?kind=image`} alt="" /> : <span className="campaign-noimg">Sin imagen</span>}
          <div className="campaign-info">
            <b>{campaign.clientName}</b>
            <small>{PLACEMENT_LABELS[campaign.placementCode] ?? campaign.placementCode} · {campaign.startsAt} → {campaign.endsAt}</small>
            <div className="campaign-stats"><span><em>{campaign.impressions.toLocaleString("es-DO")}</em> vistas</span><span><em>{campaign.clicks.toLocaleString("es-DO")}</em> clics</span><span><em>{ctr} %</em> CTR</span></div>
          </div>
          <div className="campaign-actions">
            <span className="campaign-status">{CAMPAIGN_STATUS[campaign.status] ?? campaign.status}</span>
            {campaign.status !== "active" && campaign.status !== "completed" && <button type="button" onClick={() => void update(campaign.id, "active")}>Activar</button>}
            {campaign.status === "active" && <button type="button" onClick={() => void update(campaign.id, "paused")}>Pausar</button>}
            {campaign.status !== "completed" && <button type="button" onClick={() => void update(campaign.id, "completed")}>Finalizar</button>}
            <button type="button" onClick={() => copyReport(campaign)}>Copiar reporte</button>
          </div>
        </article>;
      })}
    </div>
  </div>;
}

export function PasswordChanger() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    if (values.newPassword !== values.confirmPassword) {
      setMessage("Las contraseñas nuevas no coinciden");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
      const result = await response.json() as { ok?: boolean; error?: string };
      setMessage(response.ok ? "Contraseña actualizada. Se cerraron tus sesiones en otros dispositivos." : result.error ?? "No se pudo cambiar la contraseña");
      if (response.ok) form.reset();
    } catch {
      setMessage("No se pudo conectar. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="mini-admin-form" onSubmit={submit}><label>Contraseña actual<input name="currentPassword" type="password" required maxLength={128} autoComplete="current-password" /></label><label>Contraseña nueva<input name="newPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" placeholder="Mínimo 12 caracteres" /></label><label>Repite la contraseña nueva<input name="confirmPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label><button disabled={busy}>{busy ? "Guardando…" : "Cambiar contraseña"}</button>{message && <p>{message}</p>}</form>;
}

type ReelRow = { id: number; url: string; title: string; category: string; coverUrl: string; format: string; createdAt: string };
const REEL_CATEGORIES = ["Nacionales", "Internacionales", "Política", "Economía", "Deportes", "Entretenimiento", "Clima", "Sucesos", "Salud", "Tecnología"];

export function ReelsManager() {
  const [reels, setReels] = useState<ReelRow[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch("/api/reels");
    const result = await response.json() as { reels?: ReelRow[] };
    setReels(result.reels ?? []);
  }
  useEffect(() => { void load(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true); setMessage("");
    let coverUrl = "";
    const file = values.get("cover") as File | null;
    if (file?.size) {
      try {
        const { uploadMediaFile } = await import("./media-upload");
        const asset = await uploadMediaFile(file, String(values.get("title") ?? ""), (progress) => setMessage(`Subiendo portada… ${progress}%`));
        coverUrl = asset.url;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "No se pudo subir la portada"); setBusy(false); return;
      }
    }
    const response = await fetch("/api/reels", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: values.get("url"), title: values.get("title"), category: values.get("category"), coverUrl }) });
    const result = await response.json() as { error?: string };
    setMessage(response.ok ? "Reel agregado. Ya aparece en la portada y en la página Reels." : result.error ?? "No se pudo agregar");
    if (response.ok) { form.reset(); await load(); }
    setBusy(false);
  }

  async function remove(id: number) {
    const response = await fetch(`/api/reels?id=${id}`, { method: "DELETE" });
    setMessage(response.ok ? "Reel quitado del periódico." : "No se pudo quitar");
    if (response.ok) await load();
  }

  return <div className="reels-manager">
    <form className="mini-admin-form" onSubmit={submit}>
      <label>Enlace del reel de Instagram<input name="url" type="url" required placeholder="https://www.instagram.com/reel/…" /></label>
      <label>Titular (opcional)<input name="title" maxLength={200} placeholder="Ej.: Accidente de tránsito en la Jacobo Majluta" /></label>
      <label>Categoría<select name="category" defaultValue="Nacionales">{REEL_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
      <label>Portada (opcional, recomendada)<input name="cover" type="file" accept="image/*" /></label>
      <button disabled={busy}>{busy ? "Guardando…" : "Agregar reel"}</button>
      {message && <p>{message}</p>}
    </form>
    <div className="team-access-list">
      <header><b>Reels publicados</b><span>{reels.length}</span></header>
      {reels.map((reel) => <article key={reel.id}><div><b>{reel.title || "Sin titular"}</b><small>{reel.category} · <a href={reel.url} target="_blank" rel="noreferrer">Ver en Instagram</a></small></div><button type="button" onClick={() => void remove(reel.id)}>Quitar</button></article>)}
    </div>
  </div>;
}

type TipMedia = { key: string; type: string; name: string };
type TipRow = { id: number; name: string; phone: string; province: string; place: string; description: string; allowCredit: boolean; status: string; createdAt: string; media: TipMedia[] };
const TIP_STATUS: Record<string, string> = { new: "Nueva", reviewing: "En revisión", published: "Publicada", discarded: "Descartada" };

export function TipsManager() {
  const [tips, setTips] = useState<TipRow[]>([]);
  const [filter, setFilter] = useState("new");
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch("/api/denuncias");
    const result = await response.json() as { tips?: TipRow[]; error?: string };
    if (!response.ok) { setMessage(result.error ?? "No se pudieron cargar"); return; }
    setTips(result.tips ?? []);
  }
  useEffect(() => { void load(); }, []);

  async function setStatus(id: number, status: string) {
    const response = await fetch("/api/denuncias", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, status }) });
    if (response.ok) await load(); else setMessage("No se pudo actualizar");
  }

  const visible = tips.filter((tip) => filter === "all" || tip.status === filter);
  const fileUrl = (key: string) => `/api/denuncias/archivo?key=${encodeURIComponent(key)}`;
  const phoneDigits = (phone: string) => phone.replace(/\D/g, "").replace(/^(\d{10})$/, "1$1");

  return <div className="tips-manager">
    <div className="tips-filters">{["new", "reviewing", "published", "discarded", "all"].map((value) => <button type="button" key={value} className={filter === value ? "is-active" : ""} onClick={() => setFilter(value)}>{value === "all" ? "Todas" : TIP_STATUS[value]} <em>{value === "all" ? tips.length : tips.filter((tip) => tip.status === value).length}</em></button>)}</div>
    {message && <p>{message}</p>}
    {visible.length ? visible.map((tip) => <article key={tip.id} className="tip-item">
      <header><b>#{tip.id} · {new Date(`${tip.createdAt.replace(" ", "T")}Z`).toLocaleString("es-DO")}</b><span className={`tip-status is-${tip.status}`}>{TIP_STATUS[tip.status]}</span></header>
      <p>{tip.description}</p>
      {(tip.province || tip.place) && <small>📍 {[tip.place, tip.province].filter(Boolean).join(", ")}</small>}
      {tip.media.length > 0 && <div className="tip-media">{tip.media.map((media) => media.type.startsWith("image/")
        ? <a key={media.key} href={fileUrl(media.key)} target="_blank" rel="noreferrer"><img src={fileUrl(media.key)} alt={media.name} /></a>
        : <video key={media.key} src={fileUrl(media.key)} controls preload="metadata" />)}</div>}
      <footer>
        <span>{tip.name || "Anónimo"}{tip.allowCredit ? " · permite mencionar su nombre" : ""}</span>
        {tip.phone && <a href={`https://wa.me/${phoneDigits(tip.phone)}`} target="_blank" rel="noreferrer">WhatsApp {tip.phone}</a>}
        <span className="tip-actions">{tip.status !== "reviewing" && <button type="button" onClick={() => void setStatus(tip.id, "reviewing")}>En revisión</button>}{tip.status !== "published" && <button type="button" onClick={() => void setStatus(tip.id, "published")}>Publicada</button>}{tip.status !== "discarded" && <button type="button" onClick={() => void setStatus(tip.id, "discarded")}>Descartar</button>}</span>
      </footer>
    </article>) : <div className="empty-state"><b>No hay denuncias en esta lista</b></div>}
  </div>;
}

type LotteryRow = { drawKey: string; drawDate: string; numbers: string[] };

export function LotteryManager() {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" });
  const [date, setDate] = useState(today);
  const [results, setResults] = useState<LotteryRow[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string>("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  async function load(day = date) {
    const response = await fetch(`/api/loterias?fecha=${day}`);
    const result = await response.json() as { results?: LotteryRow[] };
    setResults(result.results ?? []);
    setDrafts({});
  }
  useEffect(() => { void load(date); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(drawKey: string) {
    const numbers = drafts[drawKey] ?? "";
    if (!numbers.trim()) return;
    setBusy(drawKey); setMessage("");
    const response = await fetch("/api/loterias", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ drawKey, drawDate: date, numbers }) });
    const result = await response.json() as { error?: string };
    setMessage(response.ok ? "Resultado publicado" : result.error ?? "No se pudo guardar");
    if (response.ok) await load();
    setBusy("");
  }

  async function remove(drawKey: string) {
    if (!window.confirm("¿Quitar este resultado?")) return;
    setBusy(drawKey);
    await fetch(`/api/loterias?sorteo=${drawKey}&fecha=${date}`, { method: "DELETE" });
    await load(); setBusy("");
  }

  const byKey = new Map(results.map((row) => [row.drawKey, row]));
  return <div className="lottery-manager">
    <div className="lottery-manager-top">
      <label>Fecha del sorteo<input type="date" value={date} max={today} onChange={(event) => setDate(event.target.value || today)} /></label>
      <p>Escribe los números separados por espacio, por ejemplo <b>05 23 71</b>, y pulsa Publicar. Para corregir, escribe de nuevo y publica.</p>
    </div>
    {message && <p className="lottery-message">{message}</p>}
    <div className="lottery-rows">
      {LOTTERY_DRAWS_ADMIN.map((draw) => {
        const saved = byKey.get(draw.key);
        return <div key={draw.key} className={`lottery-row${saved ? " is-saved" : ""}`}>
          <span className="lottery-row-name"><small>{draw.lottery}</small>{draw.name}</span>
          <span className="lottery-row-current">{saved ? saved.numbers.join(" · ") : "—"}</span>
          <input inputMode="numeric" placeholder={saved ? "Corregir números" : "Números"} value={drafts[draw.key] ?? ""} onChange={(event) => setDrafts((current) => ({ ...current, [draw.key]: event.target.value }))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void save(draw.key); } }} />
          <button type="button" disabled={busy === draw.key || !(drafts[draw.key] ?? "").trim()} onClick={() => void save(draw.key)}>Publicar</button>
          {saved ? <button type="button" className="lottery-remove" disabled={busy === draw.key} onClick={() => void remove(draw.key)} aria-label="Quitar resultado">✕</button> : <span />}
        </div>;
      })}
    </div>
  </div>;
}
