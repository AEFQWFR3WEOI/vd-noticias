"use client";
import { getPoster } from "../lib/video-poster";
/* eslint-disable @next/next/no-img-element, @next/next/no-html-link-for-pages */

import { useEffect, useState } from "react";
import { getMediaKind } from "./EditorialMedia";

export type LatestStageArticle = {
  slug: string;
  title: string;
  summary: string;
  category: string;
  categorySlug: string;
  image: string;
  time: string;
  publishedAt?: string | null;
  readingMinutes: number;
};

export default function LatestNewsStage({ articles }: { articles: LatestStageArticle[] }) {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [touchStart, setTouchStart] = useState<number | null>(null);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (paused || reducedMotion || articles.length < 2) return;
    const timer = window.setInterval(() => setCurrent((value) => (value + 1) % articles.length), 7000);
    return () => window.clearInterval(timer);
  }, [articles.length, paused, reducedMotion]);

  if (!articles.length) return null;
  const active = articles[current];
  const mediaKind = getMediaKind(active.image);

  function goTo(index: number) {
    setCurrent((index + articles.length) % articles.length);
  }

  function finishSwipe(end: number) {
    if (touchStart === null) return;
    const distance = touchStart - end;
    if (Math.abs(distance) > 45) goTo(current + (distance > 0 ? 1 : -1));
    setTouchStart(null);
  }

  return (
    <section className="latest-stage-section" aria-labelledby="latest-stage-title">
      <header className="latest-stage-heading">
        <div><span>MINUTO A MINUTO</span><h2 id="latest-stage-title">Últimas noticias</h2></div>
        <div><small>{String(current + 1).padStart(2, "0")} / {String(articles.length).padStart(2, "0")}</small><a href="/seccion/ultimas">Ver todas <span aria-hidden="true">→</span></a></div>
      </header>

      <div
        className="latest-stage"
        role="region"
        aria-roledescription="carrusel"
        aria-label="Últimas noticias destacadas"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") goTo(current - 1);
          if (event.key === "ArrowRight") goTo(current + 1);
        }}
        onTouchStart={(event) => setTouchStart(event.touches[0].clientX)}
        onTouchEnd={(event) => finishSwipe(event.changedTouches[0].clientX)}
      >
        <div className="latest-stage-progress" aria-hidden="true">
          {!paused && !reducedMotion && <i key={current} />}
        </div>
        <div className="latest-stage-media" key={`media-${active.slug}`}>
          {mediaKind === "video" && !getPoster(active.image) ? (
            <video src={active.image.replace(/[?&]poster=[^&]*/, "")} muted autoPlay loop playsInline preload="metadata" aria-label={`Video: ${active.title}`} />
          ) : (
            <img src={getPoster(active.image) ?? active.image} alt={active.title} width="1600" height="900" loading={current === 0 ? "eager" : "lazy"} fetchPriority={current === 0 ? "high" : "auto"} />
          )}
        </div>
        {mediaKind === "video" && <i className="vd-video-badge latest-stage-badge" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>VIDEO</i>}
        <div className="latest-stage-shade" aria-hidden="true" />
        <article className={`latest-stage-story ${active.title.length > 95 ? "is-xlong" : active.title.length > 65 ? "is-long" : ""}`.trim()} key={`story-${active.slug}`} aria-live="polite">
          <div className="latest-stage-meta"><a href={`/seccion/${active.categorySlug}`}>{active.category}</a><time dateTime={active.publishedAt || undefined}>{active.time}</time></div>
          <h3><a href={`/noticia/${active.slug}`}>{active.title}</a></h3>
          <p>{active.summary}</p>
          <a className="latest-stage-cta" href={`/noticia/${active.slug}`}>Leer noticia completa</a>
        </article>
        <div className="latest-stage-controls" aria-label="Controles del carrusel">
          <button type="button" onClick={() => goTo(current - 1)} aria-label="Noticia anterior"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
          <button className="latest-stage-pause" type="button" onClick={() => setPaused((value) => !value)} aria-label={paused ? "Reanudar cambio automático" : "Pausar cambio automático"}>{paused ? <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg> : <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="6.5" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" /><rect x="13.9" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" /></svg>}</button>
          <button type="button" onClick={() => goTo(current + 1)} aria-label="Noticia siguiente"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
        </div>
      </div>

      <nav className="latest-stage-rail" aria-label="Seleccionar última noticia">
        {articles.map((article, index) => (
          <button className={index === current ? "active" : ""} type="button" onClick={() => goTo(index)} aria-current={index === current ? "true" : undefined} key={article.slug}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            {getMediaKind(article.image) === "video" ? <span className="latest-stage-thumb is-video" aria-hidden="true">{getPoster(article.image) ? <img src={getPoster(article.image)!} alt="" width="180" height="110" loading="lazy" /> : <video src={`${article.image.replace(/[?&]poster=[^&]*/, "")}#t=0.5`} muted playsInline preload="metadata" />}<i>▶</i></span> : <img src={article.image} alt="" width="180" height="110" loading="lazy" />}
            <div><small>{article.category}</small><b>{article.title}</b></div>
          </button>
        ))}
      </nav>
      <p className="latest-stage-hint">Se actualiza automáticamente · Desliza o usa las flechas para explorar</p>
    </section>
  );
}
