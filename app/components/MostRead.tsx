import type { MostReadArticle } from "../lib/analytics";
import { sectionLabel } from "../lib/section-labels";
import EditorialMedia, { getMediaKind } from "./EditorialMedia";

export default function MostRead({ articles, compact = false }: { articles: MostReadArticle[]; compact?: boolean }) {
  if (articles.length < 3) return null;
  return <section className={`vd-mostread${compact ? " is-compact" : ""}`} aria-labelledby={compact ? "vd-mostread-side" : "vd-mostread-title"}>
    <header><h2 id={compact ? "vd-mostread-side" : "vd-mostread-title"}><i aria-hidden="true" />Lo más leído</h2>{!compact && <p>Las noticias que más está leyendo República Dominicana esta semana</p>}</header>
    <ol>
      {articles.map((article, index) => <li key={article.slug}><a href={`/noticia/${article.slug}`}>
        <span className="vd-mostread-rank">{index + 1}</span>
        <span className="vd-mostread-copy"><em>{sectionLabel(article.categorySlug)}</em><b>{article.title}</b></span>
        {!compact && article.heroImageUrl && <span className={`vd-mostread-media${getMediaKind(article.heroImageUrl) === "video" ? " is-video" : ""}`}><EditorialMedia src={article.heroImageUrl} /></span>}
      </a></li>)}
    </ol>
  </section>;
}
