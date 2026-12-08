// Imágenes para las notas del agente IA.
//
// Orden de búsqueda (se usa la primera opción que funcione):
//   1. Foto oficial de la misma noticia: Presidencia, Policía, DNCD, ministerios,
//      Senado, Cámara de Diputados, JCE, COE, Procuraduría.
//   2. Fotos de uso libre de Wikimedia Commons de las personas públicas que
//      aparecen en la noticia; si no están, del lugar o la institución.
//   3. Si hay 2 o 3 imágenes, se arma un collage (sin logo).
//   4. Si no hay nada que corresponda, la nota queda sin foto para el editor.

import { parseFeed, parseHomepageLinks, similarity, titleTokens, type FeedItem, type NewsSource } from "./news-agent";

/* eslint-disable @typescript-eslint/no-explicit-any */
const USER_AGENT = "VDNoticiasBot/1.0 (https://visiondominicanatv.com; redaccion@visiondominicanatv.com)";

// Instituciones que publican fotos para la prensa (además de las fuentes de noticias oficiales).
export const OFFICIAL_IMAGE_SOURCES: NewsSource[] = [
  { id: "senado", name: "Senado de la República", home: "https://www.senadord.gob.do", feeds: ["https://www.senadord.gob.do/feed/"], official: true },
  { id: "camara", name: "Cámara de Diputados", home: "https://www.camaradediputados.gob.do", feeds: ["https://www.camaradediputados.gob.do/feed/"], official: true },
  { id: "jce", name: "Junta Central Electoral", home: "https://jce.gob.do", feeds: ["https://jce.gob.do/feed/"], official: true },
  { id: "coe", name: "COE", home: "https://coe.gob.do", feeds: ["https://coe.gob.do/feed/"], official: true },
  { id: "pgr", name: "Procuraduría General de la República", home: "https://pgr.gob.do", feeds: ["https://pgr.gob.do/feed/"], official: true },
  { id: "mip", name: "Ministerio de Interior y Policía", home: "https://mip.gob.do", feeds: ["https://mip.gob.do/feed/"], official: true },
  { id: "salud", name: "Ministerio de Salud Pública", home: "https://msp.gob.do", feeds: ["https://msp.gob.do/feed/"], official: true },
  { id: "minerd", name: "Ministerio de Educación", home: "https://www.minerd.gob.do", feeds: ["https://www.minerd.gob.do/feed/"], official: true },
  { id: "mopc", name: "Ministerio de Obras Públicas", home: "https://www.mopc.gob.do", feeds: ["https://www.mopc.gob.do/feed/"], official: true },
  { id: "mide", name: "Ministerio de Defensa", home: "https://mide.gob.do", feeds: ["https://mide.gob.do/feed/"], official: true },
  { id: "mitur", name: "Ministerio de Turismo", home: "https://www.mitur.gob.do", feeds: ["https://www.mitur.gob.do/feed/"], official: true },
  { id: "hacienda", name: "Ministerio de Hacienda", home: "https://www.hacienda.gob.do", feeds: ["https://www.hacienda.gob.do/feed/"], official: true },
  { id: "mirex", name: "Ministerio de Relaciones Exteriores", home: "https://mirex.gob.do", feeds: ["https://mirex.gob.do/feed/"], official: true },
];

// Lienzo oscuro de 1200x675 para los collages.
const CANVAS_PNG = "iVBORw0KGgoAAAANSUhEUgAABLAAAAKjCAIAAACC0WGXAAAM80lEQVR42u3XMQEAAAQAQWQw6J9UCZu7CL99dk8AAADwT0kAAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAMAQSgAAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAwBBKAAAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAA4sEHsBYYWBlqBAAAAAElFTkSuQmCC";

export type FoundImage = { url: string; credit: string };
export type ImageEnv = { DB: any; BUCKET?: any; IMAGES?: any };

async function get(url: string, accept = "text/html,application/xml;q=0.9,*/*;q=0.8") {
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT, accept }, redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

// ---------- 1. foto oficial ----------

export function extractOgImage(html: string, pageUrl: string) {
  const tagMatch = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>/i)?.[0];
  const content = tagMatch?.match(/content=["']([^"']+)["']/i)?.[1];
  if (!content) return null;
  let url: string;
  try { url = new URL(content.replace(/&amp;/g, "&"), pageUrl).href; } catch { return null; }
  if (/logo|favicon|default|placeholder|share-image|escudo/i.test(url)) return null;
  return url;
}

