/* eslint-disable @next/next/no-img-element */
import { getPoster } from "../lib/video-poster";

type Props = {
  src: string;
  alt?: string;
  className?: string;
  controls?: boolean;
  priority?: boolean;
};

export function getMediaKind(src: string) {
  try {
    const kind = new URL(src, "https://vd.local").searchParams.get("kind");
    return kind === "video" || kind === "audio" || kind === "document" ? kind : "image";
  } catch {
    return "image";
  }
}

export default function EditorialMedia({ src, alt = "", className = "", controls = false, priority = false }: Props) {
  const kind = getMediaKind(src);
  const mediaClass = `editorial-media-element ${className}`.trim();
  if (kind === "video") {
    const poster = getPoster(src);
    if (poster && !controls) return <img className={`${mediaClass} is-video-poster`} src={poster} alt={alt} width={1200} height={675} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" />;
    return <video className={mediaClass} src={controls || poster ? src : `${src}#t=0.5`} poster={poster ?? undefined} controls={controls} muted={!controls} playsInline preload="metadata" />;
  }
  if (kind === "audio") return <div className={`editorial-audio-element ${className}`.trim()}><span>VD AUDIO</span><audio src={src} controls preload="metadata" /></div>;
  if (kind === "document") return <a className={`editorial-document-element ${className}`.trim()} href={src} target="_blank" rel="noreferrer"><span>PDF</span><b>Abrir documento</b></a>;
  return <img className={mediaClass} src={src} alt={alt} width={1200} height={675} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" />;
}
