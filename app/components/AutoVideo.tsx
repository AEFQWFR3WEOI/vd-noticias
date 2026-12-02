"use client";
import { useEffect, useRef } from "react";

type Props = { src: string; poster?: string | null; className?: string; controls?: boolean; badge?: boolean; label?: string };

/**
 * Video que se reproduce solo, en silencio, cuando está a la vista (scroll) o
 * cuando se le pasa el mouse; se pausa al salir. Lleva la etiqueta «VIDEO» en
 * una esquina. Con `controls`, el lector puede activar el sonido.
 */
export default function AutoVideo({ src, poster, className = "", controls = false, badge = true, label }: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    let visible = false;
    const play = () => { if (!controls) video.muted = true; void video.play().catch(() => {}); };
    const pause = () => { if (!video.paused && (!controls || video.muted)) video.pause(); };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.6;
      if (visible) play(); else pause();
    }, { threshold: [0, 0.6, 1] });
    observer.observe(video);
    const enter = () => play();
    const leave = () => { if (!visible) pause(); };
    video.addEventListener("mouseenter", enter);
    video.addEventListener("mouseleave", leave);
    return () => { observer.disconnect(); video.removeEventListener("mouseenter", enter); video.removeEventListener("mouseleave", leave); };
  }, [controls]);

  const source = poster ? src : `${src}#t=0.5`;
  return (
    <div className={`vd-video${controls ? " has-controls" : ""}`}>
      <video
        ref={ref}
        className={`editorial-media-element ${className}`.trim()}
        src={source}
        poster={poster ?? undefined}
        muted
        loop={!controls}
        playsInline
        controls={controls}
        preload={poster ? "none" : "metadata"}
        aria-label={label}
      />
      {badge && <i className="vd-video-badge" aria-hidden="true"><svg viewBox="0 0 24 24" width="11" height="11"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>VIDEO</i>}
    </div>
  );
}
