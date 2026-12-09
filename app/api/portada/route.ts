/* eslint-disable @typescript-eslint/no-explicit-any */
import { getDbReady } from "../../../db";
import { getEditorialUser } from "../../lib/editorial-auth";
import { storeImage } from "../../lib/news-images";
import { renderPortada, type PortadaImage } from "../../lib/portada";
import { cleanAdjust, LAYER_KEY, loadLayer, loadPortadaRecipe } from "../../lib/portada-recipe";

const mediaId = (value: unknown) => Number(/\/api\/media\/(\d+)/.exec(String(value ?? ""))?.[1] ?? value) || 0;

// GET ?media=/api/media/123 → receta de la portada (para editarla).
// GET ?capa=portadas/capas/… → una capa guardada (persona recortada o fondo).
export async function GET(request: Request) {
  const user = await getEditorialUser();
  if (!user) return Response.json({ error: "Acceso no autorizado" }, { status: 401 });
  await getDbReady();
  const { env } = await import("cloudflare:workers");
  const e = env as any;
  const url = new URL(request.url);
  const capa = url.searchParams.get("capa");
  if (capa) {
    if (!LAYER_KEY.test(capa)) return Response.json({ error: "Capa inválida" }, { status: 400 });
    const object = await e.BUCKET?.get(capa);
    if (!object) return Response.json({ error: "Capa no encontrada" }, { status: 404 });
    return new Response(object.body, { headers: { "content-type": object.httpMetadata?.contentType ?? "image/png", "cache-control": "private, max-age=86400" } });
  }
  const id = mediaId(url.searchParams.get("media"));
  if (!id) return Response.json({ error: "Falta la portada" }, { status: 400 });
  const recipe = await loadPortadaRecipe(e, id);
  if (!recipe) return Response.json({ error: "Esta portada se hizo antes de que se pudieran editar. Hazla de nuevo con «Hacer portada» o pide al agente que la rehaga." }, { status: 404 });
  return Response.json({ recipe });
}

// «Hacer portada»: el editor escoge las fotos y el sistema arma la portada con
// el diseño VD. «Editar portada»: llega la receta (capas guardadas, fotos nuevas
// y ajustes hechos a mano) y se dibuja de nuevo.
export async function POST(request: Request) {
  const user = await getEditorialUser();
  if (!user) return Response.json({ error: "Acceso no autorizado" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { people?: string[]; circle?: string; credit?: string; title?: string; recipe?: any };
  await getDbReady();
  const { env } = await import("cloudflare:workers");
  const e = env as any;
  if (!e.BUCKET) return Response.json({ error: "Biblioteca multimedia no disponible" }, { status: 500 });

  async function load(url?: string): Promise<PortadaImage | null> {
    const id = mediaId(url);
    if (!id) return null;
    const asset = await e.DB.prepare(`SELECT object_key, content_type FROM media_assets WHERE id = ?`).bind(id).first() as { object_key: string; content_type: string } | null;
    if (!asset || !asset.content_type.startsWith("image/")) return null;
    const object = await e.BUCKET.get(asset.object_key);
    return object ? { bytes: new Uint8Array(await object.arrayBuffer()), type: asset.content_type } : null;
  }

  // Una capa de la receta: guardada (key) o foto nueva subida por el editor (url).
  async function layer(item: any): Promise<PortadaImage | null> {
    if (!item) return null;
    if (item.key) return loadLayer(e, item);
    const image = await load(item.url);
    return image ? { ...image, ...cleanAdjust(item) } : null;
  }

  let people: PortadaImage[];
  let circle: PortadaImage | null;
  let credit: string;
  let framed: boolean | undefined;
  if (body.recipe) {
    const recipe = body.recipe;
    people = (await Promise.all((Array.isArray(recipe.people) ? recipe.people : []).slice(0, 2).map(layer))).filter((item): item is PortadaImage => item !== null);
    circle = await layer(recipe.scene);
    credit = String(recipe.credit ?? "").trim().slice(0, 150);
    framed = recipe.framed === undefined ? undefined : Boolean(recipe.framed);
  } else {
    people = (await Promise.all((body.people ?? []).slice(0, 2).map(load))).filter((item): item is PortadaImage => item !== null);
    circle = await load(body.circle);
    credit = String(body.credit ?? "").trim().slice(0, 150);
  }
  if (!people.length && !circle) return Response.json({ error: "Pon al menos una foto" }, { status: 400 });
  try {
    const file = await renderPortada(e.IMAGES, { people, circle, credit, framed });
    const url = await storeImage({ DB: e.DB, BUCKET: e.BUCKET }, file, String(body.title ?? "Portada"), credit || "Portada", user.email);
    return Response.json({ url });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "No se pudo hacer la portada" }, { status: 500 });
  }
}
