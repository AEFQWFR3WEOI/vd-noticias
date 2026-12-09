// Receta de cada portada: guarda sus capas (personas ya recortadas y la foto
// del hecho) para que el editor pueda cambiarla después sin empezar de cero.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PortadaImage, PreparedPortada } from "./portada";
import type { LayerAdjust, LayerBox } from "./portada-svg";

export type RecipeLayer = LayerAdjust & { key: string; type: string; width?: number; height?: number; box?: LayerBox; cutout?: boolean };
export type PortadaRecipe = { people: RecipeLayer[]; scene: RecipeLayer | null; credit: string; framed?: boolean };
type Env = { DB: any; BUCKET?: any };

const TABLE = `CREATE TABLE IF NOT EXISTS portada_recipes (media_id INTEGER PRIMARY KEY, recipe TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
export const LAYER_KEY = /^portadas\/capas\/[\w-]+\.(png|jpg|webp)$/;

const clamp = (value: unknown, min: number, max: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : undefined;
};

// Ajustes hechos a mano, siempre dentro de un rango razonable.
export function cleanAdjust(value: any): LayerAdjust {
  return {
    zoom: clamp(value?.zoom, 0.3, 3),
    dx: clamp(value?.dx, -1500, 1500),
    dy: clamp(value?.dy, -1500, 1500),
    gray: typeof value?.gray === "boolean" ? value.gray : undefined,
  };
}

async function putLayer(env: Env, image: PortadaImage): Promise<RecipeLayer> {
  let key = image.key && LAYER_KEY.test(image.key) ? image.key : "";
  if (!key) {
    const extension = image.type.includes("png") ? "png" : image.type.includes("webp") ? "webp" : "jpg";
    key = `portadas/capas/${crypto.randomUUID()}.${extension}`;
    await env.BUCKET.put(key, image.bytes, { httpMetadata: { contentType: image.type } });
  }
  const box = image.box ? { x: image.box.x, y: image.box.y, w: image.box.w, h: image.box.h } : undefined;
  return { key, type: image.type, width: image.width, height: image.height, box, cutout: image.cutout, ...cleanAdjust(image) };
}

export async function savePortadaRecipe(env: Env, mediaId: number, prepared: PreparedPortada) {
  if (!env.BUCKET || !mediaId) return;
  const recipe: PortadaRecipe = {
    people: await Promise.all(prepared.people.map((person) => putLayer(env, person))),
    scene: prepared.circle ? await putLayer(env, prepared.circle) : null,
    credit: prepared.credit,
    framed: prepared.framed,
  };
  await env.DB.prepare(TABLE).run();
  await env.DB.prepare(`INSERT OR REPLACE INTO portada_recipes (media_id, recipe) VALUES (?, ?)`).bind(mediaId, JSON.stringify(recipe)).run();
}

export async function loadPortadaRecipe(env: Env, mediaId: number): Promise<PortadaRecipe | null> {
  await env.DB.prepare(TABLE).run();
  const row = await env.DB.prepare(`SELECT recipe FROM portada_recipes WHERE media_id = ?`).bind(mediaId).first();
  return row ? (JSON.parse(String(row.recipe)) as PortadaRecipe) : null;
}

// Capa guardada → imagen lista para dibujar (ya recortada, no se procesa otra vez).
export async function loadLayer(env: Env, layer: any): Promise<PortadaImage | null> {
  const key = String(layer?.key ?? "");
  if (!LAYER_KEY.test(key) || !env.BUCKET) return null;
  const object = await env.BUCKET.get(key);
  if (!object) return null;
  const box = layer.box && [layer.box.x, layer.box.y, layer.box.w, layer.box.h].every((value: unknown) => Number.isFinite(Number(value)))
    ? { x: Number(layer.box.x), y: Number(layer.box.y), w: Number(layer.box.w), h: Number(layer.box.h) }
    : undefined;
  return {
    bytes: new Uint8Array(await object.arrayBuffer()),
    type: String(layer.type || object.httpMetadata?.contentType || "image/png"),
    width: clamp(layer.width, 1, 10000),
    height: clamp(layer.height, 1, 10000),
    box,
    cutout: Boolean(layer.cutout),
    key,
    prepared: true,
    ...cleanAdjust(layer),
  };
}
