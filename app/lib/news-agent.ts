// Agente de redacción automática de VD Noticias.
//
// Cada hora (Cron Trigger de Cloudflare, ver wrangler.jsonc y worker/index.ts):
//   1. lee las fuentes configuradas (RSS; si no hay, la portada del sitio);
//   2. agrupa las notas que hablan del mismo hecho y escoge el más importante
//      que todavía no se haya cubierto;
//   3. descarga el texto de hasta 3 fuentes del mismo hecho;
//   4. le pide a Claude que redacte una nota original al estilo VD
//      (titular, resumen, cuerpo, sección y provincia);
//   5. comprueba que no repita frases de las fuentes y la guarda como BORRADOR.
//
// Nada se publica solo: un editor o el administrador revisa y publica.
// Requiere el secreto ANTHROPIC_API_KEY en Cloudflare.

import { PROVINCES } from "./provinces";
import { findArticleImage } from "./news-images";

/* eslint-disable @typescript-eslint/no-explicit-any */
type D1 = any;

export const AGENT_EMAIL = "agente-ia@visiondominicanatv.com";
const USER_AGENT = "Mozilla/5.0 (compatible; VDNoticiasBot/1.0; +https://visiondominicanatv.com)";
// Haiku 5.5: barato (unos 0,2 centavos por nota) y acepta la herramienta obligatoria.
// Sonnet 5.5 y Opus 5.5 rechazan tool_choice forzado, por eso no se usan aquí.
const DEFAULT_MODEL = "claude-haiku-5-5";

export type NewsSource = { id: string; name: string; home: string; feeds: string[]; official?: boolean; section?: string };

// Fuentes elegidas por Miguel (dic 2026). Para agregar otra, añade una línea.
export const NEWS_SOURCES: NewsSource[] = [
  { id: "listin", name: "Listín Diario", home: "https://listindiario.com", feeds: ["https://listindiario.com/rss", "https://listindiario.com/feed", "https://listindiario.com/rss.xml"] },
  { id: "diariolibre", name: "Diario Libre", home: "https://www.diariolibre.com", feeds: ["https://www.diariolibre.com/rss/portada.xml", "https://www.diariolibre.com/rss"] },
  { id: "ndigital", name: "N Digital", home: "https://n.com.do", feeds: ["https://n.com.do/feed/"] },
  { id: "deultimominuto", name: "De Último Minuto", home: "https://deultimominuto.com", feeds: ["https://deultimominuto.com/feed/", "https://deultimominuto.net/feed/"] },
  { id: "presidencia", name: "Presidencia de la República", home: "https://presidencia.gob.do/noticias", feeds: ["https://presidencia.gob.do/rss.xml", "https://presidencia.gob.do/noticias/rss.xml", "https://presidencia.gob.do/feed"], official: true },
  { id: "policia", name: "Policía Nacional", home: "https://policia.gob.do", feeds: ["https://policia.gob.do/feed/"], official: true },
  { id: "dncd", name: "DNCD", home: "https://dncd.gob.do", feeds: ["https://dncd.gob.do/feed/", "https://dncd.gob.do/index.php/feed", "https://dncd.gob.do/rss.xml"], official: true },
  // Fuentes por sección: así también hay deportes y entretenimiento (sus notas ya van marcadas con la sección).
  { id: "diariolibre-deportes", name: "Diario Libre", home: "https://www.diariolibre.com/deportes", feeds: ["https://www.diariolibre.com/rss/deportes.xml"], section: "deportes" },
  { id: "listin-deportes", name: "Listín Diario", home: "https://listindiario.com/el-deporte", feeds: [], section: "deportes" },
  { id: "ndigital-deportes", name: "N Digital", home: "https://n.com.do/category/deportes/", feeds: ["https://n.com.do/category/deportes/feed/"], section: "deportes" },
  { id: "elcaribe-deportes", name: "El Caribe", home: "https://www.elcaribe.com.do/seccion/deportes/", feeds: ["https://www.elcaribe.com.do/seccion/deportes/feed/"], section: "deportes" },
  { id: "diariolibre-entretenimiento", name: "Diario Libre", home: "https://www.diariolibre.com/revista", feeds: ["https://www.diariolibre.com/rss/revista.xml"], section: "entretenimiento" },
  { id: "listin-entretenimiento", name: "Listín Diario", home: "https://listindiario.com/entretenimiento", feeds: [], section: "entretenimiento" },
];

const SECTIONS = ["nacionales", "politica", "economia", "mundo", "deportes", "entretenimiento", "tecnologia", "salud", "educacion", "turismo", "cultura", "planeta"];

// Temas que el periódico prioriza (política, gobierno, sucesos, justicia).
const PRIORITY_WORDS = [
  "abinader", "presidente", "gobierno", "ministro", "ministerio", "senado", "diputados", "congreso", "ley", "jce", "partido",
  "policia", "dncd", "droga", "arresto", "apresan", "detenido", "muerto", "muere", "asesin", "homicid", "accidente", "tiroteo",
  "procuraduria", "fiscal", "tribunal", "juez", "corrupcion", "medida", "coercion", "operacion", "decomiso", "haiti", "frontera",
  "precio", "combustible", "apagon", "edesur", "edeeste", "edenorte", "salud", "dengue", "lluvia", "onamet", "coe", "vaguada",
];

// Palabras que marcan la sección de un hecho (se buscan en titulares y enlaces).
const SECTION_WORDS: Record<string, RegExp> = {
  deportes: /\b(deporte|beisbol|lidom|licey|escogido|aguilas cibaenas|estrellas orientales|toros del este|gigantes del cibao|grandes ligas|mlb|pelotero|jonron|lanzador|nba|baloncesto|futbol|voleibol|boxeo|atleta|atletismo|olimpic|medalla|campeonato|torneo|serie del caribe|reinas del caribe|seleccion nacional|softbol|tenis|ciclismo|maraton)/,
  entretenimiento: /\b(entretenimiento|farandula|espectaculo|cantante|artista|concierto|premios soberano|reggaeton|bachata|merengue|dembow|actor|actriz|pelicula|influencer|grammy|musica urbana|telenovela|reality)/,
};

export type FeedItem = { sourceId: string; sourceName: string; official: boolean; title: string; link: string; date: number | null; summary: string; content: string; section?: string };

// Sección del hecho: la de su fuente (si es de sección) o por sus palabras.
function sectionOf(cluster: { items: FeedItem[] }) {
  const tagged = cluster.items.find((item) => item.section)?.section;
  if (tagged) return tagged;
  const text = normalize(cluster.items.map((item) => `${item.title} ${item.link}`).join(" "));
  for (const [section, pattern] of Object.entries(SECTION_WORDS)) if (pattern.test(text)) return section;
  return "";
}

