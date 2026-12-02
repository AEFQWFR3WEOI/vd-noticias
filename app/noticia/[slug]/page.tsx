/* eslint-disable @next/next/no-html-link-for-pages, @next/next/no-img-element */
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { parseMediaLine, stripMediaLines, type BodyMedia } from "../../lib/body-media";
import EditorialMedia, { getMediaKind } from "../../components/EditorialMedia";
import { PageFooter, PageHeader } from "../../components/PageChrome";
import ListenSummary from "../../components/ListenSummary";
import AdSlot from "../../components/AdSlot";
import ShareButtons from "../../components/ShareButtons";
import { BRAND_ICONS } from "../../lib/brand-icons";
import { getActiveAds } from "../../lib/ads";
import MostRead from "../../components/MostRead";
import PollWidget from "../../components/PollWidget";
import { getActivePoll } from "../../lib/polls";
import { getMostRead } from "../../lib/analytics";
import { isSpeechEnabled } from "../../lib/speech";
import { isIndexableArticle, wordCount } from "../../lib/editorial-quality";
import { getArticleAuthorName, getArticleWithCanonical, getPublishedArticles } from "../../lib/public-content";
import { WHATSAPP_CHANNEL_URL, absoluteUrl, DEFAULT_SHARE_IMAGE, formatPublishedDate, PUBLISHER_NAME, SITE_NAME, SITE_URL } from "../../lib/site-config";
import { sectionLabel } from "../../lib/section-labels";

type Props = { params: Promise<{ slug: string }> };
type Source = { name: string; url?: string };

type BodyBlock = { kind: "p"; text: string } | ({ kind: "media" } & BodyMedia);

