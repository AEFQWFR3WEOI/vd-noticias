import { getDbReady } from "../../../db";
import { getEditorialUser } from "../../lib/editorial-auth";
import { storeImage } from "../../lib/news-images";
import { renderPortada } from "../../lib/portada";

type Bucket = { get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } } | null> };

// «Hacer portada»: el editor escoge las fotos y el sistema arma la portada
// con el diseño VD (personas a los lados, foto del hecho en el círculo, sin logo).
export async function POST(request: Request) {
  const user = await getEditorialUser();
  if (!user) return Response.json({ error: "Acceso no autorizado" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { people?: string[]; circle?: string; credit?: string; title?: string };
  await getDbReady();
  const { env } = await import("cloudflare:workers");
  const bucket = (env as unknown as { BUCKET?: Bucket }).BUCKET;
  if (!bucket) return Response.json({ error: "Biblioteca multimedia no disponible" }, { status: 500 });

  async function load(url?: string) {
    const id = Number(/\/api\/media\/(\d+)/.exec(String(url ?? ""))?.[1]);
    if (!id) return null;
    const asset = await env.DB.prepare(`SELECT object_key, content_type FROM media_assets WHERE id = ?`).bind(id).first() as { object_key: string; content_type: string } | null;
    if (!asset || !asset.content_type.startsWith("image/")) return null;
    const object = await bucket!.get(asset.object_key);
    return object ? { bytes: new Uint8Array(await object.arrayBuffer()), type: asset.content_type } : null;
  }

  const people = (await Promise.all((body.people ?? []).slice(0, 2).map(load))).filter((item) => item !== null);
  const circle = await load(body.circle);
  if (!people.length && !circle) return Response.json({ error: "Sube al menos una foto" }, { status: 400 });
  const credit = String(body.credit ?? "").trim().slice(0, 150);
  try {
    const file = await renderPortada(env.IMAGES, { people, circle, credit });
    const url = await storeImage({ DB: env.DB, BUCKET: env.BUCKET }, file, String(body.title ?? "Portada"), credit || "Portada", user.email);
    return Response.json({ url });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "No se pudo hacer la portada" }, { status: 500 });
  }
}
