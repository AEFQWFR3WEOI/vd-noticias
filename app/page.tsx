/* eslint-disable @next/next/no-html-link-for-pages */
import EditorialMedia from "./components/EditorialMedia";
import NewsletterForm from "./components/NewsletterForm";
import { PageFooter, PageHeader } from "./components/PageChrome";
import { SmartBriefing } from "./components/SmartNewsDesk";
import LatestNewsStage from "./components/LatestNewsStage";
import BroadcastHub from "./components/BroadcastHub";
import PulsoRDMap, { type PulsoData } from "./components/PulsoRDMap";
import HomeSections, { HOME_SECTIONS, type HomeStory } from "./components/HomeSections";
import ReelsStrip from "./components/ReelsStrip";
import { getReels } from "./lib/reels";
import AdSlot from "./components/AdSlot";
import { getActiveAds } from "./lib/ads";
import MostRead from "./components/MostRead";
import PollWidget from "./components/PollWidget";
import { getActivePoll } from "./lib/polls";
import { getMostRead } from "./lib/analytics";
import { detectProvince, isProvinceSlug } from "./lib/provinces";
import { getOpinionActive, getArticleAuthorName, getBroadcastHub, getPublishedArticles, getRecentVideos, type PublicArticle } from "./lib/public-content";
import { absoluteUrl, PUBLISHER_NAME, SITE_DESCRIPTION, SITE_NAME, SITE_URL, SOCIAL_PROFILES, EMAILS } from "./lib/site-config";
import { sectionLabel } from "./lib/section-labels";

export const dynamic = "force-dynamic";

const sectionLabels: Record<string, string> = {
  nacionales: "Nacionales",
  politica: "Política",
  economia: "Economía",
  mundo: "Mundo",
  deportes: "Deportes",
  entretenimiento: "Entretenimiento",
  revista: "Revista",
  tecnologia: "Tecnología",
  salud: "Salud",
  educacion: "Educación",
  turismo: "Turismo",
  cultura: "Cultura",
  opinion: "Opinión",
  planeta: "Planeta",
};


function articleImage(article: PublicArticle) {
  return article.heroImageUrl || "/vd-noticias-logo.png";
}

function readingTime(article: PublicArticle) {
  return Math.max(2, Math.ceil(article.body.trim().split(/\s+/).length / 210));
}

function StoryCard({ article, priority = false }: { article: PublicArticle; priority?: boolean }) {
  return (
    <article className="vd-story-card">
      <a href={`/noticia/${article.slug}`}>
        <EditorialMedia src={articleImage(article)} alt={article.title} priority={priority} />
        <span className="kicker">{sectionLabel(article.categorySlug)}</span>
        <h3>{article.title}</h3>
      </a>
      <p>{article.summary}</p>
    </article>
  );
}