// ---------- utilidades de texto ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

export function decodeEntities(value: string) {
  return value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([aeiounAEIOUN])(acute|tilde|uml);/g, (_, letter, mark) => (letter + ({ acute: "́", tilde: "̃", uml: "̈" } as Record<string, string>)[mark]).normalize("NFC"))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

export function stripTags(value: string) {
  return decodeEntities(value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const STOPWORDS = new Set("para pero como este esta estos estas sobre entre desde hasta tras ante segun donde cuando porque luego tambien mientras durante contra hacia sera seran fueron habia tiene tienen hace hacen dice dicen otro otra otros otras todos todas mismo misma cual cuales quien quienes nuevo nueva nuevos nuevas republica dominicana dominicano dominicanos pais".split(" "));

export function titleTokens(title: string) {
  return new Set(normalize(title).replace(/[^a-z0-9ñ ]+/g, " ").split(/\s+/).filter((word) => word.length > 3 && !STOPWORDS.has(word)));
}

export function similarity(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / Math.min(a.size, b.size);
}

// ---------- lectura de fuentes ----------

function tag(block: string, name: string) {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i"));
  return match ? match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim() : "";
}

export function parseFeed(xml: string, source: NewsSource): FeedItem[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  return blocks.map((block) => {
    let link = stripTags(tag(block, "link"));
    if (!link) link = block.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "";
    const rawDate = tag(block, "pubDate") || tag(block, "published") || tag(block, "updated") || tag(block, "dc:date");
    const date = rawDate ? Date.parse(stripTags(rawDate)) : NaN;
    return {
      sourceId: source.id,
      sourceName: source.name,
      official: Boolean(source.official),
      section: source.section,
      title: stripTags(tag(block, "title")),
      link: decodeEntities(link.trim()),
      date: Number.isNaN(date) ? null : date,
      summary: stripTags(tag(block, "description") || tag(block, "summary")).slice(0, 600),
      content: stripTags(tag(block, "content:encoded") || tag(block, "content")),
    };
  }).filter((item) => item.title.length > 15 && /^https?:\/\//.test(item.link));
}

// Si el sitio no tiene RSS, se toman los enlaces de noticias de su portada.
export function parseHomepageLinks(html: string, source: NewsSource): FeedItem[] {
  const host = new URL(source.home).hostname.replace(/^www\./, "");
  const firstPart = new URL(source.home).pathname.split("/").filter(Boolean)[0] ?? "";
  const sectionPath = source.section && !["category", "seccion"].includes(firstPart) ? firstPart : "";
  const seen = new Set<string>();
  const items: FeedItem[] = [];
  for (const match of html.matchAll(/<a\s[^>]*href="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    let url: URL;
    try { url = new URL(decodeEntities(match[1]), source.home); } catch { continue; }
    if (url.hostname.replace(/^www\./, "") !== host) continue;
    // En una página de sección, solo los enlaces de esa sección (no los del menú).
    if (sectionPath && !url.pathname.startsWith(`/${sectionPath}/`)) continue;
    const last = url.pathname.split("/").filter(Boolean).pop() ?? "";
    if ((last.match(/-/g) ?? []).length < 4) continue;
    const title = stripTags(match[2]);
    if (title.length < 30 || seen.has(url.href)) continue;
    seen.add(url.href);
    items.push({ sourceId: source.id, sourceName: source.name, official: Boolean(source.official), section: source.section, title, link: url.href, date: null, summary: "", content: "" });
  }
  return items.slice(0, 30);
}

async function get(url: string) {
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "application/rss+xml, application/xml, text/html;q=0.9, */*;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function readSource(db: D1, source: NewsSource): Promise<FeedItem[]> {
  const saved = await db.prepare(`SELECT feed_url FROM agent_sources WHERE id = ?`).bind(source.id).first().catch(() => null);
  const candidates = [...new Set([saved?.feed_url, ...source.feeds].filter(Boolean) as string[])];
  let lastError = "";
  for (const feedUrl of candidates) {
    try {
      const items = parseFeed(await get(feedUrl), source);
      if (items.length) {
        await recordSource(db, source.id, feedUrl, items.length, "");
        return items;
      }
    } catch (error) { lastError = error instanceof Error ? error.message : String(error); }
  }
  try {
    const html = await get(source.home);
    const discovered = source.section ? undefined : html.match(/<link[^>]+type="application\/(?:rss|atom)\+xml"[^>]*>/i)?.[0].match(/href="([^"]+)"/i)?.[1];
    if (discovered) {
      const feedUrl = new URL(decodeEntities(discovered), source.home).href;
      const items = parseFeed(await get(feedUrl).catch(() => ""), source);
      if (items.length) { await recordSource(db, source.id, feedUrl, items.length, ""); return items; }
    }
    const items = parseHomepageLinks(html, source);
    await recordSource(db, source.id, "", items.length, items.length ? "Sin RSS: se lee la portada" : "No se encontraron noticias");
    return items;
  } catch (error) {
    await recordSource(db, source.id, "", 0, `No responde (${error instanceof Error ? error.message : String(error)}${lastError ? `; RSS: ${lastError}` : ""})`);
    return [];
  }
}

async function recordSource(db: D1, id: string, feedUrl: string, count: number, note: string) {
  await db.prepare(`INSERT INTO agent_sources (id, feed_url, last_count, last_note, checked_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET feed_url = CASE WHEN excluded.feed_url <> '' THEN excluded.feed_url ELSE agent_sources.feed_url END, last_count = excluded.last_count, last_note = excluded.last_note, checked_at = excluded.checked_at`)
    .bind(id, feedUrl, count, note, new Date().toISOString()).run();
}

// Texto completo de una nota: párrafos <p> con contenido real.
export function extractArticleText(html: string) {
  const scope = html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html;
  const paragraphs = [...scope.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripTags(match[1]))
    .filter((text) => text.length > 60 && !/^(lee también|lea también|te puede interesar|suscr[íi]bete|síguenos|comparte|publicidad)/i.test(text));
  return [...new Set(paragraphs)].join("\n").slice(0, 7000);
}

// ---------- selección del hecho ----------

type Cluster = { items: FeedItem[]; tokens: Set<string>; score: number };

export function clusterItems(items: FeedItem[]): Cluster[] {
  const clusters: Cluster[] = [];
  for (const item of items) {
    const tokens = titleTokens(item.title);
    const match = clusters.find((cluster) => similarity(cluster.tokens, tokens) >= 0.5);
    if (match) {
      match.items.push(item);
      tokens.forEach((token) => match.tokens.add(token));
    } else clusters.push({ items: [item], tokens: new Set(tokens), score: 0 });
  }
  const now = Date.now();
  for (const cluster of clusters) {
    const sources = new Set(cluster.items.map((item) => item.sourceId)).size;
    const text = normalize(cluster.items.map((item) => item.title).join(" "));
    const priority = PRIORITY_WORDS.filter((word) => text.includes(word)).length;
    const newest = Math.max(...cluster.items.map((item) => item.date ?? now - 3 * 3600_000));
    const ageHours = Math.max(0, (now - newest) / 3600_000);
    cluster.score = sources * 3 + Math.min(priority, 4) * 1.5 + (cluster.items.some((item) => item.official) ? 2 : 0) - ageHours * 0.4;
  }
  return clusters.sort((a, b) => b.score - a.score);
}

// ---------- copia: frases de 8 palabras repetidas de las fuentes ----------

function shingles(text: string, size = 8) {
  const words = normalize(text).replace(/[^a-z0-9ñ ]+/g, " ").split(/\s+/).filter(Boolean);
  const set = new Set<string>();
  for (let index = 0; index + size <= words.length; index += 1) set.add(words.slice(index, index + size).join(" "));
  return set;
}

export function copiedRatio(draft: string, sources: string[]) {
  const mine = shingles(draft);
  if (!mine.size) return 0;
  const theirs = new Set(sources.flatMap((text) => [...shingles(text)]));
  let copied = 0;
  for (const shingle of mine) if (theirs.has(shingle)) copied += 1;
  return copied / mine.size;
}

// ---------- redacción con Claude ----------

export type AgentDraft = { titular: string; resumen: string; cuerpo: string[]; seccion: string; provincia: string; ultima_hora: boolean; personas?: { nombre: string; nombre_artistico?: string; instagram?: string }[]; lugar?: string };

const STYLE_GUIDE = `Eres el redactor de VD Noticias (Visión Dominicana TV), un periódico digital de República Dominicana.
Escribes una nota ORIGINAL a partir de las fuentes que te dan. Reglas:
- Estilo periodístico tradicional dominicano: titular directo e informativo (60-100 caracteres, sin clickbait, sin mayúsculas sostenidas, sin signos de exclamación).
- "resumen": una sola oración de 80 a 170 caracteres que cuente el hecho principal. Sale en la portada y en Google.
- "cuerpo": entre 5 y 8 párrafos cortos (2 a 4 oraciones cada uno), en total 250 a 450 palabras.
- El primer párrafo responde qué pasó, quién, dónde y cuándo, e incluye las palabras clave principales (SEO). Escribe para que un buscador o una IA pueda citar la nota: datos concretos, nombres completos y cargos.
- Ordena la información a tu manera: no sigas el orden ni la estructura de ninguna fuente. Combina lo que aportan todas.
- Redacta con tus propias palabras. Nunca copies frases de las fuentes. Solo puedes citar textualmente declaraciones breves de personas, entre comillas y atribuidas ("dijo el ministro...").
- Usa SOLO hechos que estén en las fuentes. No inventes cifras, nombres, fechas, declaraciones ni contexto. Si algo no está claro, no lo afirmes.
- VD Noticias es un periódico: escribe los hechos como información PROPIA. NUNCA menciones a otros medios de comunicación (Listín Diario, Diario Libre, N Digital, De Último Minuto, El Caribe, CDN, etc.) ni escribas "según medios locales", "según reportes de prensa" o "informó el periódico". Atribuye solo a las fuentes primarias: autoridades, instituciones, voceros, documentos y personas involucradas ("informó la Policía Nacional", "dijo el ministro", "según el Ministerio Público").
- Tono neutral y sobrio. En sucesos, respeta a las víctimas: sin detalles morbosos y sin nombres de menores.
- No escribas "en conclusión", ni opiniones, ni llamados a la acción.
- "seccion": una de: ${SECTIONS.join(", ")}.
- "provincia": el slug de la provincia dominicana donde ocurre el hecho, o "" si es nacional o no se sabe. Opciones: ${PROVINCES.map((province) => province.slug).join(", ")}.
- "ultima_hora": true solo si es un hecho urgente de las últimas horas.
- "personas": hasta 3 figuras públicas protagonistas (funcionarios, políticos, deportistas, artistas, comunicadores), incluso si están acusadas o detenidas, para buscar su foto. Para cada una: nombre completo, nombre artístico si lo tiene y su usuario oficial de Instagram solo si lo conoces con seguridad (si no, vacío). Nunca particulares, víctimas ni menores. Lista vacía si no hay.
- Casos judiciales: respeta la presunción de inocencia. Usa "presuntamente", "según el Ministerio Público" o "acusado de"; nunca presentes como culpable a nadie sin condena.
- "lugar": el lugar o la institución más representativa para una foto (por ejemplo "Palacio Nacional Santo Domingo", "Congreso Nacional República Dominicana", "Puerto Plata"). Vacío si no aplica.`;

const DRAFT_TOOL = {
  name: "guardar_borrador",
  description: "Guarda la nota redactada como borrador en la sala de redacción.",
  input_schema: {
    type: "object",
    properties: {
      titular: { type: "string" },
      resumen: { type: "string" },
      cuerpo: { type: "array", items: { type: "string" }, description: "Párrafos de la nota, sin subtítulos ni viñetas." },
      seccion: { type: "string", enum: SECTIONS },
      provincia: { type: "string" },
      ultima_hora: { type: "boolean" },
      personas: { type: "array", maxItems: 3, items: { type: "object", properties: { nombre: { type: "string" }, nombre_artistico: { type: "string" }, instagram: { type: "string" } }, required: ["nombre"] } },
      lugar: { type: "string" },
    },
    required: ["titular", "resumen", "cuerpo", "seccion", "provincia", "ultima_hora", "personas", "lugar"],
  },
};

async function writeWithClaude(apiKey: string, model: string, sources: { name: string; title: string; text: string }[], feedback = ""): Promise<AgentDraft> {
  const material = sources.map((source, index) => `FUENTE ${index + 1} — ${source.name}\nTitular: ${source.title}\n${source.text}`).join("\n\n---\n\n");
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: 3000,
      system: STYLE_GUIDE,
      tools: [DRAFT_TOOL],
      tool_choice: { type: "tool", name: DRAFT_TOOL.name },
      messages: [{ role: "user", content: `Redacta la nota de VD Noticias sobre este hecho.${feedback ? `\n\nIMPORTANTE: ${feedback}` : ""}\n\n${material}` }],
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error(`Claude respondió ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const data = (await response.json()) as { stop_reason?: string; content: { type: string; input?: unknown }[] };
  if (data.stop_reason === "refusal") throw new Error("Claude no quiso redactar este hecho (filtro de seguridad)");
  const raw = data.content.find((block) => block.type === "tool_use")?.input;
  const draft = normalizeDraft(raw);
  if (!draft) throw new Error(`Claude no devolvió una nota válida (stop_reason: ${data.stop_reason ?? "?"}; ${JSON.stringify(raw ?? data.content.map((block) => block.type)).slice(0, 300)})`);
  return draft;
}

// Algunos modelos devuelven listas como texto JSON o el cuerpo en un solo texto: se corrige aquí.
function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (!/^[[{]/.test(text)) return value;
  try { return JSON.parse(text); } catch { return value; }
}

export function normalizeDraft(raw: unknown): AgentDraft | null {
  let input = parseMaybeJson(raw) as Record<string, unknown> | null;
  if (!input || typeof input !== "object") return null;
  if (!input.titular) {
    for (const key of ["borrador", "nota", "draft", "input"]) {
      const inner = parseMaybeJson(input[key]);
      if (inner && typeof inner === "object" && (inner as Record<string, unknown>).titular) { input = inner as Record<string, unknown>; break; }
    }
  }
  const titular = typeof input.titular === "string" ? input.titular.trim() : "";
  let cuerpo = parseMaybeJson(input.cuerpo);
  if (typeof cuerpo === "string") cuerpo = cuerpo.split(/\n+/);
  const paragraphs = Array.isArray(cuerpo) ? cuerpo.map((paragraph) => String(paragraph ?? "").trim()).filter(Boolean) : [];
  if (!titular || !paragraphs.length) return null;
  const personas = parseMaybeJson(input.personas);
  const resumen = typeof input.resumen === "string" && input.resumen.trim() ? input.resumen.trim() : paragraphs[0].slice(0, 170);
  return {
    titular,
    resumen,
    cuerpo: paragraphs,
    seccion: typeof input.seccion === "string" ? input.seccion : "nacionales",
    provincia: typeof input.provincia === "string" ? input.provincia : "",
    ultima_hora: input.ultima_hora === true || input.ultima_hora === "true",
    personas: (Array.isArray(personas) ? personas.filter((person) => person && typeof person === "object" && typeof (person as { nombre?: unknown }).nombre === "string") : []) as AgentDraft["personas"],
    lugar: typeof input.lugar === "string" ? input.lugar : "",
  };
}

// ---------- rehacer la imagen de un borrador ----------

// Vuelve a buscar la foto o portada de una nota que ya existe, con las personas
// que indique el editor. Cambia la imagen y la línea del crédito.
export async function redoArticleImage(env: AgentEnv, articleId: number, names: string[]) {
  const db = env.DB;
  const article = (await db.prepare(`SELECT title, body FROM articles WHERE id = ?`).bind(articleId).first()) as unknown as { title: string; body: string } | null;
  if (!article) return { ok: false, detail: "No existe esa nota" };
  const seen = (await db.prepare(`SELECT url, source_id, title FROM agent_seen WHERE article_id = ?`).bind(articleId).all()).results as unknown as { url: string; source_id: string; title: string }[];
  const items: FeedItem[] = seen.map((row) => {
    const source = NEWS_SOURCES.find((item) => item.id === row.source_id) as unknown as { name?: string; official?: boolean } | undefined;
    return { sourceId: row.source_id, sourceName: source?.name ?? row.source_id, official: Boolean(source?.official), title: row.title, link: row.url, date: null, summary: "", content: "" };
  });
  const log: string[] = [];
  const people = names.map((name) => name.trim()).filter(Boolean).slice(0, 3).map((name) => ({ name }));
  const image = await findArticleImage(env, { title: article.title, items, people, place: "", log }, AGENT_EMAIL);
  if (!image) return { ok: false, detail: `Sin imagen. ${log.join(" · ")}` };
  const body = /^Fotos?: .*$/m.test(article.body) ? article.body.replace(/^Fotos?: .*$/m, image.credit) : article.body;
  await db.prepare(`UPDATE articles SET hero_image_url = ?, body = ?, updated_at = ? WHERE id = ?`).bind(image.heroImageUrl, body, new Date().toISOString(), articleId).run();
  return { ok: true, detail: `${image.credit}. ${log.join(" · ")}`, heroImageUrl: image.heroImageUrl };
}

// ---------- otros medios ----------
// VD Noticias es un periódico: no escribe «según Listín Diario» ni cita a otros
// medios. Las menciones que se cuelen se quitan del texto.
const MEDIA_NAMES = ["Listín Diario", "Listin Diario", "el Listín", "Diario Libre", "N Digital", "De Último Minuto", "De Ultimo Minuto", "El Caribe", "periódico Hoy", "Hoy", "El Nacional", "El Día", "El Nuevo Diario", "CDN", "Noticias SIN", "SIN", "Acento", "Telemicro", "Color Visión", "Momento Deportivo RD", "Remolacha", "El Dinero", "Diario Digital RD"];
const MEDIA = `(?:(?:el|al|del) (?:periódico|diario|medio|portal|rotativo|matutino|vespertino) )?(?:${MEDIA_NAMES.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`;
const MEDIA_INTRO = "(?:lo\\s+(?:informado|publicado|reportado)\\s+por\\s+)?(?:una publicación de |un reporte de |una nota de |un reportaje de |informaciones de |reportes de )?";
const MEDIA_FIXES: [RegExp, string | ((...parts: string[]) => string)][] = [
  [new RegExp(`(^|[.!?]\\s+)(?:Según(?:\\s+(?:informó|reportó|publicó|indicó|reseñó))?|De acuerdo con|De acuerdo a|Conforme a|Como informó|Como reportó|Como publicó)\\s+${MEDIA_INTRO}${MEDIA}\\s*,\\s*(\\p{L})`, "gu"), (_match, lead, letter) => lead + letter.toUpperCase()],
  [new RegExp(`(^|[.!?]\\s+)${MEDIA}\\s+(?:informó|reportó|publicó|indicó|dio a conocer|reseñó|conoció|supo|pudo conocer|confirmó)\\s+que\\s+(\\p{L})`, "gu"), (_match, lead, letter) => lead + letter.toUpperCase()],
  [new RegExp(`,?\\s*(?:según(?:\\s+(?:lo\\s+)?(?:informó|reportó|publicó|indicó|reseñó))?|de acuerdo con|de acuerdo a|conforme a|citado por|citada por)\\s+${MEDIA_INTRO}${MEDIA}(?=[\\s,.;:)]|$)`, "gu"), ""],
  // «…, informó Diario Libre.» solo al final de la frase; si la frase sigue, la corrige la IA.
  [new RegExp(`,\\s*(?:reseñó|informó|reportó|publicó|indicó|consignó|recogió)\\s+${MEDIA_INTRO}${MEDIA}(?=[.;:)]|$)`, "gu"), ""],
  [new RegExp(`\\s+(?:en (?:declaraciones|entrevista|una entrevista|conversación) (?:a|con)|a preguntas de|consultado por|consultada por|contactado por|contactada por)\\s+${MEDIA}(?=[\\s,.;:)]|$)`, "gu"), ""],
  // Frases genéricas: «según reportes de prensa», «según informaron medios de ese país».
  [/(^|[.!?]\s+)(?:Según|De acuerdo con)\s+(?:(?:informaron|reportaron|publicaron)\s+)?(?:reportes de prensa|medios(?: de comunicación)?(?: locales| internacionales| de ese país| de la zona)?|la prensa(?: local| especializada)?|informaciones de prensa)\s*,\s*(\p{L})/gu, (_match, lead, letter) => lead + letter.toUpperCase()],
  [/,?\s*(?:según|de acuerdo con)\s+(?:(?:informaron|reportaron|publicaron)\s+)?(?:reportes de prensa|medios(?: de comunicación)?(?: locales| internacionales| de ese país| de la zona)?|la prensa(?: local| especializada)?|informaciones de prensa)(?=[\s,.;:)]|$)/gu, ""],
];
const MEDIA_CHECK = /\b(?:Listín Diario|Listin Diario|Diario Libre|N Digital|De Último Minuto|De Ultimo Minuto|El Nuevo Diario|Noticias SIN)\b|[Ss]egún (?:(?:informaron|reportaron)\s+)?(?:medios|reportes de prensa|la prensa)/;

export function removeMediaMentions(text: string) {
  let out = text;
  for (const [pattern, replace] of MEDIA_FIXES) out = out.replace(pattern, replace as (...parts: string[]) => string);
  return out.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([,.;:])/g, "$1").replace(/,\./g, ".").replace(/,\s*,/g, ",").trim();
}

export function mentionsMedia(text: string) {
  return MEDIA_CHECK.test(text);
}

const CLEAN_TOOL = {
  name: "texto_limpio",
  description: "Devuelve los párrafos corregidos.",
  input_schema: { type: "object", properties: { parrafos: { type: "array", items: { type: "string" } } }, required: ["parrafos"] },
};

// Quita con IA las menciones a otros medios que el limpiador automático no
// reconoce («indicó a Diario Libre», «la redacción de N Digital recibió…»).
export async function rewriteWithoutMedia(apiKey: string, model: string, paragraphs: string[]): Promise<string[] | null> {
  const prompt = [
    "Estos son los párrafos de una nota de VD Noticias, un periódico dominicano. Corrígelos para que NO mencionen a otros medios de comunicación (Listín Diario, Diario Libre, N Digital, De Último Minuto, El Nuevo Diario, CDN, «la prensa», «la redacción de…», etc.): la información se presenta como propia del periódico.",
    "Cambia solo las frases que mencionan un medio. Si una frase solo habla del medio (por ejemplo «la información fue publicada por…»), elimínala. Conserva todos los hechos, cifras, nombres y declaraciones; no agregues nada.",
    "Excepción: si el medio es protagonista del hecho (por ejemplo, una sentencia contra ese medio), puede seguir nombrado.",
    "",
    paragraphs.map((paragraph, index) => `[${index + 1}] ${paragraph}`).join("\n\n"),
  ].join("\n");
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 4000, tools: [CLEAN_TOOL], tool_choice: { type: "tool", name: CLEAN_TOOL.name }, messages: [{ role: "user", content: prompt }] }),
      signal: AbortSignal.timeout(90000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { content?: { type: string; input?: { parrafos?: unknown } }[] };
    const output = data.content?.find((block) => block.type === "tool_use")?.input?.parrafos;
    if (!Array.isArray(output)) return null;
    const cleaned = output.map((paragraph) => String(paragraph ?? "").replace(/^\[\d+\]\s*/, "").trim()).filter(Boolean);
    // No se acepta si se pierde texto: debe conservar casi todas las palabras.
    const words = (list: string[]) => list.join(" ").split(/\s+/).filter(Boolean).length;
    return cleaned.length >= paragraphs.length - 1 && words(cleaned) >= words(paragraphs) * 0.85 ? cleaned : null;
  } catch {
    return null;
  }
}

// Limpia las notas que el agente ya escribió: quita las menciones a otros
// medios y las líneas «Fuente consultada»; lo que el limpiador no reconoce lo
// corrige la IA. Las que sigan mencionando un medio se devuelven para revisarlas.
export async function cleanAgentArticles(env: AgentEnv) {
  const db = env.DB;
  const rows = (await db.prepare(`SELECT id, title, summary, body FROM articles WHERE author_email = ?`).bind(AGENT_EMAIL).all()).results as { id: number; title: string; summary: string | null; body: string }[];
  const seo = (value: string) => (value.length <= 170 ? value : `${value.slice(0, 169).replace(/\s+\S*$/, "")}…`);
  const isCredit = (block: string) => /^Fotos?: /.test(block.trim());
  const model = env.NEWS_AGENT_MODEL || DEFAULT_MODEL;
  let changed = 0;
  let byAi = 0;
  let restored = 0;
  const short: number[] = [];
  const countWords = (value: string) => value.split(/\s+/).filter(Boolean).length;
  const pending: number[] = [];
  for (const row of rows) {
    // Si la limpieza anterior dejó la nota mucho más corta, se parte del texto
    // original del agente (historial), siempre que nadie más la haya editado.
    let source = row.body;
    const original = (await db.prepare(`SELECT body FROM article_revisions WHERE article_id = ? AND editor_email = ? ORDER BY id ASC LIMIT 1`).bind(row.id, AGENT_EMAIL).first()) as { body?: string } | null;
    const others = (await db.prepare(`SELECT count(*) AS total FROM article_revisions WHERE article_id = ? AND editor_email <> ?`).bind(row.id, AGENT_EMAIL).first()) as { total?: number } | null;
    if (original?.body && !Number(others?.total ?? 0) && countWords(original.body) > countWords(row.body) * 1.2) {
      source = [...original.body.split(/\n{2,}/).filter((block) => !isCredit(block)), ...row.body.split(/\n{2,}/).filter(isCredit)].join("\n\n");
      restored += 1;
    }
    let blocks = source.split(/\n{2,}/).filter((block) => !/^Fuente consultada:/i.test(block.trim())).map((block) => (isCredit(block) ? block : removeMediaMentions(block))).filter(Boolean);
    const title = removeMediaMentions(row.title);
    const summary = row.summary ? removeMediaMentions(row.summary) : row.summary;
    const text = () => blocks.filter((block) => !isCredit(block)).join(" ");
    if (mentionsMedia(text()) && env.ANTHROPIC_API_KEY) {
      const fixed = await rewriteWithoutMedia(env.ANTHROPIC_API_KEY, model, blocks.filter((block) => !isCredit(block)));
      if (fixed) { blocks = [...fixed, ...blocks.filter(isCredit)]; byAi += 1; }
    }
    const body = blocks.join("\n\n");
    if (body !== row.body || title !== row.title || summary !== row.summary) {
      await db.prepare(`UPDATE articles SET title = ?, summary = ?, body = ?, seo_description = ?, updated_at = ? WHERE id = ?`).bind(title, summary, body, seo(summary ?? ""), new Date().toISOString(), row.id).run();
      changed += 1;
    }
    if (mentionsMedia([title, summary ?? "", text()].join(" "))) pending.push(row.id);
    if (countWords(body) < 150) short.push(row.id);
  }
  return { ok: true, detail: `${changed} de ${rows.length} notas del agente limpiadas (${byAi} corregidas con IA, ${restored} restauradas del original)`, pending, short };
}

// Vuelve a redactar una nota del agente desde sus fuentes (si quedó corta o mal escrita).
// Conserva la foto y su crédito; la versión anterior queda en el historial.
export async function rewriteAgentArticle(env: AgentEnv, articleId: number) {
  const db = env.DB;
  if (!env.ANTHROPIC_API_KEY) return { ok: false, detail: "Falta el secreto ANTHROPIC_API_KEY" };
  const article = (await db.prepare(`SELECT title, body FROM articles WHERE id = ?`).bind(articleId).first()) as unknown as { title: string; body: string } | null;
  if (!article) return { ok: false, detail: "No existe esa nota" };
  const seen = (await db.prepare(`SELECT url, source_id, title FROM agent_seen WHERE article_id = ?`).bind(articleId).all()).results as unknown as { url: string; source_id: string; title: string }[];
  const material: { name: string; title: string; link: string; text: string }[] = [];
  for (const row of seen.slice(0, 4)) {
    const source = NEWS_SOURCES.find((item) => item.id === row.source_id);
    const text = extractArticleText(await get(row.url).catch(() => ""));
    if (text.length > 200) material.push({ name: source?.name ?? row.source_id, title: row.title, link: row.url, text: text.slice(0, 7000) });
  }
  if (!material.length) return { ok: false, detail: "No se pudo leer el texto de las fuentes" };
  const model = env.NEWS_AGENT_MODEL || DEFAULT_MODEL;
  let draft = await writeWithClaude(env.ANTHROPIC_API_KEY, model, material, "Escribe entre 5 y 8 párrafos (250 a 450 palabras) con todos los datos de las fuentes, sin inventar nada.");
  draft = { ...draft, titular: removeMediaMentions(draft.titular), resumen: removeMediaMentions(draft.resumen), cuerpo: draft.cuerpo.map(removeMediaMentions).filter(Boolean) };
  if (mentionsMedia(draft.cuerpo.join(" "))) {
    const fixed = await rewriteWithoutMedia(env.ANTHROPIC_API_KEY, model, draft.cuerpo);
    if (fixed) draft = { ...draft, cuerpo: fixed };
  }
  const credit = article.body.split(/\n{2,}/).filter((block) => /^Fotos?: /.test(block.trim()));
  const body = [...draft.cuerpo, ...credit].join("\n\n");
  const title = draft.titular.trim().replace(/\.$/, "");
  const summary = draft.resumen.trim();
  const seo = summary.length <= 170 ? summary : `${summary.slice(0, 169).replace(/\s+\S*$/, "")}…`;
  await db.batch([
    db.prepare(`UPDATE articles SET title = ?, summary = ?, body = ?, seo_title = ?, seo_description = ?, updated_at = ? WHERE id = ?`).bind(title, summary, body, title.slice(0, 70), seo, new Date().toISOString(), articleId),
    db.prepare(`INSERT INTO article_revisions (article_id, editor_email, title, body, status, note) VALUES (?, ?, ?, ?, (SELECT status FROM articles WHERE id = ?), ?)`).bind(articleId, AGENT_EMAIL, title, body, articleId, `Reescrita por el agente IA desde sus fuentes: ${material.map((source) => `${source.name} (${source.link})`).join(", ")}.`),
  ]);
  return { ok: true, detail: `${title} — ${draft.cuerpo.join(" ").split(/\s+/).length} palabras` };
}

// ---------- ejecución ----------

export const AGENT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS agent_seen (url TEXT PRIMARY KEY NOT NULL, source_id TEXT NOT NULL, title TEXT NOT NULL, article_id INTEGER, seen_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS agent_seen_seen_at_idx ON agent_seen (seen_at)`,
  `CREATE TABLE IF NOT EXISTS agent_sources (id TEXT PRIMARY KEY NOT NULL, feed_url TEXT DEFAULT '' NOT NULL, last_count INTEGER DEFAULT 0 NOT NULL, last_note TEXT DEFAULT '' NOT NULL, checked_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS agent_runs (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, started_at TEXT NOT NULL, status TEXT NOT NULL, detail TEXT DEFAULT '' NOT NULL, article_id INTEGER)`,
];

export type AgentEnv = { DB: D1; BUCKET?: any; IMAGES?: any; INSTAGRAM_ACCESS_TOKEN?: string; INSTAGRAM_BUSINESS_ID?: string; YOUTUBE_API_KEY?: string; SERPER_API_KEY?: string; ANTHROPIC_API_KEY?: string; NEWS_AGENT_MODEL?: string; NEWS_AGENT_ENABLED?: string; NEWS_AGENT_MAX_PER_HOUR?: string };

// "hourly": la nota fija de cada hora (siempre intenta escribir una).
// "alert": revisión cada 10 minutos; solo escribe si salió una noticia
// importante nueva (en 2 o más medios, o de una fuente oficial, y reciente).
export type AgentMode = "hourly" | "alert";

export function isBreakingCluster(cluster: { items: FeedItem[] }, now = Date.now()) {
  const dated = cluster.items.map((item) => item.date).filter((date): date is number => date !== null);
  const newest = dated.length ? Math.max(...dated) : null;
  const sources = new Set(cluster.items.map((item) => item.sourceId)).size;
  const official = cluster.items.some((item) => item.official);
  if (newest !== null) return now - newest < 75 * 60_000 && (sources >= 2 || official);
  // Sin fecha (portadas sin RSS): solo cuenta si ya lo publican 2 medios.
  return sources >= 2;
}
export type AgentResult = { status: "ok" | "skipped" | "error"; detail: string; articleId?: number };

function slugify(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
}

// focus: escribir solo de esa sección (p. ej. "deportes").
export async function runNewsAgent(env: AgentEnv, trigger = "cron", mode: AgentMode = "hourly", focus = ""): Promise<AgentResult> {
  const db = env.DB;
  await db.batch(AGENT_SCHEMA.map((statement) => db.prepare(statement)));
  const startedAt = new Date().toISOString();
  const finish = async (result: AgentResult) => {
    // Las revisiones de alerta sin novedad no se anotan, para no llenar el historial.
    if (mode === "alert" && result.status === "skipped") return result;
    await db.prepare(`INSERT INTO agent_runs (started_at, status, detail, article_id) VALUES (?, ?, ?, ?)`).bind(startedAt, result.status, `[${trigger}] ${result.detail}`.slice(0, 900), result.articleId ?? null).run();
    await db.prepare(`DELETE FROM agent_runs WHERE id NOT IN (SELECT id FROM agent_runs ORDER BY id DESC LIMIT 200)`).run();
    await db.prepare(`DELETE FROM agent_seen WHERE seen_at < ?`).bind(new Date(Date.now() - 10 * 86400_000).toISOString()).run();
    return result;
  };

  try {
    if (env.NEWS_AGENT_ENABLED === "false") return await finish({ status: "skipped", detail: "Agente apagado (NEWS_AGENT_ENABLED=false)" });
    if (!env.ANTHROPIC_API_KEY) return await finish({ status: "error", detail: "Falta el secreto ANTHROPIC_API_KEY en Cloudflare" });

    const links = new Set<string>();
    const all = (await Promise.all(NEWS_SOURCES.map((source) => readSource(db, source).catch(() => [])))).flat().filter((item) => !links.has(item.link) && Boolean(links.add(item.link)));
    if (!all.length) return await finish({ status: "error", detail: "Ninguna fuente respondió" });

    // Quitar lo ya visto y lo viejo (más de 18 horas).
    const seenRows = (await db.prepare(`SELECT url, title, article_id FROM agent_seen WHERE seen_at > ?`).bind(new Date(Date.now() - 3 * 86400_000).toISOString()).all()).results as { url: string; title: string; article_id: number | null }[];
    const seenUrls = new Set(seenRows.map((row) => row.url));
    const fresh = all.filter((item) => !seenUrls.has(item.link) && (item.date === null || Date.now() - item.date < 18 * 3600_000));

    // Hechos ya cubiertos: notas del agente y titulares recientes del periódico.
    const recentTitles = ((await db.prepare(`SELECT title FROM articles WHERE created_at > ? OR published_at > ?`).bind(new Date(Date.now() - 48 * 3600_000).toISOString().replace("T", " ").slice(0, 19), new Date(Date.now() - 48 * 3600_000).toISOString()).all()).results as { title: string }[]).map((row) => row.title);
    const covered = [...recentTitles, ...seenRows.filter((row) => row.article_id).map((row) => row.title)].map(titleTokens);

    let clusters = clusterItems(fresh).filter((cluster) => !covered.some((tokens) => similarity(tokens, cluster.tokens) >= 0.5));
    if (mode === "alert") {
      // Cada 10 minutos: cualquier noticia nueva de las fuentes, de cualquier
      // sección (una por revisión, primero las de último minuto). Topes para
      // no pasar del presupuesto: NEWS_AGENT_MAX_PER_HOUR (6) y NEWS_AGENT_MAX_PER_DAY (70).
      clusters.sort((a, b) => Number(isBreakingCluster(b)) - Number(isBreakingCluster(a)) || b.score - a.score);
      if (!clusters.length) return await finish({ status: "skipped", detail: "Sin noticias nuevas" });
      const dayLimit = Math.max(1, Number((env as { NEWS_AGENT_MAX_PER_DAY?: string }).NEWS_AGENT_MAX_PER_DAY) || 70);
      const lastDay = await db.prepare(`SELECT count(*) AS total FROM articles WHERE author_email = ? AND created_at > ?`).bind(AGENT_EMAIL, new Date(Date.now() - 24 * 3600_000).toISOString()).first();
      if (Number(lastDay?.total ?? 0) >= dayLimit) return await finish({ status: "skipped", detail: `Límite de ${dayLimit} notas por día alcanzado` });
      const limit = Math.max(1, Number(env.NEWS_AGENT_MAX_PER_HOUR) || 6);
      const lastHour = await db.prepare(`SELECT count(*) AS total FROM articles WHERE author_email = ? AND created_at > ?`).bind(AGENT_EMAIL, new Date(Date.now() - 3600_000).toISOString()).first();
      if (Number(lastHour?.total ?? 0) >= limit) return await finish({ status: "skipped", detail: `Límite de ${limit} notas por hora alcanzado` });
    }
    if (focus) {
      clusters = clusters.filter((cluster) => sectionOf(cluster) === focus);
      if (!clusters.length) return await finish({ status: "skipped", detail: `Sin hechos nuevos de ${focus} (${all.length} notas leídas)` });
    } else if (mode === "hourly") {
      // Variedad: si en las últimas 24 horas hubo menos de 4 notas de deportes o
      // de entretenimiento, esos hechos suben en la lista.
      const counts = (await db.prepare(`SELECT category_slug AS slug, count(*) AS total FROM articles WHERE author_email = ? AND created_at > ? GROUP BY category_slug`).bind(AGENT_EMAIL, new Date(Date.now() - 24 * 3600_000).toISOString()).all()).results as { slug: string; total: number }[];
      for (const cluster of clusters) {
        const section = sectionOf(cluster);
        if (section && Number(counts.find((row) => row.slug === section)?.total ?? 0) < 4) cluster.score += 6;
      }
      clusters.sort((a, b) => b.score - a.score);
    }
    if (!clusters.length) return await finish({ status: "skipped", detail: `Sin hechos nuevos (${all.length} notas leídas)` });

    const markSeen = async (cluster: Cluster, articleId: number | null) => {
      const now = new Date().toISOString();
      await db.batch(cluster.items.map((item) => db.prepare(`INSERT OR REPLACE INTO agent_seen (url, source_id, title, article_id, seen_at) VALUES (?, ?, ?, ?, ?)`).bind(item.link, item.sourceId, item.title, articleId, now)));
    };

    // Se prueban los 4 hechos más importantes hasta encontrar uno con texto suficiente.
    let chosen: Cluster | null = null;
    let material: { name: string; title: string; link: string; text: string }[] = [];
    for (const cluster of clusters.slice(0, focus ? 8 : 4)) {
      // Una fuente por medio, máximo 3, priorizando las oficiales.
      const picked: FeedItem[] = [];
      for (const item of [...cluster.items].sort((a, b) => Number(b.official) - Number(a.official))) {
        if (picked.length < 3 && !picked.some((other) => other.sourceName === item.sourceName)) picked.push(item);
      }
      const texts = [];
      for (const item of picked) {
        let text = item.content.length > 400 ? item.content : "";
        if (!text) text = extractArticleText(await get(item.link).catch(() => ""));
        if (text.length < 400 && item.summary.length > text.length) text = item.summary;
        if (text.length > 200) texts.push({ name: item.sourceName, title: item.title, link: item.link, text: text.slice(0, 7000) });
      }
      if (texts.reduce((total, source) => total + source.text.length, 0) >= 600) { chosen = cluster; material = texts; break; }
      await markSeen(cluster, null);
    }
    if (!chosen) return await finish({ status: "skipped", detail: `No se pudo leer el texto de los hechos principales (${all.length} notas leídas)` });

    const model = env.NEWS_AGENT_MODEL || DEFAULT_MODEL;
    // Si la respuesta llega mal (error pasajero o formato raro), se intenta una vez más.
    let draft = await writeWithClaude(env.ANTHROPIC_API_KEY, model, material)
      .catch(() => writeWithClaude(env.ANTHROPIC_API_KEY!, model, material, 'Responde solo con la herramienta guardar_borrador y todos sus campos. "cuerpo" es una lista de párrafos.'));
    let ratio = copiedRatio(draft.cuerpo.join(" "), material.map((source) => source.text));
    if (ratio > 0.04) {
      const rewritten = await writeWithClaude(env.ANTHROPIC_API_KEY, model, material, `Tu versión anterior repetía frases de las fuentes (${Math.round(ratio * 100)}%). Reescribe todo con palabras y orden propios.`).catch(() => null);
      if (rewritten) {
        const rewrittenRatio = copiedRatio(rewritten.cuerpo.join(" "), material.map((source) => source.text));
        if (rewrittenRatio <= ratio) { draft = rewritten; ratio = rewrittenRatio; }
      }
    }

    // Sin menciones a otros medios: se quitan y, si queda alguna, se reescribe una vez.
    const cleanDraft = (value: AgentDraft): AgentDraft => ({ ...value, titular: removeMediaMentions(value.titular), resumen: removeMediaMentions(value.resumen), cuerpo: value.cuerpo.map(removeMediaMentions).filter(Boolean) });
    const draftText = (value: AgentDraft) => [value.titular, value.resumen, ...value.cuerpo].join(" ");
    draft = cleanDraft(draft);
    if (mentionsMedia(draftText(draft))) {
      const again = await writeWithClaude(env.ANTHROPIC_API_KEY, model, material, "Tu versión anterior mencionaba a otros medios de comunicación. VD Noticias es un periódico: escribe los hechos como información propia, sin nombrar a ningún medio.").catch(() => null);
      if (again) { const cleaned = cleanDraft(again); if (!mentionsMedia(draftText(cleaned))) draft = cleaned; }
      if (mentionsMedia(draftText(draft))) {
        const fixed = await rewriteWithoutMedia(env.ANTHROPIC_API_KEY, model, draft.cuerpo);
        if (fixed) draft = { ...draft, cuerpo: fixed };
      }
    }

    // Mínimo para publicar: 150 palabras. Si salió corta, se pide una versión más completa.
    const bodyWords = (value: AgentDraft) => value.cuerpo.join(" ").split(/\s+/).filter(Boolean).length;
    if (bodyWords(draft) < 200) {
      const longer = await writeWithClaude(env.ANTHROPIC_API_KEY, model, material, "Tu versión anterior quedó muy corta. Escribe entre 5 y 8 párrafos (250 a 450 palabras) con todos los datos de las fuentes, sin inventar nada.").catch(() => null);
      if (longer) { const cleaned = cleanDraft(longer); if (bodyWords(cleaned) > bodyWords(draft) && !mentionsMedia(draftText(cleaned))) draft = cleaned; }
    }

    const title = draft.titular.trim().replace(/\.$/, "");
    const summary = draft.resumen.trim();
    const paragraphs = draft.cuerpo.map((paragraph) => paragraph.trim()).filter(Boolean);
    // Imagen: foto oficial, fotos libres de Wikimedia o collage. Si no hay, queda sin foto.
    const imageLog: string[] = [];
    const image = await findArticleImage(env, { title, items: chosen.items, people: (draft.personas ?? []).filter((person) => person?.nombre).map((person) => ({ name: person.nombre, artisticName: person.nombre_artistico || undefined, instagram: person.instagram || undefined })), place: draft.lugar ?? "", log: imageLog }, AGENT_EMAIL).catch((error) => { imageLog.push(`error: ${error instanceof Error ? error.message : String(error)}`.slice(0, 120)); return null; });
    // Las fuentes no van en la nota publicada: quedan en el historial (nota de revisión).
    const body = [...paragraphs, ...(image ? [image.credit] : [])].join("\n\n");
    const categorySlug = focus && SECTIONS.includes(focus) ? focus : SECTIONS.includes(draft.seccion) ? draft.seccion : "nacionales";
    const province = PROVINCES.some((item) => item.slug === draft.provincia) ? draft.provincia : null;
    const now = new Date().toISOString();
    const slug = `${slugify(title) || "noticia"}-${Date.now().toString(36)}`;

    const inserted = await db.prepare(`INSERT INTO articles (title, slug, summary, body, category_slug, author_email, hero_image_url, province, status, is_breaking, is_featured, seo_title, seo_description, published_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, 0, ?, ?, NULL, ?, ?) RETURNING id`)
      .bind(title, slug, summary, body, categorySlug, AGENT_EMAIL, image?.heroImageUrl ?? null, province, (draft.ultima_hora || (mode === "alert" && isBreakingCluster(chosen))) ? 1 : 0, title.slice(0, 70), summary.slice(0, 170), now, now).first();
    const articleId = Number(inserted?.id);
    const note = `${mode === "alert" && isBreakingCluster(chosen) ? "Último minuto. " : ""}Borrador del agente IA (${model}). Fuentes: ${material.map((source) => `${source.name} (${source.link})`).join(", ")}. Frases repetidas: ${Math.round(ratio * 100)}%. ${image ? image.credit : "Sin foto: falta que el editor la agregue."} Imagen: ${imageLog.join(" · ") || "—"}.`;
    await db.batch([
      db.prepare(`INSERT INTO article_revisions (article_id, editor_email, title, body, status, note) VALUES (?, ?, ?, ?, 'draft', ?)`).bind(articleId, AGENT_EMAIL, title, body, note),
      db.prepare(`INSERT INTO audit_log (actor_email, action, entity_type, entity_id, detail) VALUES (?, 'article.created', 'article', ?, 'draft (agente IA)')`).bind(AGENT_EMAIL, String(articleId)),
    ]);
    await markSeen(chosen, articleId);
    return await finish({ status: "ok", detail: `${title} — ${note}`, articleId });
  } catch (error) {
    return await finish({ status: "error", detail: error instanceof Error ? error.message : String(error) });
  }
}
