// Imágenes para las notas del agente IA.
//
// Orden de búsqueda (se usa la primera opción que funcione):
//   1. Foto del hecho (va en el círculo de la portada): la foto oficial de la
//      misma noticia (Presidencia, Policía, DNCD, ministerios, Senado, Cámara,
//      JCE, COE, Procuraduría); si no hay, Google Imágenes (Serper) con el
//      titular + "República Dominicana", primero de las últimas 24 horas y de
//      los medios de la nota.
//   2. Foto de cada figura pública de la noticia (aunque esté acusada o
//      detenida): Google Imágenes con su nombre completo (retratos). Si Google
//      no da nada útil o falta SERPER_API_KEY: su Instagram (API de Meta), su
//      canal de YouTube o Wikimedia Commons. Nunca de particulares ni menores.
//   3. Si faltan imágenes, el lugar o la institución (Wikimedia Commons).
//   4. Con personas: portada con el diseño VD (ver portada.ts), sin logo.
//      Sin personas: la foto del hecho o la del lugar, sola.
//   5. Si no hay nada que corresponda, la nota queda sin foto para el editor.

import { cutoutPerson, renderPortada, type PreparedPortada } from "./portada";
import { savePortadaRecipe } from "./portada-recipe";
import { rankPortraits } from "./photo-judge";
import { buildCredit, googleEventPhotos, googlePortraits, hostOf, LOGO_PATTERN, type GooglePhoto } from "./google-images";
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
  // Partidos políticos: sus fotos de prensa también se usan directas.
  { id: "pld", name: "Partido de la Liberación Dominicana (PLD)", home: "https://pld.org.do", feeds: ["https://pld.org.do/feed/"], official: true },
  { id: "prm", name: "Partido Revolucionario Moderno (PRM)", home: "https://prm.org.do", feeds: ["https://prm.org.do/feed/"], official: true },
  { id: "fp", name: "Fuerza del Pueblo", home: "https://fuerzadelpueblo.do", feeds: ["https://fuerzadelpueblo.do/feed/"], official: true },
];

// Lienzo oscuro de 1200x675 para los collages.
const CANVAS_PNG = "iVBORw0KGgoAAAANSUhEUgAABLAAAAKjCAIAAACC0WGXAAAM80lEQVR42u3XMQEAAAQAQWQw6J9UCZu7CL99dk8AAADwT0kAAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAMAQSgAAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAwBBKAAAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAAAAQwgAAIAhBAAAwBACAABgCAEAADCEAAAAGEIAAAAMIQAAAIYQAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAgCEEAADAEAIAAGAIAQAAMIQAAAAYQgAAAAwhAAAAhhAAAABDCAAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAAwhAAAABhCAAAADCEAAACGEAAAAEMIAACAIQQAAMAQAgAAYAgBAAA4sEHsBYYWBlqBAAAAAElFTkSuQmCC";

export type FoundImage = { url: string; credit: string };
export type ImageEnv = { DB: any; BUCKET?: any; IMAGES?: any; INSTAGRAM_ACCESS_TOKEN?: string; INSTAGRAM_BUSINESS_ID?: string; YOUTUBE_API_KEY?: string; SERPER_API_KEY?: string; ANTHROPIC_API_KEY?: string; NEWS_AGENT_MODEL?: string };
export type StoryPerson = { name: string; artisticName?: string; instagram?: string };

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
  if (LOGO_PATTERN.test(url)) return null;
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

// ---------- 2b. redes sociales oficiales de la persona ----------

const compact = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

// ¿El nombre de la cuenta corresponde a la persona? (evita tomar la cuenta de otro)
export function sameName(account: string, person: StoryPerson) {
  const target = [person.name, person.artisticName ?? ""].filter(Boolean);
  const accountCompact = compact(account);
  return target.some((name) => {
    const nameCompact = compact(name);
    return nameCompact.length >= 4 && (accountCompact === nameCompact || accountCompact.startsWith(nameCompact) || similarity(titleTokens(account), titleTokens(name)) >= 0.6);
  });
}