function parseArticleBody(body: string) {
  const blocks: BodyBlock[] = [];
  const sources: Source[] = [];
  for (const block of body.split(/\n+/).map((value) => value.trim()).filter(Boolean)) {
    if (block.startsWith("Fuente consultada:")) {
      const [name, url] = block.replace("Fuente consultada:", "").split("|").map((value) => value.trim());
      sources.push({ name, url: /^https?:\/\//.test(url || "") ? url : undefined });
      continue;
    }
    const media = parseMediaLine(block);
    if (media) blocks.push({ kind: "media", ...media });
    else if (!block.startsWith("[[media:")) blocks.push({ kind: "p", text: block });
  }
  return { blocks, sources };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await getArticleWithCanonical(slug);
  if (!result) return { title: "Noticia no encontrada", robots: { index: false, follow: false } };
  const { article, canonical } = result;
  const title = article.seoTitle || article.title;
  const description = article.seoDescription || article.summary;
  const canonicalPath = `/noticia/${canonical.slug}`;
  const image = article.heroImageUrl ? absoluteUrl(article.heroImageUrl) : DEFAULT_SHARE_IMAGE;
  const indexable = isIndexableArticle(article) && canonical.slug === slug;
  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    authors: [{ name: "Redacción VD Noticias", url: "/autores/redaccion-vd-noticias" }],
    keywords: [article.categorySlug, "República Dominicana", "VD Noticias", ...article.title.split(/\s+/).filter((word) => word.length > 6).slice(0, 6)],
    openGraph: { type: "article", url: canonicalPath, siteName: SITE_NAME, locale: "es_DO", title, description, publishedTime: article.publishedAt || article.createdAt, modifiedTime: article.updatedAt, section: article.categorySlug, authors: [absoluteUrl("/autores/redaccion-vd-noticias")], images: [{ url: image, alt: article.title }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
    robots: { index: indexable, follow: true, googleBot: { index: indexable, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
    other: { "news_keywords": `${article.categorySlug}, República Dominicana, VD Noticias` },
  };
}


function timeAgo(value?: string | null) {
  if (!value) return "Reciente";
  const date = new Date(value);
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (Number.isNaN(minutes)) return "Reciente";
  if (minutes < 60) return `Hace ${Math.max(1, minutes)} min`;
  if (minutes < 24 * 60) return `Hace ${Math.round(minutes / 60)} h`;
  return new Intl.DateTimeFormat("es-DO", { day: "numeric", month: "short", timeZone: "America/Santo_Domingo" }).format(date).replace(".", "");
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const result = await getArticleWithCanonical(slug);
  if (!result) notFound();
  if (result.canonical.slug !== slug) permanentRedirect(`/noticia/${result.canonical.slug}`);
  const article = result.article;
  const { blocks, sources } = parseArticleBody(article.body);
  const paragraphNumber = blocks.map((_, index) => blocks.slice(0, index + 1).filter((block) => block.kind === "p").length - 1);
  const mediaKind = getMediaKind(article.heroImageUrl || "");
  const titleSize = article.title.length > 115 ? "article-title--extra-long" : article.title.length > 78 ? "article-title--long" : article.title.length > 55 ? "article-title--medium" : "";
  const [authorName, sameCategory, latestArticles, speechEnabled, ads, mostRead, activePoll] = await Promise.all([
    getArticleAuthorName(article.authorEmail),
    getPublishedArticles(article.categorySlug, 8),
    getPublishedArticles(undefined, 16),
    isSpeechEnabled(),
    getActiveAds(["article-inline", "sidebar-300x600"]),
    getMostRead(7, 6),
    getActivePoll(),
  ]);
  const recommended = [...sameCategory, ...latestArticles].filter((story, index, stories) => story.slug !== slug && stories.findIndex((candidate) => candidate.slug === story.slug) === index).slice(0, 4);
  const storyUrl = `${SITE_URL}/noticia/${article.slug}`;
  const minutes = Math.max(2, Math.ceil(wordCount(stripMediaLines(article.body)) / 210));
  const image = article.heroImageUrl ? absoluteUrl(article.heroImageUrl) : DEFAULT_SHARE_IMAGE;
  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "@id": `${storyUrl}#article`,
    mainEntityOfPage: storyUrl,
    headline: article.title,
    description: article.summary,
    image: [image],
    datePublished: article.publishedAt || article.createdAt,
    dateModified: article.updatedAt,
    articleSection: article.categorySlug,
    inLanguage: "es-DO",
    isAccessibleForFree: true,
    wordCount: wordCount(stripMediaLines(article.body)),
    author: { "@type": authorName === "Redacción VD Noticias" ? "Organization" : "Person", name: authorName, url: absoluteUrl("/autores/redaccion-vd-noticias") },
    publisher: { "@type": "NewsMediaOrganization", "@id": `${SITE_URL}/#organization`, name: PUBLISHER_NAME, logo: { "@type": "ImageObject", url: absoluteUrl("/vd-noticias-logo.png") } },
    citation: sources.flatMap((source) => source.url ? [source.url] : []),
  };
  const breadcrumbSchema = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Portada", item: SITE_URL }, { "@type": "ListItem", position: 2, name: article.categorySlug, item: absoluteUrl(`/seccion/${article.categorySlug}`) }, { "@type": "ListItem", position: 3, name: article.title, item: storyUrl }] };

  return (
    <main className="public-site">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema).replace(/</g, "\\u003c") }} />
      <PageHeader />
      <article className="container article-page pro-article">
        <nav className="breadcrumbs"><a href="/">Portada</a><span>›</span><a href={`/seccion/${article.categorySlug}`}>{article.categorySlug}</a><span>›</span><b>Noticia</b></nav>
        <div className="article-topic-row"><a className="article-category kicker" href={`/seccion/${article.categorySlug}`}>{sectionLabel(article.categorySlug)}</a></div>
        <h1 className={`article-title ${titleSize}`.trim()}>{article.title}</h1>
        <p className="article-deck">{article.summary}</p>{speechEnabled && <ListenSummary slug={article.slug} />}
        <div className="article-byline"><div className="avatar article-avatar"><img src="/vd-noticias-logo.png" alt="VD Noticias" width="96" height="96" /></div><div><b><a href="/autores/redaccion-vd-noticias">{authorName}</a></b><span>Santo Domingo · Publicado <time dateTime={article.publishedAt || article.createdAt}>{formatPublishedDate(article.publishedAt || article.createdAt, true)}</time> · <i>{minutes} min de lectura</i></span>{article.updatedAt !== article.createdAt && <small>Actualizado <time dateTime={article.updatedAt}>{formatPublishedDate(article.updatedAt, true)}</time></small>}</div></div>
        <nav className="vd-share-top" aria-label="Compartir noticia"><ShareButtons variant="bar" url={storyUrl} title={article.title} /></nav>
        {article.heroImageUrl && <figure className={`article-hero-media ${mediaKind}`}><EditorialMedia src={article.heroImageUrl} alt={article.title} controls priority /></figure>}
        <div className="article-layout pro-article-layout">
          <aside className="share-rail vd-share-rail"><ShareButtons variant="rail" url={storyUrl} title={article.title} /></aside>
          <div className="article-body">
            {blocks.map((block, index) => {
              if (block.kind === "media") return <figure key={`m-${index}`} className={`article-inline-media ${getMediaKind(block.src)}`}><EditorialMedia src={block.src} alt={block.caption || article.title} controls />{(block.caption || block.credit) && <figcaption>{block.caption}{block.credit && <span>{block.caption ? " · " : ""}{block.credit}</span>}</figcaption>}</figure>;
              return <div key={`p-${index}`}><p className={paragraphNumber[index] === 0 ? "dropcap" : ""}>{block.text}</p>{paragraphNumber[index] === 2 && ads["article-inline"] && <AdSlot ad={ads["article-inline"]} variant="inline" />}</div>;
            })}
            
            <a className="article-wa-channel" href={WHATSAPP_CHANNEL_URL} target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d={BRAND_ICONS.whatsapp} /></svg><span><b>Recibe las noticias en tu WhatsApp</b><small>Únete gratis al canal de VD Noticias</small></span><em>Unirme</em></a>
          </div>
          <div className="article-side">
          <aside className="most-read vd-latest" aria-labelledby="vd-latest-title">
            <header><h2 id="vd-latest-title"><i aria-hidden="true" />Lo último</h2><a href="/seccion/ultimas">Ver todo</a></header>
            {(() => {
              const items = latestArticles.filter((item) => item.slug !== slug).slice(0, 5);
              const [first, ...rest] = items;
              if (!first) return null;
              return <>
                <a className="vd-latest-feature" href={`/noticia/${first.slug}`}>
                  <EditorialMedia src={first.heroImageUrl || "/vd-noticias-logo.png"} alt={first.title} />
                  <span className="vd-latest-shade" aria-hidden="true" />
                  <span className="vd-latest-feature-text"><em>{sectionLabel(first.categorySlug)}</em><b>{first.title}</b><time>{timeAgo(first.publishedAt)}</time></span>
                </a>
                <ol className="vd-latest-list">
                  {rest.map((item) => <li key={item.slug}><a href={`/noticia/${item.slug}`}><span className="vd-latest-copy"><time>{timeAgo(item.publishedAt)} · {sectionLabel(item.categorySlug)}</time><b>{item.title}</b></span><EditorialMedia src={item.heroImageUrl || "/vd-noticias-logo.png"} alt="" /></a></li>)}
                </ol>
              </>;
            })()}
          </aside>
          {mostRead.filter((item) => item.slug !== article.slug).length >= 3 && <MostRead compact articles={mostRead.filter((item) => item.slug !== article.slug).slice(0, 5)} />}
          {activePoll && <PollWidget poll={activePoll} />}
          {ads["sidebar-300x600"] && <div className="vd-sidebar-ad"><AdSlot ad={ads["sidebar-300x600"]} variant="skyscraper" /></div>}
          </div>
        </div>
        <nav className="article-end vd-topics" id="temas" aria-label="Temas relacionados"><span>Más sobre</span><a href={`/seccion/${article.categorySlug}`}>{sectionLabel(article.categorySlug)}</a><a href="/seccion/nacionales">República Dominicana</a></nav>
      </article>
      {recommended.length > 0 && <section className="container article-recommendations" aria-labelledby="recommendations-heading"><div className="article-recommendations-title"><h2 id="recommendations-heading">Noticias que te pueden interesar</h2><a href={`/seccion/${article.categorySlug}`}>Ver la sección</a></div><div className="article-recommendations-grid">{recommended.map((story) => <article key={story.slug}><a href={`/noticia/${story.slug}`}><EditorialMedia src={story.heroImageUrl || "/vd-noticias-logo.png"} alt={story.title} /><span className="kicker">{sectionLabel(story.categorySlug)}</span><h3>{story.title}</h3><p>{story.summary}</p></a></article>)}</div></section>}
      <PageFooter />
    </main>
  );
}
