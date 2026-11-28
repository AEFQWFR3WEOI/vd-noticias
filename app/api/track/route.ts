import { normalizeTrackedPath, recordView } from "../../lib/analytics";

// Cuenta una visita. Se llama desde el navegador del lector (los robots casi nunca ejecutan JavaScript).
export async function POST(request: Request) {
  try {
    const agent = request.headers.get("user-agent") || "";
    if (/bot|crawl|spider|slurp|facebookexternalhit|preview|headless/i.test(agent)) return new Response(null, { status: 204 });
    const path = normalizeTrackedPath(await request.text());
    if (path) await recordView(path);
  } catch { /* nunca romper la página por una estadística */ }
  return new Response(null, { status: 204 });
}