export default async function Home() {
  const [published, uploadedVideos, broadcastHub, reels] = await Promise.all([
    getPublishedArticles(undefined, 100),
    getRecentVideos(8),
    getBroadcastHub(),
    getReels(12),
  ]);
  const [middleAd, mostRead] = await Promise.all([getActiveAds(["homepage-middle"]).then((ads) => ads["homepage-middle"]), getMostRead(7, 5)]);
  const activePoll = await getActivePoll();
  // Principal: la destacada más reciente de las últimas 24 horas; si no hay, la noticia más reciente.
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const publishedTime = (value: string | null | undefined) => { const t = Date.parse(value ? (value.includes("T") ? value : `${value.replace(" ", "T")}Z`) : ""); return Number.isNaN(t) ? 0 : t; };
  const lead = published.find((article) => article.isFeatured && publishedTime(article.publishedAt) >= dayAgo) || published[0];
  const secondary = published.filter((article) => article.slug !== lead?.slug).slice(0, 4);
  const breaking = published.find((article) => article.isBreaking) || lead;
  const toHomeStory = (article: PublicArticle): HomeStory => ({ slug: article.slug, title: article.title, summary: article.summary, image: articleImage(article), publishedAt: article.publishedAt });
  const homeSections: Record<string, HomeStory[]> = Object.fromEntries(HOME_SECTIONS.map(({ slug }) => [slug, published.filter((article) => article.categorySlug === slug).map(toHomeStory)]));
  if (!(await getOpinionActive())) homeSections.opinion = [];
  const opinionArticles = published.filter((article) => article.categorySlug === "opinion").slice(0, 4);
  const opinionAuthors: Record<string, string> = Object.fromEntries(await Promise.all(opinionArticles.map(async (article) => [article.slug, await getArticleAuthorName(article.authorEmail)] as const)));
  // «Lo que tienes que saber hoy»: primero las destacadas de las últimas 24 h, luego las más recientes.
  const briefingTime = (value: string | null | undefined) => {
    if (!value) return "";
    const date = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
    if (Number.isNaN(date.getTime())) return "";
    const sameDay = new Intl.DateTimeFormat("es-DO", { dateStyle: "short", timeZone: "America/Santo_Domingo" });
    return sameDay.format(date) === sameDay.format(new Date())
      ? new Intl.DateTimeFormat("es-DO", { hour: "numeric", minute: "2-digit", timeZone: "America/Santo_Domingo" }).format(date)
      : new Intl.DateTimeFormat("es-DO", { day: "numeric", month: "short", timeZone: "America/Santo_Domingo" }).format(date);
  };
  const recent = published.filter((article) => article.categorySlug !== "opinion").slice(0, 12);
  const briefing = [...recent.filter((article) => article.isFeatured), ...recent.filter((article) => !article.isFeatured)]
    .slice(0, 5)
    .map((article) => ({ slug: article.slug, title: article.title, summary: article.summary, category: article.categorySlug, image: articleImage(article), time: briefingTime(article.publishedAt) }));
  const latestStageArticles = published.slice(0, 8).map((article) => ({
    slug: article.slug,
    title: article.title,
    summary: article.summary,
    category: sectionLabels[article.categorySlug] || article.categorySlug,
    categorySlug: article.categorySlug,
    image: articleImage(article),
    time: article.publishedAt ? new Date(article.publishedAt).toLocaleTimeString("es-DO", { hour: "numeric", minute: "2-digit", timeZone: "America/Santo_Domingo" }) : "Ahora",
    publishedAt: article.publishedAt,
    readingMinutes: readingTime(article),
  }));
  // Mapa Pulso RD: provincia marcada por el editor o detectada en el texto.
  const pulsoData: PulsoData = {};
  for (const article of published) {
    const province = isProvinceSlug(article.province) ? article.province : detectProvince(article);
    if (!province) continue;
    (pulsoData[province] ??= []).push({ slug: article.slug, title: article.title, section: sectionLabels[article.categorySlug] || article.categorySlug });
  }
  const organizationSchema = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "NewsMediaOrganization", "@id": `${SITE_URL}/#organization`, name: PUBLISHER_NAME, alternateName: [SITE_NAME, "Visión Dominicana", "VD"], url: `${SITE_URL}/`, sameAs: SOCIAL_PROFILES, logo: { "@type": "ImageObject", url: absoluteUrl("/vd-logo-cuadrado.png"), width: 1080, height: 1080 }, publishingPrinciples: absoluteUrl("/terminos"), ethicsPolicy: absoluteUrl("/terminos#etica"), correctionsPolicy: absoluteUrl("/terminos#correcciones"), email: EMAILS.contacto, contactPoint: [{ "@type": "ContactPoint", contactType: "newsroom", email: EMAILS.redaccion, url: absoluteUrl("/contacto"), availableLanguage: ["es"] }, { "@type": "ContactPoint", contactType: "advertising", email: EMAILS.publicidad, url: absoluteUrl("/publicidad"), availableLanguage: ["es"] }] },
      { "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: PUBLISHER_NAME, alternateName: [SITE_NAME, "Visión Dominicana", "visiondominicanatv.com"], description: SITE_DESCRIPTION, publisher: { "@id": `${SITE_URL}/#organization` }, inLanguage: "es-DO", potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/buscar?q={search_term_string}` }, "query-input": "required name=search_term_string" } },
    ],
  };

  return (
    <main className="public-site">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema).replace(/</g, "\\u003c") }} />
      <PageHeader active="Portada" showAd />

      {breaking && <section className="news-alert"><div className="container news-alert-inner"><strong>ÚLTIMA HORA</strong><a href={`/noticia/${breaking.slug}`}>{breaking.title}</a><time dateTime={breaking.publishedAt || undefined}>Ahora</time></div></section>}

      <div className="container front-page">
        {lead ? (
          <section className="front-grid" aria-labelledby="portada-heading">
            <h1 id="portada-heading" className="sr-only">Portada de VD Noticias</h1>
            <article className="front-lead">
              <a href={`/noticia/${lead.slug}`}><div className="front-lead-media"><EditorialMedia src={articleImage(lead)} alt={lead.title} priority /><span className="kicker">{sectionLabel(lead.categorySlug)}</span></div><h2>{lead.title}</h2></a>
              <p>{lead.summary}</p><div className="editorial-meta"><b>Redacción VD Noticias</b><span>{readingTime(lead)} min de lectura</span></div>
            </article>
            <div className="front-secondary">
              {secondary.slice(0, 3).map((article) => <StoryCard article={article} key={article.slug} />)}
            </div>
            <aside className="front-most-read front-visual-selection"><header><span>RECOMENDADAS</span><h2>Selección editorial</h2></header><div className="front-curated-grid">{published.slice(5, 9).map((article) => <article key={article.slug}><a href={`/noticia/${article.slug}`}><EditorialMedia src={articleImage(article)} alt={article.title} /><div><span className="kicker">{sectionLabel(article.categorySlug)}</span><h3>{article.title}</h3><p>{article.summary}</p></div></a></article>)}</div><a className="all-link" href="/seccion/ultimas">Ver todas las noticias</a></aside>
          </section>
        ) : <section className="empty-publication"><span>VD NOTICIAS</span><h1>La próxima edición está en preparación</h1><p>La redacción publicará aquí las informaciones verificadas.</p></section>}

        {latestStageArticles.length > 4 && <LatestNewsStage articles={latestStageArticles} />}
      </div>

      {reels.length > 0 && <section className="vd-reels" aria-labelledby="vd-reels-title"><div className="container">
        <header className="vd-reels-head"><div><span><i aria-hidden="true" /> VD REELS</span><h2 id="vd-reels-title">Las noticias en video</h2></div><nav><a href="/reels">Ver todos los reels</a><a className="vd-reels-ig" href="https://www.instagram.com/visiondominicanatv/" target="_blank" rel="noopener noreferrer">@visiondominicanatv</a></nav></header>
        <ReelsStrip reels={reels} />
      </div></section>}

      {mostRead.length >= 3 && <div className="container"><MostRead articles={mostRead} /></div>}

      {activePoll && <div className="container"><PollWidget poll={activePoll} variant="wide" /></div>}

      <div className="container"><PulsoRDMap data={pulsoData} /></div>

      <BroadcastHub data={broadcastHub} videos={uploadedVideos} />

      <div className="container front-page-after-media">
        {briefing.length >= 3 && <SmartBriefing articles={briefing} />}
        {middleAd && <AdSlot ad={middleAd} variant="leaderboard" />}
      </div>

      <div className="container complete-newspaper"><HomeSections sections={homeSections} authors={opinionAuthors} /></div>


      <section className="newsletter pro-newsletter" id="boletin"><div className="container newsletter-inner"><div><span>EL RESUMEN VD</span><h2>Lo esencial, directo a tu correo</h2><p>Noticias verificadas, contexto y las claves del día. Puedes darte de baja cuando quieras.</p></div><NewsletterForm /></div></section>
      <PageFooter />
    </main>
  );
}