async function listOfficialItems(source: NewsSource): Promise<FeedItem[]> {
  for (const feed of source.feeds) {
    try {
      const items = parseFeed(await (await get(feed)).text(), source);
      if (items.length) return items;
    } catch { /* se prueba la portada */ }
  }
  try { return parseHomepageLinks(await (await get(source.home)).text(), source); } catch { return []; }
}

async function ogImageOf(item: FeedItem) {
  try { return extractOgImage(await (await get(item.link)).text(), item.link); } catch { return null; }
}

export async function findOfficialPhoto(storyItems: FeedItem[], storyTitle: string): Promise<FoundImage | null> {
  for (const item of storyItems.filter((candidate) => candidate.official)) {
    const url = await ogImageOf(item);
    if (url) return { url, credit: `Foto: ${item.sourceName}` };
  }
  const tokens = titleTokens([storyTitle, ...storyItems.map((item) => item.title)].join(" "));
  const lists = await Promise.all(OFFICIAL_IMAGE_SOURCES.map((source) => listOfficialItems(source).catch(() => [])));
  const matches = lists.flat()
    .filter((item) => item.date === null || Date.now() - item.date < 48 * 3600_000)
    .map((item) => ({ item, score: similarity(titleTokens(item.title), tokens) }))
    .filter((match) => match.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  for (const { item } of matches) {
    const url = await ogImageOf(item);
    if (url) return { url, credit: `Foto: ${item.sourceName}` };
  }
  return null;
}

// ---------- 2. Wikimedia Commons (solo licencias libres) ----------

const FREE_LICENSE = /^(cc0|public domain|dominio p[úu]blico|pd|cc[- ]by(-sa)?([- ][\d.]+)?)/i;

function commonsCredit(meta: any) {
  const clean = (value?: { value?: string }) => (value?.value ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const license = clean(meta?.LicenseShortName);
  if (!license || !FREE_LICENSE.test(license) || /\b(nc|nd)\b/i.test(license)) return null;
  const artist = clean(meta?.Artist).slice(0, 80) || "Autor desconocido";
  return `${artist} / Wikimedia Commons (${license})`;
}

async function commonsFile(fileName: string): Promise<FoundImage | null> {
  const api = `https://commons.wikimedia.org/w/api.php?action=query&format=json&titles=${encodeURIComponent(`File:${fileName}`)}&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=1200`;
  const data = await (await get(api, "application/json")).json() as any;
  const page = Object.values(data?.query?.pages ?? {})[0] as any;
  const info = page?.imageinfo?.[0];
  if (!info || page.missing !== undefined || (info.width ?? 0) < 400) return null;
  const credit = commonsCredit(info.extmetadata);
  return credit ? { url: info.thumburl || info.url, credit } : null;
}

// Retrato de una persona pública: la foto principal de su artículo en Wikipedia,
// solo si el artículo es de esa persona y la foto es de uso libre.
export async function personPhoto(name: string): Promise<FoundImage | null> {
  for (const lang of ["es", "en"]) {
    const api = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=${encodeURIComponent(name)}&gsrlimit=1&prop=pageimages&piprop=name`;
    const data = await (await get(api, "application/json")).json().catch(() => null) as any;
    const page = Object.values(data?.query?.pages ?? {})[0] as any;
    if (!page?.pageimage || similarity(titleTokens(page.title ?? ""), titleTokens(name)) < 0.6) continue;
    const found = await commonsFile(page.pageimage).catch(() => null);
    if (found) return found;
  }
  return null;
}

// Lugar o institución (Palacio Nacional, Congreso, una provincia...).
export async function placePhoto(query: string): Promise<FoundImage | null> {
  const api = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}&gsrlimit=6&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=1200`;
  const data = await (await get(api, "application/json")).json() as any;
  const pages = Object.values(data?.query?.pages ?? {}).sort((a: any, b: any) => (a.index ?? 0) - (b.index ?? 0)) as any[];
  for (const page of pages) {
    const info = page?.imageinfo?.[0];
    if (!info || (info.width ?? 0) < 800 || info.width < info.height) continue;
    const credit = commonsCredit(info.extmetadata);
    if (credit) return { url: info.thumburl || info.url, credit };
  }
  return null;
}

// ---------- 3. guardar y armar el collage ----------

async function download(url: string) {
  const response = await get(url, "image/avif,image/webp,image/jpeg,image/png,*/*;q=0.5");
  const type = response.headers.get("content-type") ?? "";
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!type.startsWith("image/") || type.includes("svg") || bytes.length < 8000 || bytes.length > 12 * 1024 * 1024) throw new Error("Imagen no válida");
  return { bytes, type };
}

const stream = (bytes: Uint8Array) => new Response(bytes as unknown as BodyInit).body as ReadableStream;
const canvas = () => Uint8Array.from(atob(CANVAS_PNG), (char) => char.charCodeAt(0));

// Posiciones del collage en un lienzo de 1200x675 (separación de 4 px).
const LAYOUTS: Record<number, { left: number; top: number; width: number; height: number }[]> = {
  2: [{ left: 0, top: 0, width: 598, height: 675 }, { left: 602, top: 0, width: 598, height: 675 }],
  3: [{ left: 0, top: 0, width: 796, height: 675 }, { left: 800, top: 0, width: 400, height: 336 }, { left: 800, top: 340, width: 400, height: 335 }],
};

export async function composeImage(images: any, files: { bytes: Uint8Array; type: string }[]) {
  if (!images) return files[0];
  if (files.length === 1) {
    const result = await images.input(stream(files[0].bytes)).transform({ width: 1200, height: 675, fit: "cover" }).output({ format: "image/jpeg", quality: 85 });
    return { bytes: new Uint8Array(await result.response().arrayBuffer()), type: "image/jpeg" };
  }
  const layout = LAYOUTS[Math.min(files.length, 3)];
  let collage = images.input(stream(canvas()));
  layout.forEach((slot, index) => {
    const piece = images.input(stream(files[index].bytes)).transform({ width: slot.width, height: slot.height, fit: "cover", gravity: "auto" });
    collage = collage.draw(piece, { left: slot.left, top: slot.top });
  });
  const result = await collage.output({ format: "image/jpeg", quality: 85 });
  return { bytes: new Uint8Array(await result.response().arrayBuffer()), type: "image/jpeg" };
}

async function storeImage(env: ImageEnv, file: { bytes: Uint8Array; type: string }, title: string, credit: string, uploadedBy: string) {
  const extension = file.type.includes("png") ? "png" : file.type.includes("webp") ? "webp" : "jpg";
  const objectKey = `media/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-agente.${extension}`;
  await env.BUCKET.put(objectKey, file.bytes, { httpMetadata: { contentType: file.type } });
  const row = await env.DB.prepare(`INSERT INTO media_assets (object_key, filename, content_type, size, alt_text, uploaded_by) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(objectKey, `agente-${Date.now()}.${extension}`, file.type, file.bytes.length, `${title} — ${credit}`.slice(0, 500), uploadedBy).first();
  return `/api/media/${row.id}?kind=image`;
}

export type StoryForImage = { title: string; items: FeedItem[]; people: string[]; place: string };

export async function findArticleImage(env: ImageEnv, story: StoryForImage, uploadedBy: string): Promise<{ heroImageUrl: string; credit: string } | null> {
  if (!env.BUCKET) return null;

  // 1. Foto oficial de la noticia: va sola, sin collage.
  const official = await findOfficialPhoto(story.items, story.title).catch(() => null);
  if (official) {
    try {
      const file = await composeImage(env.IMAGES, [await download(official.url)]).catch(async () => download(official.url));
      return { heroImageUrl: await storeImage(env, file, story.title, official.credit, uploadedBy), credit: official.credit };
    } catch { /* se sigue con Wikimedia */ }
  }

  // 2. Personas públicas y, si faltan, el lugar o la institución.
  const found: FoundImage[] = [];
  for (const name of story.people.slice(0, 3)) {
    const photo = await personPhoto(name).catch(() => null);
    if (photo && !found.some((other) => other.url === photo.url)) found.push(photo);
  }
  if (found.length < 2 && story.place) {
    const photo = await placePhoto(story.place).catch(() => null);
    if (photo && !found.some((other) => other.url === photo.url)) found.push(photo);
  }
  const files: { bytes: Uint8Array; type: string }[] = [];
  const credits: string[] = [];
  for (const photo of found) {
    try { files.push(await download(photo.url)); credits.push(photo.credit); } catch { /* se omite */ }
  }
  if (!files.length) return null;

  // 3. Collage (2 o 3 fotos) o foto sola. Si el collage falla, se usa la primera.
  let file: { bytes: Uint8Array; type: string };
  let usedCredits = credits;
  try { file = await composeImage(env.IMAGES, files); } catch { file = files[0]; usedCredits = credits.slice(0, 1); }
  const credit = `${usedCredits.length > 1 ? "Fotos" : "Foto"}: ${usedCredits.join("; ")}`;
  return { heroImageUrl: await storeImage(env, file, story.title, credit, uploadedBy), credit };
}
