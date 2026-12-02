/* eslint-disable @next/next/no-html-link-for-pages */
import EditorialMedia from "./EditorialMedia";
import { sectionLabel } from "../lib/section-labels";

export type BriefingArticle = { slug: string; title: string; summary: string; category: string; image: string; time: string };

/** «Lo que tienes que saber hoy»: las 5 noticias clave del día, para leer en un minuto. */
export function SmartBriefing({ articles }: { articles: BriefingArticle[] }) {
  const items = articles.slice(0, 5);
  if (items.length < 3) return null;
  const today = new Intl.DateTimeFormat("es-DO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Santo_Domingo" }).format(new Date());
  return (
    <section className="vd-essentials" aria-labelledby="vd-essentials-title">
      <header className="vd-essentials-head">
        <div>
          <span className="vd-essentials-kicker"><i aria-hidden="true" />EN 1 MINUTO</span>
          <h2 id="vd-essentials-title">Lo que tienes que saber hoy</h2>
          <p>{today.charAt(0).toUpperCase() + today.slice(1)} · {items.length} noticias clave para estar al día</p>
        </div>
        <a href="/seccion/ultimas">Ver todas las noticias <span aria-hidden="true">→</span></a>
      </header>
      <ol className="vd-essentials-list">
        {items.map((article, index) => (
          <li key={article.slug} className={index === 0 ? "is-first" : undefined}>
            <a href={`/noticia/${article.slug}`}>
              <span className="vd-essentials-media">
                <EditorialMedia src={article.image} alt={article.title} />
                <b aria-hidden="true">{index + 1}</b>
              </span>
              <span className="vd-essentials-copy">
                <em>{sectionLabel(article.category)}{article.time && <time> · {article.time}</time>}</em>
                <strong>{article.title}</strong>
                {index === 0 && <small>{article.summary}</small>}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}