// Instagram: API oficial de Meta (Business Discovery). Lee las publicaciones
// públicas de cuentas profesionales usando la cuenta de empresa de VD.
export async function instagramPhoto(env: ImageEnv, person: StoryPerson): Promise<FoundImage | null> {
  const handle = (person.instagram ?? "").replace(/^@/, "").trim();
  if (!env.INSTAGRAM_ACCESS_TOKEN || !env.INSTAGRAM_BUSINESS_ID || !/^[a-z0-9._]{2,30}$/i.test(handle)) return null;
  const fields = `business_discovery.username(${handle}){username,name,followers_count,profile_picture_url,media.limit(12){media_type,media_url,thumbnail_url}}`;
  const api = `https://graph.facebook.com/v21.0/${env.INSTAGRAM_BUSINESS_ID}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(env.INSTAGRAM_ACCESS_TOKEN)}`;
  const data = await (await get(api, "application/json")).json() as any;
  const account = data?.business_discovery;
  if (!account || (account.followers_count ?? 0) < 5000) return null;
  if (!sameName(account.name ?? "", person) && !sameName(account.username ?? "", person)) return null;
  const media = (account.media?.data ?? []) as any[];
  const post = media.find((item) => (item.media_type === "IMAGE" || item.media_type === "CAROUSEL_ALBUM") && item.media_url)
    ?? media.find((item) => item.media_type === "VIDEO" && item.thumbnail_url);
  const url = post?.media_url ?? post?.thumbnail_url ?? account.profile_picture_url;
  return url ? { url, credit: `Instagram @${account.username}` } : null;
}

