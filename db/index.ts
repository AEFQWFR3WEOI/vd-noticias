import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";
import { currentEditionArticles } from "./current-edition";

let initialization: Promise<void> | null = null;

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS editorial_users (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, role TEXT DEFAULT 'journalist' NOT NULL, password_hash TEXT, active INTEGER DEFAULT 1 NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS editorial_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, user_id INTEGER NOT NULL, token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL, last_seen_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS login_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, email TEXT NOT NULL, ip_address TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS login_attempts_email_idx ON login_attempts (email, created_at)`,
  `CREATE INDEX IF NOT EXISTS login_attempts_ip_idx ON login_attempts (ip_address, created_at)`,
  `CREATE TABLE IF NOT EXISTS broadcast_channels (id INTEGER PRIMARY KEY NOT NULL, enabled INTEGER DEFAULT 1 NOT NULL, always_on INTEGER DEFAULT 1 NOT NULL, is_live INTEGER DEFAULT 0 NOT NULL, source_mode TEXT DEFAULT 'automatic' NOT NULL, provider TEXT DEFAULT 'cloudflare' NOT NULL, primary_url TEXT DEFAULT '' NOT NULL, backup_url TEXT DEFAULT '' NOT NULL, continuity_url TEXT DEFAULT '' NOT NULL, title TEXT DEFAULT 'Visión Dominicana TV en vivo' NOT NULL, description TEXT DEFAULT 'Noticias, entrevistas y cobertura especial desde República Dominicana.' NOT NULL, poster_url TEXT DEFAULT '' NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS page_views (day TEXT NOT NULL, path TEXT NOT NULL, views INTEGER DEFAULT 0 NOT NULL, PRIMARY KEY (day, path))`,
  `CREATE TABLE IF NOT EXISTS polls (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, question TEXT NOT NULL, options TEXT NOT NULL, status TEXT DEFAULT 'active' NOT NULL, created_by TEXT DEFAULT '' NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS poll_votes (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, poll_id INTEGER NOT NULL, option_index INTEGER NOT NULL, voter_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL, UNIQUE (poll_id, voter_hash))`,
  `CREATE TABLE IF NOT EXISTS video_reels (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, url TEXT NOT NULL, shortcode TEXT NOT NULL UNIQUE, title TEXT DEFAULT '' NOT NULL, category TEXT DEFAULT '' NOT NULL, cover_url TEXT DEFAULT '' NOT NULL, format TEXT DEFAULT 'reel' NOT NULL, active INTEGER DEFAULT 1 NOT NULL, created_by TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS citizen_tips (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, name TEXT DEFAULT '' NOT NULL, phone TEXT DEFAULT '' NOT NULL, province TEXT DEFAULT '' NOT NULL, place TEXT DEFAULT '' NOT NULL, description TEXT NOT NULL, media_keys TEXT DEFAULT '[]' NOT NULL, allow_credit INTEGER DEFAULT 0 NOT NULL, status TEXT DEFAULT 'new' NOT NULL, ip_address TEXT DEFAULT '' NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, description TEXT DEFAULT '' NOT NULL, position INTEGER DEFAULT 0 NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS articles (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, summary TEXT DEFAULT '' NOT NULL, body TEXT DEFAULT '' NOT NULL, category_slug TEXT NOT NULL, author_email TEXT NOT NULL, hero_image_url TEXT, province TEXT, status TEXT DEFAULT 'draft' NOT NULL, is_breaking INTEGER DEFAULT 0 NOT NULL, is_featured INTEGER DEFAULT 0 NOT NULL, seo_title TEXT, seo_description TEXT, published_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS article_revisions (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, article_id INTEGER NOT NULL, editor_email TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, note TEXT DEFAULT '' NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS media_assets (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, object_key TEXT NOT NULL UNIQUE, filename TEXT NOT NULL, content_type TEXT NOT NULL, size INTEGER NOT NULL, alt_text TEXT DEFAULT '' NOT NULL, uploaded_by TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS broadcast_settings (id INTEGER PRIMARY KEY NOT NULL, is_live INTEGER DEFAULT 0 NOT NULL, stream_url TEXT DEFAULT '' NOT NULL, title TEXT DEFAULT 'Visión Dominicana TV en vivo' NOT NULL, description TEXT DEFAULT 'Noticias, entrevistas y cobertura especial desde República Dominicana.' NOT NULL, poster_url TEXT DEFAULT '' NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS broadcast_programs (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, kind TEXT DEFAULT 'program' NOT NULL, description TEXT DEFAULT '' NOT NULL, presenter TEXT DEFAULT '' NOT NULL, cover_image_url TEXT DEFAULT '' NOT NULL, schedule_day TEXT DEFAULT 'Próximamente' NOT NULL, schedule_time TEXT DEFAULT '' NOT NULL, destination_url TEXT DEFAULT '' NOT NULL, active INTEGER DEFAULT 1 NOT NULL, position INTEGER DEFAULT 0 NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ad_placements (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, dimensions TEXT NOT NULL, location TEXT NOT NULL, base_rate INTEGER DEFAULT 0 NOT NULL, active INTEGER DEFAULT 1 NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ad_campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, client_name TEXT NOT NULL, contact_email TEXT NOT NULL, placement_code TEXT NOT NULL, creative_media_id INTEGER, destination_url TEXT, starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, status TEXT DEFAULT 'proposal' NOT NULL, impressions INTEGER DEFAULT 0 NOT NULL, clicks INTEGER DEFAULT 0 NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS advertiser_leads (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, company TEXT NOT NULL, contact_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT DEFAULT '' NOT NULL, objective TEXT DEFAULT '' NOT NULL, budget TEXT DEFAULT '' NOT NULL, status TEXT DEFAULT 'new' NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS newsletter_subscribers (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, email TEXT NOT NULL UNIQUE, active INTEGER DEFAULT 1 NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS contact_messages (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, topic TEXT DEFAULT 'editorial' NOT NULL, message TEXT NOT NULL, status TEXT DEFAULT 'new' NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, actor_email TEXT NOT NULL, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, detail TEXT DEFAULT '' NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL)`,
];

const defaultCategories: Array<[string, string, string]> = [
  ["Nacionales", "nacionales", "Lo que pasa en República Dominicana"],
  ["Política", "politica", "Gobierno, partidos y Congreso"],
  ["Economía", "economia", "Mercados, empleo y negocios"],
  ["Mundo", "mundo", "Noticias internacionales"],
  ["Deportes", "deportes", "Béisbol, baloncesto y más"],
  ["Revista", "revista", "Historias y estilo de vida"],
  ["Entretenimiento", "entretenimiento", "Música, cine y farándula"],
  ["Tecnología", "tecnologia", "Innovación y vida digital"],
  ["Salud", "salud", "Salud pública y bienestar"],
  ["Educación", "educacion", "Escuelas, universidades y formación"],
  ["Turismo", "turismo", "Destinos y sector turístico"],
  ["Cultura", "cultura", "Arte, letras y tradición"],
  ["Opinión", "opinion", "Columnas y análisis"],
  ["Planeta", "planeta", "Medio ambiente y clima"],
  ["Videos", "videos", "Lo mejor de Visión Dominicana TV"],
];

const defaultAdPlacements: Array<[string, string, string, string]> = [
  ["homepage-top", "Impacto principal", "970x90", "Portada, parte superior"],
  ["homepage-middle", "Portada premium", "728x90", "Portada, zona central"],
  ["article-inline", "Dentro de noticia", "728x90", "Cuerpo de cada noticia"],
  ["sidebar-300x600", "Robapágina", "300x600", "Columna lateral"],
  ["branded-content", "Especial de marca", "Contenido", "Artículo patrocinado"],
];

export async function getDbReady() {
  const { env } = await import("cloudflare:workers");
  if (!env.DB) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Configure the DB binding in the Worker before using the database."
    );
  }
  initialization ??= (async () => {
    await env.DB.batch(schemaStatements.map((statement) => env.DB.prepare(statement)));

    await env.DB.prepare(
      `INSERT OR IGNORE INTO editorial_users (email, display_name, role, active) VALUES (?, ?, ?, 1)`
    )
      .bind("redaccion@vdnoticias.do", "Redacción VD Noticias", "editor")
      .run();

    await env.DB.prepare(
      `INSERT OR IGNORE INTO broadcast_settings (id, is_live, title, description) VALUES (1, 0, ?, ?)`
    )
      .bind(
        "Visión Dominicana TV en vivo",
        "Noticias, entrevistas y cobertura especial desde República Dominicana."
      )
      .run();

    // Columna «province» para instalaciones creadas antes del mapa Pulso RD.
    const articleColumns = await env.DB.prepare(`PRAGMA table_info(articles)`).all();
    const hasProvince = (articleColumns.results as { name: string }[]).some((column) => column.name === "province");
    if (!hasProvince) {
      await env.DB.prepare(`ALTER TABLE articles ADD COLUMN province TEXT`).run();
    }
    const reelColumns = await env.DB.prepare(`PRAGMA table_info(video_reels)`).all();
    if (!(reelColumns.results as { name: string }[]).some((column) => column.name === "format")) {
      await env.DB.prepare(`ALTER TABLE video_reels ADD COLUMN format TEXT DEFAULT 'reel' NOT NULL`).run();
    }

    // Secciones, espacios publicitarios y fila del canal en vivo. Solo se
    // insertan si faltan; nunca reemplazan lo que ya esté en la base.
    await env.DB.batch([
      ...defaultCategories.map(([name, slug, description], index) =>
        env.DB.prepare(
          `INSERT OR IGNORE INTO categories (name, slug, description, position) VALUES (?, ?, ?, ?)`
        ).bind(name, slug, description, index + 1)
      ),
      ...defaultAdPlacements.map(([code, name, dimensions, location]) =>
        env.DB.prepare(
          `INSERT OR IGNORE INTO ad_placements (code, name, dimensions, location, base_rate, active) VALUES (?, ?, ?, ?, 0, 1)`
        ).bind(code, name, dimensions, location)
      ),
      env.DB.prepare(`INSERT OR IGNORE INTO broadcast_channels (id) VALUES (1)`),
    ]);

    // Las notas de la edición inicial solo se insertan si no existen. Nunca se
    // sobrescriben, para no borrar los cambios que hagan los editores.
    const articleInsert = `INSERT INTO articles
      (title, slug, summary, body, category_slug, author_email, hero_image_url, status, is_breaking, is_featured, seo_title, seo_description, published_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO NOTHING`;

    await env.DB.batch(
      currentEditionArticles.map((article) =>
        env.DB
          .prepare(articleInsert)
          .bind(
            article.title,
            article.slug,
            article.summary,
            article.body,
            article.categorySlug,
            "redaccion@vdnoticias.do",
            article.heroImageUrl,
            article.isBreaking ? 1 : 0,
            article.isFeatured ? 1 : 0,
            article.title,
            article.summary,
            article.publishedAt,
            article.publishedAt,
            article.publishedAt
          )
      )
    );
  })();
  await initialization;
  return drizzle(env.DB, { schema });
}
