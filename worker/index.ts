// Reintento de publicación (2 dic 2026).
/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import { runNewsAgent } from "../app/lib/news-agent";

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  BUCKET?: unknown;
  ANTHROPIC_API_KEY?: string;
  NEWS_AGENT_MODEL?: string;
  NEWS_AGENT_ENABLED?: string;
  NEWS_AGENT_MAX_PER_HOUR?: string;
  INSTAGRAM_ACCESS_TOKEN?: string;
  INSTAGRAM_BUSINESS_ID?: string;
  YOUTUBE_API_KEY?: string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // www.visiondominicanatv.com → visiondominicanatv.com (una sola dirección para Google).
    // La dirección *.workers.dev de producción también lleva al dominio (las
    // vistas previas de cada rama siguen funcionando en su propia dirección).
    // Todo a https://visiondominicanatv.com (sin www, sin http) para que Google
    // muestre una sola dirección segura.
    const isMainHost = url.hostname === "visiondominicanatv.com";
    if (url.hostname === "www.visiondominicanatv.com" || url.hostname === "vd-noticias.miguelitosuarez112004.workers.dev" || (isMainHost && url.protocol === "http:")) {
      url.hostname = "visiondominicanatv.com";
      url.protocol = "https:";
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    const response = await handler.fetch(request, env, ctx);
    if (!isMainHost) return response;
    // Le dice al navegador y a Google que este sitio siempre se abre con https.
    const secured = new Response(response.body, response);
    secured.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    return secured;
  },

  // Agente de redacción: cada hora deja una noticia nueva como borrador.
  // El horario está en wrangler.jsonc ("triggers").
  // Cada 10 minutos revisa las fuentes: a la hora en punto escribe la nota fija;
  // en las demás revisiones solo escribe si salió una noticia de último minuto.
  async scheduled(controller: { scheduledTime: number }, env: Env, ctx: ExecutionContext): Promise<void> {
    const minute = new Date(controller.scheduledTime).getUTCMinutes();
    const mode = minute < 5 ? "hourly" : "alert";
    ctx.waitUntil(runNewsAgent(env, mode === "hourly" ? "cada hora" : "último minuto", mode).then((result) => console.log("[agente-ia]", mode, result.status, result.detail)));
  },
};

export default worker;
