import { getDbReady } from "../../db";

/** Día actual en República Dominicana (YYYY-MM-DD). */
export function rdDay(offsetDays = 0) {
  const date = new Date(Date.now() - offsetDays * 86_400_000);
  return date.toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" });
}

type Stmt = { bind(...values: unknown[]): Stmt; run(): Promise<unknown>; all<T>(): Promise<{ results: T[] }> };
type MiniD1 = { prepare(query: string): Stmt };

async function d1() {
  await getDbReady();
  const { env } = await import("cloudflare:workers");
  return env.DB as unknown as MiniD1;
}

/** Rutas que se cuentan: portada, noticias, secciones, videos y reels. */
export function normalizeTrackedPath(raw: unknown) {
  const path = String(raw ?? "").split(/[?#]/)[0].slice(0, 200);
  if (path === "/") return path;
  if (/^\/(noticia|seccion|videos|reels|denuncia|opinion)(\/[a-z0-9-]+)*\/?$/.test(path)) return path.replace(/\/$/, "");
  return null;
}

export async function recordView(path: string) {
  const db = await d1();
  await db.prepare(`INSERT INTO page_views (day, path, views) VALUES (?, ?, 1) ON CONFLICT(day, path) DO UPDATE SET views = views + 1`).bind(rdDay(), path).run();
}

export type MostReadArticle = { slug: string; title: string; categorySlug: string; heroImageUrl: string | null; publishedAt: string | null; views: number };

/** Noticias publicadas más leídas en los últimos `days` días. */
export async function getMostRead(days = 7, limit = 5): Promise<MostReadArticle[]> {
  try {
    const db = await d1();
    const { results } = await db.prepare(
      `SELECT a.slug, a.title, a.category_slug AS categorySlug, a.hero_image_url AS heroImageUrl, a.published_at AS publishedAt, SUM(v.views) AS views
       FROM page_views v JOIN articles a ON v.path = '/noticia/' || a.slug
       WHERE v.day >= ? AND a.status = 'published'
       GROUP BY a.id ORDER BY views DESC LIMIT ?`,
    ).bind(rdDay(days - 1), limit).all<MostReadArticle>();
    return results;
  } catch { return []; }
}

export type AudienceStats = { today: number; week: number; month: number; daily: { day: string; views: number }[]; topArticles: MostReadArticle[]; topSections: { path: string; views: number }[] };

export async function getAudienceStats(): Promise<AudienceStats> {
  const db = await d1();
  const { results: dailyRows } = await db.prepare(`SELECT day, SUM(views) AS views FROM page_views WHERE day >= ? GROUP BY day ORDER BY day`).bind(rdDay(29)).all<{ day: string; views: number }>();
  const byDay = new Map(dailyRows.map((row) => [row.day, Number(row.views)]));
  const daily = Array.from({ length: 14 }, (_, index) => { const day = rdDay(13 - index); return { day, views: byDay.get(day) ?? 0 }; });
  const sumSince = (offset: number) => dailyRows.filter((row) => row.day >= rdDay(offset)).reduce((total, row) => total + Number(row.views), 0);
  const { results: topSections } = await db.prepare(`SELECT path, SUM(views) AS views FROM page_views WHERE day >= ? AND path NOT LIKE '/noticia/%' GROUP BY path ORDER BY views DESC LIMIT 6`).bind(rdDay(6)).all<{ path: string; views: number }>();
  return { today: sumSince(0), week: sumSince(6), month: sumSince(29), daily, topArticles: await getMostRead(7, 10), topSections };
}
