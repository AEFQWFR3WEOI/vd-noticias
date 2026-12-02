/**
 * Portada de un video: se guarda dentro de la misma dirección del video como
 * parámetro «poster», por ejemplo /api/media/12?kind=video&poster=%2Fapi%2Fmedia%2F57
 * Así no hace falta cambiar la base de datos.
 */
function parse(src: string) {
  try { return new URL(src, "https://vd.local"); } catch { return null; }
}

export function isVideoUrl(src: string | null | undefined) {
  return parse(src || "")?.searchParams.get("kind") === "video";
}

export function getPoster(src: string | null | undefined) {
  const poster = parse(src || "")?.searchParams.get("poster") || "";
  return /^(\/api\/media\/\d+(\?kind=image)?|https:\/\/[^\s"'<>]+)$/.test(poster) ? poster : null;
}

export function withPoster(src: string, poster: string | null) {
  const url = parse(src);
  if (!url) return src;
  if (poster) url.searchParams.set("poster", poster); else url.searchParams.delete("poster");
  const relative = src.startsWith("/");
  return relative ? `${url.pathname}${url.search}` : url.toString();
}

/** Imagen para compartir (Facebook, WhatsApp, Google): la portada si es video. */
export function shareImageFor(src: string | null | undefined) {
  if (!src) return null;
  if (isVideoUrl(src)) return getPoster(src);
  return src;
}
