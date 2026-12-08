/* eslint-disable @next/next/no-html-link-for-pages, @next/next/no-img-element */
import { desc, eq, sql } from "drizzle-orm";
import { getDbReady } from "../../db";
import {
  adCampaigns,
  articles,
  broadcastPrograms,
  citizenTips,
  contactMessages,
  editorialUsers,
  mediaAssets,
} from "../../db/schema";
import {
  isLocalEditorialIdentity,
  requireSessionUser,
} from "../session-auth";
import {
  canManageAds,
  canPublish,
  getEditorialUser,
} from "../lib/editorial-auth";
import { CampaignManager, PasswordChanger, PollManager, ReelsManager, TeamManager, TipsManager } from "./AdminTools";
import AgentPanel from "./AgentPanel";
import ArticleEditor from "./ArticleEditor";
import { getAudienceStats } from "../lib/analytics";
import BroadcastManager from "./BroadcastManager";
import MediaLibrary from "./MediaLibrary";
import NewsList, { type NewsRow } from "./NewsList";
import Shell, { buildGroups, Icon, ROLE_LABELS, type NewsroomView } from "./Shell";
import type React from "react";
import { evaluateEditorialQuality } from "../lib/editorial-quality";
import { AGENT_EMAIL } from "../lib/news-agent";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Sala de redacción",
  robots: { index: false, follow: false },
};

