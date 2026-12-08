import { getDbReady } from "../../../db";
import { canPublish, getEditorialUser } from "../../lib/editorial-auth";
import { AGENT_SCHEMA, NEWS_SOURCES, redoArticleImage, runNewsAgent } from "../../lib/news-agent";

// Estado del agente de redacción IA (editores y administradores).
export async function GET() {
  const user = await getEditorialUser();
  if (!user || !canPublish(user.role)) return Response.json({ error: "Acceso no autorizado" }, { status: 401 });
  await getDbReady();
  const { env } = await import("cloudflare:workers");
  await env.DB.batch(AGENT_SCHEMA.map((statement: string) => env.DB.prepare(statement)));
  const runs = (await env.DB.prepare(`SELECT id, started_at, status, detail, article_id FROM agent_runs ORDER BY id DESC LIMIT 30`).all()).results;
  const saved = (await env.DB.prepare(`SELECT id, feed_url, last_count, last_note, checked_at FROM agent_sources`).all()).results as { id: string }[];
  const sources = NEWS_SOURCES.map((source) => ({ id: source.id, name: source.name, ...(saved.find((row) => row.id === source.id) ?? {}) }));
  return Response.json({ instagram: Boolean(env.INSTAGRAM_ACCESS_TOKEN && env.INSTAGRAM_BUSINESS_ID), youtube: Boolean(env.YOUTUBE_API_KEY), google: Boolean(env.SERPER_API_KEY), configured: Boolean(env.ANTHROPIC_API_KEY), enabled: env.NEWS_AGENT_ENABLED !== "false", runs, sources });
}

// «Escribir una ahora»: ejecuta el agente fuera de su horario (solo administradores).
// Con { rehacerImagen: id, personas: ["Nombre"] } vuelve a buscar la imagen de esa nota.
export async function POST(request: Request) {
  const user = await getEditorialUser();
  if (!user || user.role !== "administrator") return Response.json({ error: "Solo el administrador puede ejecutar el agente" }, { status: 403 });
  await getDbReady();
  const { env } = await import("cloudflare:workers");
  const input = (await request.json().catch(() => null)) as { rehacerImagen?: number; personas?: unknown } | null;
  if (input?.rehacerImagen) {
    const names = Array.isArray(input.personas) ? input.personas.map((name) => String(name)) : [];
    const redone = await redoArticleImage(env, Number(input.rehacerImagen), names);
    return Response.json(redone, { status: redone.ok ? 200 : 422 });
  }
  const result = await runNewsAgent(env, `manual ${user.email}`);
  return Response.json(result, { status: result.status === "error" ? 500 : 200 });
}
