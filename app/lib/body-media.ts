/**
 * Fotos y videos dentro del texto de una noticia.
 * Cada uno va en su propia línea con el formato:
 *   [[media:URL|descripción|crédito]]
 */
export type BodyMedia = { src: string; caption: string; credit: string };

const MEDIA_LINE = /^\[\[media:([^|\]]+)(?:\|([^|\]]*))?(?:\|([^\]]*))?\]\]$/;

export function parseMediaLine(line: string): BodyMedia | null {
  const match = MEDIA_LINE.exec(line.trim());
  if (!match) return null;
  const src = match[1].trim();
  if (!/^(\/api\/media\/\d+(\?kind=(image|video|audio))?|https:\/\/[^\s"'<>]+)$/.test(src)) return null;
  return { src, caption: (match[2] ?? "").trim(), credit: (match[3] ?? "").trim() };
}

export function mediaLine(media: BodyMedia) {
  const clean = (value: string) => value.replace(/[|\]\n]/g, " ").trim();
  return `[[media:${media.src}|${clean(media.caption)}|${clean(media.credit)}]]`;
}

/** Quita las líneas de fotos/videos (para contar palabras, narrar, resumir). */
export function stripMediaLines(body: string) {
  return body.split("\n").filter((line) => !MEDIA_LINE.test(line.trim())).join("\n");
}