// YouTube: API oficial. Foto del canal oficial verificado por nombre y tamaño.
export async function youtubePhoto(env: ImageEnv, person: StoryPerson): Promise<FoundImage | null> {
  if (!env.YOUTUBE_API_KEY) return null;
  const query = person.artisticName || person.name;
  const search = await (await get(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&maxResults=3&q=${encodeURIComponent(query)}&key=${env.YOUTUBE_API_KEY}`, "application/json")).json() as any;
  const ids = ((search?.items ?? []) as any[]).filter((item) => sameName(item.snippet?.channelTitle ?? "", person)).map((item) => item.id?.channelId).filter(Boolean);
  if (!ids.length) return null;
  const channels = await (await get(`https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${ids.join(",")}&key=${env.YOUTUBE_API_KEY}`, "application/json")).json() as any;
  const channel = ((channels?.items ?? []) as any[]).sort((a, b) => Number(b.statistics?.subscriberCount ?? 0) - Number(a.statistics?.subscriberCount ?? 0))[0];
  if (!channel || Number(channel.statistics?.subscriberCount ?? 0) < 10000) return null;
  const thumbs = channel.snippet?.thumbnails ?? {};
  const url = (thumbs.high ?? thumbs.medium ?? thumbs.default)?.url;
  return url ? { url: String(url).replace(/=s\d+-/, "=s800-"), credit: `YouTube (${channel.snippet.title})` } : null;
}

async function photoOfPerson(env: ImageEnv, person: StoryPerson) {
  return (await instagramPhoto(env, person).catch(() => null))
    ?? (await youtubePhoto(env, person).catch(() => null))
    ?? (await personPhoto(person.name).catch(() => null))
    ?? (person.artisticName ? await personPhoto(person.artisticName).catch(() => null) : null);
}

// ---------- 3. guardar y armar el collage ----------

async function download(url: string) {
  const response = await get(url, "image/avif,image/webp,image/jpeg,image/png,*/*;q=0.5");
  const type = response.headers.get("content-type") ?? "";
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!type.startsWith("image/") || type.includes("svg") || bytes.length < 8000 || bytes.length > 12 * 1024 * 1024) throw new Error("Imagen no válida");
  return { bytes, type };
}

// Fotos de Google: vienen de cualquier sitio, así que la descarga es más
// corta, solo se aceptan JPEG, PNG o WebP y el tamaño tiene que ser razonable.
async function downloadFromWeb(photo: GooglePhoto) {
  const headers: Record<string, string> = { "user-agent": "Mozilla/5.0 (compatible; VDNoticiasBot/1.0; +https://visiondominicanatv.com)", accept: "image/jpeg,image/png,image/webp;q=0.9,*/*;q=0.3" };
  if (photo.page) headers.referer = photo.page;
  const response = await fetch(photo.url, { headers, redirect: "follow", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!/^image\/(jpeg|jpg|png|webp)$/.test(type)) throw new Error("Formato no válido");
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > 12 * 1024 * 1024) throw new Error("Imagen muy grande");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 15000 || bytes.length > 12 * 1024 * 1024) throw new Error("Imagen no válida");
  return { bytes, type: type === "image/jpg" ? "image/jpeg" : type };
}

// Prueba los resultados en orden (máximo 6 descargas) y devuelve el primero que baje bien.
async function firstDownload(photos: GooglePhoto[], skip: Set<string>) {
  let tries = 0;
  for (const photo of photos) {
    if (skip.has(photo.url)) continue;
    if (tries++ >= 6) break;
    try {
      const file = await downloadFromWeb(photo);
      skip.add(photo.url);
      return { ...file, credit: photo.credit };
    } catch { /* se prueba el siguiente */ }
  }
  return null;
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

export async function storeImage(env: ImageEnv, file: { bytes: Uint8Array; type: string; prepared?: PreparedPortada }, title: string, credit: string, uploadedBy: string) {
  const extension = file.type.includes("png") ? "png" : file.type.includes("webp") ? "webp" : "jpg";
  const objectKey = `media/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-agente.${extension}`;
  await env.BUCKET.put(objectKey, file.bytes, { httpMetadata: { contentType: file.type } });
  const row = await env.DB.prepare(`INSERT INTO media_assets (object_key, filename, content_type, size, alt_text, uploaded_by) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(objectKey, `agente-${Date.now()}.${extension}`, file.type, file.bytes.length, `${title} — ${credit}`.slice(0, 500), uploadedBy).first();
  // Portada hecha por el sistema: se guardan sus capas para poder editarla.
  if (file.prepared) await savePortadaRecipe(env, Number(row.id), file.prepared).catch(() => undefined);
  return `/api/media/${row.id}?kind=image`;
}

// log: notas cortas de lo que se encontró (sale en el historial del agente).
export type StoryForImage = { title: string; items: FeedItem[]; people: StoryPerson[]; place: string; log?: string[] };

export async function findArticleImage(env: ImageEnv, story: StoryForImage, uploadedBy: string): Promise<{ heroImageUrl: string; credit: string } | null> {
  if (!env.BUCKET) return null;
  const fetchFile = async (photo: FoundImage | null) => {
    if (!photo) return null;
    try { return { ...(await download(photo.url)), credit: photo.credit.replace(/^Fotos?: /, "") }; } catch { return null; }
  };

  const serperKey = env.SERPER_API_KEY?.trim();
  const usedUrls = new Set<string>();
  const creditOf = (files: { credit: string }[]) => buildCredit(files.map((file) => file.credit));
  const save = async (file: { bytes: Uint8Array; type: string; prepared?: PreparedPortada }, credit: string) => ({ heroImageUrl: await storeImage(env, file, story.title, credit, uploadedBy), credit });

  // 1. Fuente oficial (Presidencia/Palacio Nacional, Policía, DNCD, ministerios,
  //    Congreso, JCE, partidos...): su foto se usa directa, sola, a 1280x720 con
  //    el crédito. Esas fotos son para la prensa.
  const official = await fetchFile(await findOfficialPhoto(story.items, story.title).catch(() => null));
  const log = story.log ?? [];
  if (official) {
    log.push("foto oficial");
    const credit = creditOf([official]);
    try { return await save(await renderPortada(env.IMAGES, { people: [], circle: official, credit }), credit); } catch { /* sigue */ }
    return save(await composeImage(env.IMAGES, [official]).catch(() => official), credit);
  }

  // 2. Todo lo demás (artistas, sucesos, deportes...): las fotos se buscan en
  //    Google Imágenes o en Instagram/YouTube/Wikimedia y SIEMPRE se arma la
  //    portada VD con ellas. Nunca se pone una de esas fotos sola.
  //    Primero las personas de la noticia; después la foto del hecho, que solo
  //    se acepta si es de esta noticia.
  if (!serperKey) log.push("falta SERPER_API_KEY");
  if (!story.people.length) log.push("no se nombraron personas");
  // Cada persona tiene que salir recortada (sin fondo): se prueban hasta 4 fotos
  // de Google y, si ninguna se deja recortar, la de otra fuente. Solo si nada
  // se recorta va la foto en un recuadro con borde blanco.
  const people: { bytes: Uint8Array; type: string; credit: string; cutout?: boolean }[] = [];
  for (const person of story.people.slice(0, 3)) {
    if (people.length >= 2) break;
    let chosen: { bytes: Uint8Array; type: string; credit: string; cutout?: boolean } | null = null;
    let reason = "";
    const found = serperKey ? await googlePortraits(serperKey, person).catch(() => []) : [];
    // Ojo de diseñador: la IA mira las miniaturas y pone primero las que sirven
    // para la portada (una persona, de pecho para arriba, nítida, sin nada
    // tapándola). Las que descarta quedan al final, solo por si no hay otra.
    const ranking = found.length && env.ANTHROPIC_API_KEY ? await rankPortraits(env.ANTHROPIC_API_KEY, env.NEWS_AGENT_MODEL || "claude-haiku-5-5", person.name, found).catch(() => null) : null;
    const candidates = ranking ? [...ranking.map((index) => found[index]), ...found.filter((_, index) => !ranking.includes(index))] : found;
    let tries = 0;
    let failed = 0;
    for (const photo of candidates) {
      if (usedUrls.has(photo.url)) continue;
      if (tries++ >= 8) break; // hasta 8 fotos: se descartan las que no bajan, las de poca calidad o mal encuadre
      const file = await downloadFromWeb(photo).catch(() => null);
      if (!file) { failed++; continue; }
      const cut = await cutoutPerson(env.IMAGES, { bytes: file.bytes, type: file.type });
      if (cut.image) { usedUrls.add(photo.url); chosen = { ...cut.image, credit: photo.credit, cutout: true }; break; }
      reason = cut.error ?? reason;
      if (!chosen) { usedUrls.add(photo.url); chosen = { bytes: file.bytes, type: file.type, credit: photo.credit }; }
    }
    if (!chosen?.cutout) {
      const other = await fetchFile(await photoOfPerson(env, person).catch(() => null));
      if (other) {
        const cut = await cutoutPerson(env.IMAGES, { bytes: other.bytes, type: other.type });
        if (cut.image) chosen = { ...cut.image, credit: other.credit, cutout: true };
        else { reason = cut.error ?? reason; chosen ??= other; }
      }
    }
    log.push(`${person.name}: ${!chosen ? `sin foto (${candidates.length} en Google, ${failed} no bajaron)` : chosen.cutout ? "recortada" : `sin recorte (${reason || "?"})`}${ranking ? ` (IA: ${ranking.length} de ${found.length} sirven)` : ""}`);
    if (chosen) people.push(chosen);
  }
  let eventPhoto: Awaited<ReturnType<typeof fetchFile>> = null;
  if (serperKey) {
    const hosts = [...new Set(story.items.map((item) => hostOf(item.link)).filter(Boolean))];
    eventPhoto = await firstDownload(await googleEventPhotos(serperKey, story.title, hosts, fetch, story.people).catch(() => []), usedUrls);
    log.push(eventPhoto ? "foto del hecho: Google" : "foto del hecho: ninguna de esta noticia");
  }
  // Sin foto del hecho ni personas: la del lugar, pero también dentro de la portada.
  if (!eventPhoto && !people.length && story.place) eventPhoto = await fetchFile(await placePhoto(story.place).catch(() => null));
  const used = [...(eventPhoto ? [eventPhoto] : []), ...people];
  if (!used.length) return null;
  const credit = creditOf(used);
  try {
    return await save(await renderPortada(env.IMAGES, { people, circle: eventPhoto, credit, framed: true }), credit);
  } catch {
    // Si la portada no se pudo dibujar, la nota queda sin foto para el editor.
    return null;
  }
}
