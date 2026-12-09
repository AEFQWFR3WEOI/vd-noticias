// Búsqueda de fotos en Google Imágenes por medio de Serper.dev.
//
// La API oficial de Google (Custom Search) no acepta clientes nuevos y se apaga
// el 1-ene-2027, por eso se usa Serper: POST https://google.serper.dev/images
// con la clave del secreto SERPER_API_KEY.
//
// Este archivo no importa nada del resto del proyecto: así se puede probar solo
// (tests/google-images.test.mjs).

export type GoogleImage = {
  title?: string;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  thumbnailUrl?: string;
  source?: string;
  domain?: string;
  link?: string;
};

export type GooglePhoto = { url: string; credit: string; page?: string; width: number; height: number; thumb?: string; title?: string };
export type GooglePerson = { name: string; artisticName?: string };

export const SERPER_IMAGES_URL = "https://google.serper.dev/images";

// Logos, escudos e íconos: no sirven como foto (la misma regla que extractOgImage).
// Se mira solo el nombre del archivo, no toda la dirección: muchos sitios del
// gobierno (Drupal) guardan todas sus fotos en /sites/default/files/, y eso no es un logo.
const LOGO_WORDS = /logo|favicon|default|placeholder|share-image|escudo/i;
function fileNameOf(url: string) {
  try { return decodeURIComponent(new URL(url).pathname.split("/").pop() ?? ""); } catch { return url; }
}
export const LOGO_PATTERN = { test: (url: string) => LOGO_WORDS.test(fileNameOf(url)) };

// Bancos de imágenes (marca de agua) y sitios que no dan la imagen directa.
const BLOCKED_HOSTS = [
  "shutterstock.com", "gettyimages.com", "gettyimages.es", "istockphoto.com", "alamy.com", "alamy.es", "dreamstime.com",
  "123rf.com", "depositphotos.com", "stock.adobe.com", "adobestock.com", "ftcdn.net", "pinterest.com", "pinimg.com",
  "lookaside.fbsbx.com", "lookaside.instagram.com", "x.com", "twitter.com", "twimg.com", "tiktok.com", "tiktokcdn.com",
];

// Nombre legible de los medios dominicanos más conocidos.
export const MEDIA_NAMES: Record<string, string> = {
  "listindiario.com": "Listín Diario",
  "diariolibre.com": "Diario Libre",
  "hoy.com.do": "Hoy",
  "elnacional.com.do": "El Nacional",
  "eldia.com.do": "El Día",
  "n.com.do": "N Digital",
  "elcaribe.com.do": "El Caribe",
  "cdn.com.do": "CDN",
  "noticiassin.com": "Noticias SIN",
  "presidencia.gob.do": "Presidencia de la República",
  "policia.gob.do": "Policía Nacional",
  "dncd.gob.do": "DNCD",
  "senadord.gob.do": "Senado de la República",
  "camaradediputados.gob.do": "Cámara de Diputados",
  "jce.gob.do": "Junta Central Electoral",
  "pgr.gob.do": "Procuraduría General de la República",
  "coe.gob.do": "COE",
  "deultimominuto.com": "De Último Minuto",
  "deultimominuto.net": "De Último Minuto",
  "acento.com.do": "Acento",
  "elnuevodiario.com.do": "El Nuevo Diario",
  "ensegundos.do": "En Segundos",
  "telemicro.com.do": "Telemicro",
  "z101digital.com": "Z Digital",
  "almomento.net": "Almomento.net",
  "eldinero.com.do": "El Dinero",
  "efe.com": "EFE",
  "swissinfo.ch": "EFE",
  "apnews.com": "AP",
  "reuters.com": "Reuters",
  "wikipedia.org": "Wikipedia",
  "wikimedia.org": "Wikimedia Commons",
};

const strip = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const compact = (value: string) => strip(value).replace(/[^a-z0-9]/g, "");

