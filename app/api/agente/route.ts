import { getDbReady } from "../../../db";
import { canPublish, getEditorialUser } from "../../lib/editorial-auth";
import { AGENT_SCHEMA, cleanAgentArticles, NEWS_SOURCES, redoArticleImage, rewriteAgentArticle, runNewsAgent } from "../../lib/news-agent";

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
  const input = (await request.json().catch(() => null)) as { rehacerImagen?: number; personas?: unknown; probarRecorte?: string; seccion?: string; limpiarFuentes?: boolean; reescribir?: number } | null;
  // Muestra el recorte (igual que en la portada) para revisarlo a ojo.
  if (input?.probarRecorte && (input as { ver?: boolean }).ver) {
    const images = (env as unknown as { IMAGES: { input(stream: ReadableStream): { transform(options: Record<string, unknown>): { output(options: { format: string }): Promise<{ response(): Response }> } } } }).IMAGES;
    const source = new Uint8Array(await (await fetch(String(input.probarRecorte), { headers: { "user-agent": "Mozilla/5.0" } })).arrayBuffer());
    const stream = new Response(source as unknown as BodyInit).body as ReadableStream;
    const result = await images.input(stream).transform({ height: 900, fit: "scale-down", segment: "foreground" }).output({ format: "image/png" });
    return result.response();
  }
  // Prueba del recorte de personas (quitar el fondo): dice qué método funciona.
  if (input?.probarRecorte) {
    const url = String(input.probarRecorte);
    const report: Record<string, unknown> = {};
    const describe = (bytes: Uint8Array) => {
      const png = bytes[0] === 0x89 && bytes[1] === 0x50;
      const webp = bytes[8] === 0x57 && bytes[9] === 0x45;
      return { size: bytes.length, png, pngColorType: png ? bytes[25] : null, webp, webpAlpha: webp ? Boolean(bytes[20] & 0x10) : null };
    };
    try {
      const source = new Uint8Array(await (await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } })).arrayBuffer());
      report.source = describe(source);
      const images = (env as unknown as { IMAGES: { input(stream: ReadableStream): { transform(options: Record<string, unknown>): { output(options: { format: string }): Promise<{ response(): Response }> } } } }).IMAGES;
      for (const [name, transform, format] of [
        ["binding-png", { segment: "foreground" }, "image/png"],
        ["binding-png-bg", { segment: "foreground", background: "rgba(0,0,0,0)" }, "image/png"],
        ["binding-webp", { segment: "foreground" }, "image/webp"],
      ] as [string, Record<string, unknown>, string][]) {
        try {
          const stream = new Response(source as unknown as BodyInit).body as ReadableStream;
          const result = await images.input(stream).transform(transform).output({ format });
          report[name] = describe(new Uint8Array(await result.response().arrayBuffer()));
        } catch (error) { report[name] = String(error instanceof Error ? error.message : error).slice(0, 200); }
      }
      try {
        const response = await fetch(url, { cf: { image: { segment: "foreground", format: "png" } } } as RequestInit);
        report["fetch-cf-image"] = { status: response.status, resized: response.headers.get("cf-resized"), ...describe(new Uint8Array(await response.arrayBuffer())) };
      } catch (error) { report["fetch-cf-image"] = String(error instanceof Error ? error.message : error).slice(0, 200); }
    } catch (error) { report.error = String(error instanceof Error ? error.message : error).slice(0, 200); }
    return Response.json(report);
  }
  // Quita de las notas del agente las menciones a otros medios y «Fuente consultada».
  if (input?.limpiarFuentes) return Response.json(await cleanAgentArticles(env));
  if (input?.reescribir) return Response.json(await rewriteAgentArticle(env, Number(input.reescribir)));
  if (input?.rehacerImagen) {
    const names = Array.isArray(input.personas) ? input.personas.map((name) => String(name)) : [];
    const redone = await redoArticleImage(env, Number(input.rehacerImagen), names);
    return Response.json(redone, { status: redone.ok ? 200 : 422 });
  }
  // Con { seccion: "deportes" } escribe una nota solo de esa sección.
  const focus = typeof input?.seccion === "string" ? input.seccion.trim().toLowerCase() : "";
  const result = await runNewsAgent(env, `manual ${user.email}`, "hourly", focus);
  return Response.json(result, { status: result.status === "error" ? 500 : 200 });
}