async function Newsroom({ view }: { view?: string }) {
  const identity = await requireSessionUser(view ? `/redaccion?v=${view}` : "/redaccion");
  const user = await getEditorialUser();
  if (!user)
    return (
      <main className="access-denied">
        <div>
          <span>VD NOTICIAS</span>
          <h1>Acceso pendiente</h1>
          <p>
            Tu identidad fue confirmada, pero todavía no formas parte del equipo
            editorial. Un administrador debe agregarte.
          </p>
          {isLocalEditorialIdentity(identity.email) ? (
            <small>Modo local</small>
          ) : (
            <form action="/api/auth/logout" method="post">
              <input type="hidden" name="returnTo" value="/" />
              <button type="submit">Cerrar sesión</button>
            </form>
          )}
        </div>
      </main>
    );
  const db = await getDbReady();
  const audience = await getAudienceStats().catch(() => ({ today: 0, week: 0, month: 0, daily: [], topArticles: [], topSections: [] }));
  const [
    statusCounts,
    inventory,
    inbox,
    userCount,
    campaignCount,
    mediaCount,
    programCount,
  ] = await Promise.all([
    db
      .select({ status: articles.status, count: sql<number>`count(*)` })
      .from(articles)
      .groupBy(articles.status),
    db.select().from(articles).orderBy(desc(articles.updatedAt)).limit(500),
    db
      .select()
      .from(contactMessages)
      .orderBy(desc(contactMessages.createdAt))
      .limit(20),
    db
      .select({ count: sql<number>`count(*)` })
      .from(editorialUsers)
      .where(eq(editorialUsers.active, true)),
    db.select({ count: sql<number>`count(*)` }).from(adCampaigns),
    db.select({ count: sql<number>`count(*)` }).from(mediaAssets),
    db.select({ count: sql<number>`count(*)` }).from(broadcastPrograms),
  ]);
  const count = (status: string) =>
    statusCounts.find((item) => item.status === status)?.count ?? 0;
  const publishedInventory = inventory.filter(
    (article) => article.status === "published",
  );
  const qualityAlerts = publishedInventory.filter((article) =>
    evaluateEditorialQuality(article).some(
      (finding) => finding.level === "error",
    ),
  ).length;
  const titleGroups = new Map<string, number>();
  publishedInventory.forEach((article) =>
    titleGroups.set(
      article.title.toLowerCase().trim(),
      (titleGroups.get(article.title.toLowerCase().trim()) || 0) + 1,
    ),
  );
  const duplicateGroups = [...titleGroups.values()].filter(
    (value) => value > 1,
  ).length;
  const seoMissing = publishedInventory.filter(
    (article) => !article.seoTitle || !article.seoDescription,
  ).length;
  const role = user.role;
  const tipsNew = await db.select({ count: sql<number>`count(*)` }).from(citizenTips).where(eq(citizenTips.status, "new")).then((rows) => rows[0]?.count ?? 0).catch(() => 0);
  const valid: NewsroomView[] = ["inicio", "noticias", "nueva", "denuncias", "buzon", "multimedia", "reels", "emision", "encuestas", "audiencia", "publicidad", "equipo", "cuenta", "agente"];
  const requested = String(view ?? "inicio") as NewsroomView;
  const allowed: Record<NewsroomView, boolean> = {
    inicio: true, noticias: true, nueva: true, denuncias: true, buzon: true, multimedia: true, reels: true,
    emision: canPublish(role), encuestas: canPublish(role), audiencia: true, publicidad: canManageAds(role),
    equipo: role === "administrator", cuenta: !isLocalEditorialIdentity(identity.email), agente: canPublish(role),
  };
  const active: NewsroomView = valid.includes(requested) && allowed[requested] ? requested : "inicio";
  const rows: NewsRow[] = inventory.map((article) => ({ id: article.id, title: article.title, slug: article.slug, categorySlug: article.categorySlug, status: article.status, heroImageUrl: article.heroImageUrl, updatedAt: article.updatedAt, publishedAt: article.publishedAt, isFeatured: Boolean(article.isFeatured), byAgent: article.authorEmail === AGENT_EMAIL }));
  const groups = buildGroups(role, isLocalEditorialIdentity(identity.email), { review: count("review"), tips: tipsNew, inbox: inbox.length });
  const hour = Number(new Intl.DateTimeFormat("es-DO", { hour: "numeric", hour12: false, timeZone: "America/Santo_Domingo" }).format(new Date()));
  const greeting = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
  const firstName = identity.displayName.split(" ")[0];
  const meta: Record<NewsroomView, [string, string]> = {
    inicio: [`${greeting}, ${firstName}`, "Esto es lo que está pasando hoy en VD Noticias."],
    noticias: ["Noticias", "Busca, edita, publica, retira o borra cualquier noticia."],
    nueva: ["Escribir noticia", "Completa los campos. Abajo verás qué te falta antes de publicar."],
    denuncias: ["Denuncias de lectores", "Lo que la gente envía desde «Envía tu denuncia», con fotos y videos."],
    buzon: ["Mensajes", "Correcciones, réplicas y mensajes enviados desde la página de contacto."],
    multimedia: ["Fotos y videos", "Sube aquí las fotos y videos para usarlos en las noticias."],
    reels: ["Reels de Instagram", "Pega el enlace de un reel para mostrarlo en la portada."],
    emision: ["TV en vivo y programas", "Señal en vivo, programación y pódcasts."],
    encuestas: ["Encuestas", "Haz una pregunta a los lectores. Solo una encuesta activa a la vez."],
    audiencia: ["Visitas", "Lectores reales del periódico. No cuenta robots ni a la Redacción."],
    publicidad: ["Publicidad", "Crea campañas, sube el arte y mira cuántas personas las ven."],
    equipo: ["Equipo", "Agrega periodistas, editores y comerciales, y decide qué puede hacer cada uno."],
    cuenta: ["Mi cuenta", "Cambia tu contraseña."],
    agente: ["Agente IA", "Redacta una noticia cada hora y la deja como borrador para revisar."],
  };
  const issues = [
    qualityAlerts ? `${qualityAlerts} ${qualityAlerts === 1 ? "noticia publicada está incompleta" : "noticias publicadas están incompletas"} (falta foto, resumen o texto)` : "",
    duplicateGroups ? `${duplicateGroups} ${duplicateGroups === 1 ? "titular está repetido" : "titulares están repetidos"}` : "",
    seoMissing ? `${seoMissing} ${seoMissing === 1 ? "noticia no tiene" : "noticias no tienen"} descripción para Google` : "",
  ].filter(Boolean);

  let body: React.ReactNode = null;
  if (active === "inicio") {
    body = (
      <>
        <div className="rd-quick">
          <a href="/redaccion?v=nueva" className="rd-quick-main"><Icon name="nueva" size={26} /><b>Escribir noticia</b><small>Titular, texto, foto y publicar</small></a>
          <a href="/redaccion?v=multimedia"><Icon name="multimedia" size={26} /><b>Subir fotos o videos</b><small>A la biblioteca del periódico</small></a>
          <a href="/redaccion?v=denuncias"><Icon name="denuncias" size={26} /><b>Ver denuncias</b><small>{tipsNew ? `${tipsNew} ${tipsNew === 1 ? "nueva" : "nuevas"} sin revisar` : "No hay nuevas"}</small></a>
        </div>
        <div className="rd-stats">
          <a href="/redaccion?v=noticias"><span>Publicadas</span><b>{count("published")}</b></a>
          <a href="/redaccion?v=noticias"><span>Borradores</span><b>{count("draft")}</b></a>
          <a href="/redaccion?v=noticias"><span>Esperando revisión</span><b>{count("review")}</b></a>
          <a href="/redaccion?v=audiencia"><span>Visitas hoy</span><b>{audience.today.toLocaleString("es-DO")}</b></a>
        </div>
        <div className="rd-columns">
          <section className="rd-card">
            <header><h2>Últimas noticias</h2><a href="/redaccion?v=noticias">Ver todas →</a></header>
            <NewsList initial={rows} canPublish={canPublish(role)} compact />
          </section>
          <section className="rd-card">
            <header><h2>Pendientes</h2></header>
            <ul className="rd-todo">
              {tipsNew > 0 && <li><a href="/redaccion?v=denuncias"><b>{tipsNew}</b> {tipsNew === 1 ? "denuncia nueva" : "denuncias nuevas"} de lectores</a></li>}
              {count("review") > 0 && <li><a href="/redaccion?v=noticias"><b>{count("review")}</b> {count("review") === 1 ? "noticia espera" : "noticias esperan"} tu revisión</a></li>}
              {inbox.length > 0 && <li><a href="/redaccion?v=buzon"><b>{inbox.length}</b> {inbox.length === 1 ? "mensaje" : "mensajes"} en el buzón</a></li>}
              {issues.map((issue) => <li key={issue} className="is-warning"><a href="/redaccion?v=noticias">{issue}</a></li>)}
              {!tipsNew && !count("review") && !inbox.length && !issues.length && <li className="is-ok">Todo al día. No hay nada pendiente.</li>}
            </ul>
            <div className="rd-mini-audience">
              <span>Visitas</span>
              <div><small>Hoy</small><b>{audience.today.toLocaleString("es-DO")}</b></div>
              <div><small>7 días</small><b>{audience.week.toLocaleString("es-DO")}</b></div>
              <div><small>30 días</small><b>{audience.month.toLocaleString("es-DO")}</b></div>
            </div>
          </section>
        </div>
      </>
    );
  } else if (active === "noticias") {
    body = <section className="rd-card rd-card--flush"><NewsList initial={rows} canPublish={canPublish(role)} /></section>;
  } else if (active === "nueva") {
    body = <section className="rd-card rd-card--editor editor-panel"><ArticleEditor canPublish={canPublish(role)} /></section>;
  } else if (active === "denuncias") {
    body = <section className="rd-card content-panel"><TipsManager /></section>;
  } else if (active === "buzon") {
    body = (
      <section className="rd-card content-panel">
        {inbox.length ? (
          <div className="newsroom-inbox">
            {inbox.map((message) => (
              <article key={message.id}>
                <div><span>{message.topic}</span><b>{message.name}</b><a href={`mailto:${message.email}`}>{message.email}</a></div>
                <p>{message.message}</p>
                <time>{new Date(message.createdAt).toLocaleString("es-DO")}</time>
              </article>
            ))}
          </div>
        ) : <div className="rd-empty"><b>No hay mensajes todavía</b><p>Cuando alguien escriba desde la página de contacto, lo verás aquí.</p></div>}
      </section>
    );
  } else if (active === "multimedia") {
    body = <section className="rd-card content-panel"><MediaLibrary /></section>;
  } else if (active === "reels") {
    body = <section className="rd-card content-panel"><ReelsManager /></section>;
  } else if (active === "emision") {
    body = <section className="rd-card content-panel"><BroadcastManager /></section>;
  } else if (active === "encuestas") {
    body = <section className="rd-card content-panel"><PollManager /></section>;
  } else if (active === "audiencia") {
    body = (
      <section className="rd-card content-panel">
        <div className="audience-kpis">
          <div><span>Hoy</span><b>{audience.today.toLocaleString("es-DO")}</b></div>
          <div><span>Últimos 7 días</span><b>{audience.week.toLocaleString("es-DO")}</b></div>
          <div><span>Últimos 30 días</span><b>{audience.month.toLocaleString("es-DO")}</b></div>
        </div>
        <div className="audience-chart" aria-label="Visitas por día, últimas dos semanas">
          {audience.daily.map((point) => {
            const max = Math.max(1, ...audience.daily.map((item) => item.views));
            return <div key={point.day} title={`${point.day}: ${point.views} visitas`}><small>{point.views}</small><i style={{ height: `${Math.round((point.views / max) * 100)}%` }} />{point.day.slice(8)}</div>;
          })}
        </div>
        <div className="audience-top">
          <div><h3>Noticias más leídas · 7 días</h3>{audience.topArticles.length ? <ol>{audience.topArticles.map((item) => <li key={item.slug}><a href={`/noticia/${item.slug}`} target="_blank" rel="noreferrer">{item.title}</a><span>{Number(item.views).toLocaleString("es-DO")}</span></li>)}</ol> : <p>Aún no hay visitas registradas.</p>}</div>
          <div><h3>Portada y secciones</h3>{audience.topSections.length ? <ol>{audience.topSections.map((item) => <li key={item.path}>{item.path === "/" ? "Portada" : item.path}<span>{Number(item.views).toLocaleString("es-DO")}</span></li>)}</ol> : <p>Aún no hay visitas registradas.</p>}</div>
        </div>
      </section>
    );
  } else if (active === "publicidad") {
    body = <section className="rd-card content-panel"><CampaignManager /></section>;
  } else if (active === "equipo") {
    body = <section className="rd-card content-panel"><p className="rd-note">{userCount[0]?.count ?? 1} personas activas en el equipo.</p><TeamManager /></section>;
  } else if (active === "agente") {
    body = <section className="rd-card content-panel"><AgentPanel isAdmin={role === "administrator"} /></section>;
  } else if (active === "cuenta") {
    body = <section className="rd-card content-panel"><PasswordChanger /></section>;
  }

  return (
    <Shell
      active={active}
      displayName={identity.displayName}
      roleLabel={ROLE_LABELS[role] ?? role}
      isLocal={isLocalEditorialIdentity(identity.email)}
      groups={groups}
      title={meta[active][0]}
      subtitle={meta[active][1]}
      actions={active === "noticias" ? <a className="rd-btn" href="/redaccion?v=nueva"><Icon name="nueva" size={16} /> Nueva noticia</a> : undefined}
    >
      {body}
    </Shell>
  );
}

export default async function NewsroomPage({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { v } = await searchParams;
  return <Newsroom view={v} />;
}