export function hostOf(url?: string) {
  if (!url) return "";
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

const hostMatches = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

export function isBlocked(result: GoogleImage) {
  const hosts = [hostOf(result.imageUrl), hostOf(result.link), (result.domain ?? "").toLowerCase().replace(/^www\./, "")].filter(Boolean);
  const source = strip(result.source ?? "");
  return hosts.some((host) => BLOCKED_HOSTS.some((domain) => hostMatches(host, domain)))
    || /shutterstock|getty|istock|alamy|dreamstime|123rf|depositphotos|adobe stock|pinterest|tiktok/.test(source);
}

// Nombre del medio para el crédito: la tabla de medios conocidos, si no el
// `source` que da Google y, al final, el dominio.
export function mediaName(result: Pick<GoogleImage, "domain" | "link" | "source">) {
  const host = (result.domain ?? "").toLowerCase().replace(/^www\./, "") || hostOf(result.link);
  const known = Object.entries(MEDIA_NAMES).find(([domain]) => hostMatches(host, domain));
  if (known) return known[1];
  const source = (result.source ?? "").trim();
  return source || host || "Google Imágenes";
}

// «Foto: Hoy» o «Fotos: Hoy; El Nacional; Diario Libre», sin repetidos.
export function buildCredit(names: string[]) {
  const unique: string[] = [];
  for (const raw of names) {
    const name = raw.replace(/^Fotos?:\s*/i, "").trim();
    if (name && !unique.some((seen) => seen.toLowerCase() === name.toLowerCase())) unique.push(name);
  }
  if (!unique.length) return "";
  return `${unique.length > 1 ? "Fotos" : "Foto"}: ${unique.join("; ")}`;
}

const QUERY_STOPWORDS = new Set([
  "el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "al", "a", "en", "y", "e", "o", "u", "que", "por", "para",
  "con", "sin", "sobre", "tras", "ante", "su", "sus", "se", "lo", "le", "les", "es", "son", "fue", "ser", "han", "ha", "mas",
  "más", "como", "entre", "hasta", "desde", "este", "esta", "estos", "estas", "ese", "esa", "dice", "dicen", "según",
]);

// Consulta para la foto del hecho: palabras clave del titular, sin signos.
export function storyQuery(title: string) {
  const words = title.replace(/[^\p{L}\p{N}\s]+/gu, " ").split(/\s+/).filter((word) => word && !QUERY_STOPWORDS.has(word.toLowerCase()));
  const keywords = words.slice(0, 9).join(" ");
  return `${keywords} República Dominicana`.trim();
}

// Consulta para el retrato: "Nombre completo" (y el nombre artístico).
export function personQuery(person: GooglePerson) {
  const name = person.name.replace(/"/g, "").trim();
  const artistic = (person.artisticName ?? "").replace(/"/g, "").trim();
  return artistic && compact(artistic) !== compact(name) ? `"${name}" OR "${artistic}"` : `"${name}"`;
}

function usable(result: GoogleImage) {
  if (!result.imageUrl || !/^https:\/\//i.test(result.imageUrl)) return false;
  if (isBlocked(result)) return false;
  if (LOGO_PATTERN.test(result.imageUrl) || /\.(svg|gif|ico)(\?|$)/i.test(result.imageUrl)) return false;
  return true;
}

const toPhoto = (result: GoogleImage): GooglePhoto => ({
  url: result.imageUrl!,
  credit: mediaName(result),
  page: result.link,
  width: Number(result.imageWidth ?? 0),
  height: Number(result.imageHeight ?? 0),
  thumb: result.thumbnailUrl,
  title: result.title,
});

// Palabras del titular que sirven para saber si una foto es de esta noticia.
export function storyKeys(title: string) {
  return [...new Set(title.split(/\s+/).map(compact).filter((word) => word.length >= 5 && !QUERY_STOPWORDS.has(word)))];
}

// La foto es de la noticia si su título o su página nombra a una de las personas
// o repite al menos 2 palabras del titular. Así no se cuela una foto cualquiera.
export function aboutStory(result: GoogleImage, titleKeys: string[], personKeyList: string[]) {
  const text = compact(`${result.title ?? ""} ${result.link ?? ""}`);
  if (personKeyList.some((key) => text.includes(key))) return true;
  if (!titleKeys.length) return false;
  return titleKeys.filter((key) => text.includes(key)).length >= Math.min(2, titleKeys.length);
}

// Foto del hecho: al menos 800 px de ancho (va de fondo a pantalla completa);
// primero las de los medios de la nota y, entre ellas, las más grandes.
export function pickEventPhotos(results: GoogleImage[], preferredHosts: string[] = [], limit = 6, match?: (result: GoogleImage) => boolean): GooglePhoto[] {
  const preferred = preferredHosts.map((host) => host.replace(/^www\./, "")).filter(Boolean);
  const isPreferred = (result: GoogleImage) => {
    const host = (result.domain ?? "").replace(/^www\./, "") || hostOf(result.link);
    return preferred.some((domain) => hostMatches(host, domain) || hostMatches(domain, host));
  };
  return results
    .map((result, index) => ({ result, index }))
    .filter(({ result }) => usable(result) && Number(result.imageWidth ?? 0) >= 800 && (!match || match(result)))
    .sort((a, b) => Number(isPreferred(b.result)) - Number(isPreferred(a.result)) || Number(Number(b.result.imageWidth ?? 0) >= 1200) - Number(Number(a.result.imageWidth ?? 0) >= 1200) || a.index - b.index)
    .slice(0, limit)
    .map(({ result }) => toPhoto(result));
}

// Palabras que identifican a la persona: apellidos (todo menos el primer
// nombre) y el nombre artístico completo.
export function personKeys(person: GooglePerson) {
  const parts = person.name.split(/\s+/).map(compact).filter((part) => part.length >= 4 && !["del", "de", "la", "los"].includes(part));
  const surnames = parts.length > 1 ? parts.slice(1) : parts;
  const artistic = compact(person.artisticName ?? "");
  return [...new Set([...surnames, ...(artistic.length >= 3 ? [artistic] : [])])];
}

export function mentionsPerson(result: GoogleImage, person: GooglePerson) {
  const text = compact(`${result.title ?? ""} ${result.link ?? ""}`);
  return personKeys(person).some((key) => text.includes(key));
}

// Retratos: alto ≥ 450 px y ancho ≥ 300 px (lo mínimo para que, después del
// recorte, la persona mida los 420 px que se exigen para que se vea nítida), el título o la
// página nombra a la persona; primero las verticales o cuadradas (de pecho para
// arriba) y, entre ellas, las más grandes.
export function pickPortraits(results: GoogleImage[], person: GooglePerson, limit = 6): GooglePhoto[] {
  const shape = (result: GoogleImage) => {
    const ratio = Number(result.imageWidth ?? 0) / Math.max(1, Number(result.imageHeight ?? 0));
    return ratio <= 1.1 ? 0 : ratio <= 1.5 ? 1 : 2;
  };
  return results
    .map((result, index) => ({ result, index }))
    .filter(({ result }) => usable(result) && Number(result.imageHeight ?? 0) >= 450 && Number(result.imageWidth ?? 0) >= 300 && mentionsPerson(result, person))
    .sort((a, b) => shape(a.result) - shape(b.result) || Number(Number(b.result.imageHeight ?? 0) >= 1000) - Number(Number(a.result.imageHeight ?? 0) >= 1000) || a.index - b.index)
    .slice(0, limit)
    .map(({ result }) => toPhoto(result));
}

export type SerperQuery = { q: string; tbs?: string };

export async function searchGoogleImages(apiKey: string, query: SerperQuery, fetchImpl: typeof fetch = fetch): Promise<GoogleImage[]> {
  const response = await fetchImpl(SERPER_IMAGES_URL, {
    method: "POST",
    headers: { "X-API-KEY": apiKey, "content-type": "application/json" },
    body: JSON.stringify({ q: query.q, gl: "do", hl: "es", num: 20, ...(query.tbs ? { tbs: query.tbs } : {}) }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Serper HTTP ${response.status}`);
  const data = await response.json() as { images?: GoogleImage[] };
  return Array.isArray(data?.images) ? data.images : [];
}

// Foto del hecho: primero lo de las últimas 24 horas; si no sale nada útil, sin filtro.
// Solo se aceptan fotos que sean de esta noticia (ver aboutStory).
export async function googleEventPhotos(apiKey: string, title: string, preferredHosts: string[], fetchImpl: typeof fetch = fetch, people: GooglePerson[] = []) {
  const q = storyQuery(title);
  const titleKeys = storyKeys(title);
  const personKeyList = people.flatMap((person) => personKeys(person));
  const match = (result: GoogleImage) => aboutStory(result, titleKeys, personKeyList);
  // isz:l = solo imágenes grandes en Google.
  const recent = pickEventPhotos(await searchGoogleImages(apiKey, { q, tbs: "qdr:d,isz:l" }, fetchImpl).catch(() => []), preferredHosts, 6, match);
  if (recent.length) return recent;
  const large = pickEventPhotos(await searchGoogleImages(apiKey, { q, tbs: "isz:l" }, fetchImpl).catch(() => []), preferredHosts, 6, match);
  if (large.length) return large;
  return pickEventPhotos(await searchGoogleImages(apiKey, { q }, fetchImpl).catch(() => []), preferredHosts, 6, match);
}

// Retrato: se juntan los resultados de varias búsquedas (primero imágenes
// grandes, luego "Nombre exacto" normal y, si hacen falta, el nombre con el país),
// sin repetir. Así, si las grandes no bajan, quedan otras para probar.
export async function googlePortraits(apiKey: string, person: GooglePerson, fetchImpl: typeof fetch = fetch) {
  const seen = new Set<string>();
  const all: GooglePhoto[] = [];
  const add = (photos: GooglePhoto[]) => { for (const photo of photos) if (!seen.has(photo.url)) { seen.add(photo.url); all.push(photo); } };
  const search = async (query: SerperQuery) => pickPortraits(await searchGoogleImages(apiKey, query, fetchImpl).catch(() => []), person, 8);
  add(await search({ q: personQuery(person), tbs: "isz:l" }));
  if (all.length < 8) add(await search({ q: personQuery(person) }));
  if (all.length < 4) add(await search({ q: `${person.name.replace(/"/g, "").trim()} República Dominicana` }));
  return all.slice(0, 12);
}
