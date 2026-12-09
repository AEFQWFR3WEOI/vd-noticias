// Portadas de noticias con el estilo VD (sin logo):
//   - de fondo, la foto del hecho en gris con degradado rojo y textura de puntos;
//   - una o dos personas recortadas y grandes (la segunda en blanco y negro);
//   - el crédito de las fotos abajo a la izquierda.
// Las fotos oficiales sin personas van directas, a pantalla completa.
// Se dibuja como SVG y se convierte a imagen con resvg (funciona dentro de
// Cloudflare Workers). El recorte de las personas lo hace el servicio de
// imágenes de Cloudflare.

import { CREDIT_FONT_BASE64 } from "./fonts/credit-font";
import { buildLayersSvg, PORTADA_HEIGHT, PORTADA_WIDTH, type LayerAdjust, type LayerBox, type SvgLayer } from "./portada-svg";

export { PORTADA_HEIGHT, PORTADA_WIDTH };

/* eslint-disable @typescript-eslint/no-explicit-any */
// key/prepared: capa guardada de una portada anterior (ya recortada).
export type PortadaImage = LayerAdjust & { bytes: Uint8Array; type: string; width?: number; height?: number; cutout?: boolean; box?: LayerBox; key?: string; prepared?: boolean };
// framed: la foto del hecho no es oficial (Google/Instagram). Sin personas, va en
// un recuadro sobre el fondo VD, nunca a pantalla completa.
export type PortadaInput = { people: PortadaImage[]; circle?: PortadaImage | null; credit: string; framed?: boolean };


function base64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

// Espacio de cada persona en la portada (mismo cálculo que usa el SVG).
export function personSlots(count: number, hasCircle: boolean) {
  return count >= 2
    ? [{ x: 150, w: 560 }, { x: 680, w: 560 }]
    : [{ x: hasCircle ? 400 : 290, w: hasCircle ? 760 : 700 }];
}
export const PERSON_TOP = 40;

const dataUri = (image: PortadaImage) => `data:${image.type};base64,${base64(image.bytes)}`;

// ¿Es un PNG con transparencia (persona ya recortada)?
export function hasAlpha(bytes: Uint8Array) {
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (!isPng) return false;
  if (bytes[25] === 6 || bytes[25] === 4) return true;
  // PNG con paleta (o RGB): es transparente si trae el bloque tRNS antes de los datos.
  for (let index = 8; index + 8 <= bytes.length; ) {
    const length = ((bytes[index] << 24) | (bytes[index + 1] << 16) | (bytes[index + 2] << 8) | bytes[index + 3]) >>> 0;
    const name = String.fromCharCode(bytes[index + 4], bytes[index + 5], bytes[index + 6], bytes[index + 7]);
    if (name === "tRNS") return true;
    if (name === "IDAT" || name === "IEND") return false;
    index += 12 + length;
  }
  return false;
}

// El dibujo está en portada-svg.ts (lo comparte el editor de portadas).
export function buildPortadaSvg(input: PortadaInput) {
  const layer = (image: PortadaImage): SvgLayer => ({ ...image, href: dataUri(image) });
  return buildLayersSvg({ people: input.people.slice(0, 2).map(layer), scene: input.circle ? layer(input.circle) : null, credit: input.credit, framed: input.framed });
}

// ---------- dibujar ----------

export type SvgRenderer = (svg: string, font: Uint8Array) => Promise<Uint8Array>;

let wasmReady: Promise<any> | null = null;

// Renderizador para Cloudflare Workers.
export const renderWithResvg: SvgRenderer = async (svg, font) => {
  wasmReady ??= (async () => {
    const resvg = await import("@resvg/resvg-wasm");
    // @ts-expect-error: módulo WebAssembly que empaqueta Cloudflare.
    const wasm = await import("@resvg/resvg-wasm/index_bg.wasm");
    await resvg.initWasm(wasm.default ?? wasm);
    return resvg;
  })();
  const { Resvg } = await wasmReady;
  const renderer = new Resvg(svg, { font: { fontBuffers: [font], loadSystemFonts: false, defaultFontFamily: "DejaVu Sans" }, fitTo: { mode: "width", value: PORTADA_WIDTH } });
  return renderer.render().asPng() as Uint8Array;
};

const fontBytes = () => Uint8Array.from(atob(CREDIT_FONT_BASE64), (char) => char.charCodeAt(0));
const stream = (bytes: Uint8Array) => new Response(bytes as unknown as BodyInit).body as ReadableStream;

async function viaImages(images: any, image: PortadaImage, transform: Record<string, unknown>, format: "image/jpeg" | "image/png") {
  const result = await images.input(stream(image.bytes)).transform(transform).output({ format, quality: 85 });
  return new Uint8Array(await result.response().arrayBuffer());
}

// Zona de la foto recortada donde está la persona (píxeles no transparentes),
// para poder agrandarla en la portada. Lee el PNG directamente.
async function alphaBox(bytes: Uint8Array): Promise<{ x: number; y: number; w: number; h: number; parts: number } | null> {
  if (!(bytes[0] === 0x89 && bytes[1] === 0x50)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16), height = view.getUint32(20);
  const depth = bytes[24], type = bytes[25], interlace = bytes[28];
  if (depth !== 8 || interlace !== 0 || ![3, 4, 6].includes(type)) return null;
  const chunks: Uint8Array[] = [];
  let trns: Uint8Array | null = null;
  for (let index = 8; index + 8 <= bytes.length; ) {
    const length = view.getUint32(index);
    const name = String.fromCharCode(bytes[index + 4], bytes[index + 5], bytes[index + 6], bytes[index + 7]);
    if (name === "IDAT") chunks.push(bytes.subarray(index + 8, index + 8 + length));
    if (name === "tRNS") trns = bytes.subarray(index + 8, index + 8 + length);
    if (name === "IEND") break;
    index += 12 + length;
  }
  const inflated = new Response(new Blob(chunks as unknown as BlobPart[]).stream().pipeThrough(new DecompressionStream("deflate")));
  const raw = new Uint8Array(await inflated.arrayBuffer());
  const bpp = type === 6 ? 4 : type === 4 ? 2 : 1;
  const stride = width * bpp;
  const previous = new Uint8Array(stride);
  const line = new Uint8Array(stride);
  let minX = width, minY = height, maxX = -1, maxY = -1;
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    for (let x = 0; x < stride; x++) {
      const value = raw[start + 1 + x];
      const left = x >= bpp ? line[x - bpp] : 0;
      const up = previous[x];
      const corner = x >= bpp ? previous[x - bpp] : 0;
      let out = value;
      if (filter === 1) out = value + left;
      else if (filter === 2) out = value + up;
      else if (filter === 3) out = value + ((left + up) >> 1);
      else if (filter === 4) {
        const guess = left + up - corner;
        const da = Math.abs(guess - left), db = Math.abs(guess - up), dc = Math.abs(guess - corner);
        out = value + (da <= db && da <= dc ? left : db <= dc ? up : corner);
      }
      line[x] = out & 255;
    }
    for (let x = 0; x < width; x++) {
      const alpha = type === 6 ? line[x * 4 + 3] : type === 4 ? line[x * 2 + 1] : (trns && line[x] < trns.length ? trns[line[x]] : 255);
      if (alpha > 40) {
        mask[y * width + x] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        maxY = y;
      }
    }
    previous.set(line);
  }
  if (maxX < 0) return null;
  const w = maxX - minX + 1, h = maxY - minY + 1;
  // Cuántas cabezas/siluetas hay arriba: bloques de columnas ocupadas en el
  // primer 30 % de la altura. Más de uno = foto con varias personas.
  const occupied = new Uint8Array(w);
  for (let y = minY; y < minY + h * 0.3; y++) for (let x = minX; x <= maxX; x++) if (mask[y * width + x]) occupied[x - minX] = 1;
  let parts = 0, run = 0, gap = 0;
  const minRun = w * 0.06, minGap = w * 0.03;
  for (let x = 0; x <= w; x++) {
    if (x < w && occupied[x]) { if (gap >= minGap || run === 0) { if (run >= minRun) parts++; run = 0; } run++; gap = 0; }
    else gap++;
  }
  if (run >= minRun) parts++;
  return { x: minX, y: minY, w, h, parts: Math.max(parts, 1) };
}

// Medidas de la persona recortada (tamaño del PNG y zona ocupada).
async function withBox(person: PortadaImage): Promise<PortadaImage> {
  if (!(person.bytes[0] === 0x89 && person.bytes[1] === 0x50)) return person;
  const view = new DataView(person.bytes.buffer, person.bytes.byteOffset, person.bytes.byteLength);
  const box = await alphaBox(person.bytes).catch(() => null);
  return { ...person, width: view.getUint32(16), height: view.getUint32(20), box: box ?? undefined };
}

// Quita el fondo de la foto de una persona. Devuelve la imagen recortada o el motivo.
export async function cutoutPerson(images: any, person: PortadaImage): Promise<{ image: PortadaImage | null; error?: string }> {
  if (!images) return { image: null, error: "sin servicio de imágenes" };
  try {
    const cut = await viaImages(images, person, { height: 900, fit: "scale-down", segment: "foreground" }, "image/png");
    if (hasAlpha(cut)) {
      // Una sola persona: si el recorte trae a varias (agentes, público), se descarta.
      const box = await alphaBox(cut).catch(() => null);
      if (box && box.parts > 1) return { image: null, error: `la foto trae ${box.parts} personas` };
      // Calidad y encuadre para la portada (la persona sale grande, de pecho para arriba):
      // - más ancha que alta = foto muy de cerca (solo la cara) o de lado;
      // - persona de pocos píxeles = se vería borrosa al agrandarla.
      if (box && box.w > box.h * 1.15) return { image: null, error: "foto muy de cerca (solo la cara)" };
      const size = box ? Math.round(Math.min(box.h, box.w * 1.35)) : 0;
      if (box && size < 420) return { image: null, error: `foto de poca calidad (la persona mide ${size} px)` };
      return { image: { bytes: cut, type: "image/png", cutout: true } };
    }
    const kind = cut[0] === 0x89 && cut[1] === 0x50 ? `PNG tipo ${cut[25]}` : `formato ${Array.from(cut.slice(0, 4)).join(",")}`;
    return { image: null, error: `el recorte no trajo transparencia (${kind}, ${cut.length} bytes)` };
  } catch (error) {
    return { image: null, error: String(error instanceof Error ? error.message : error).slice(0, 120) };
  }
}

// Prepara una persona: recorte (quita el fondo) y medidas. Si no se puede
// recortar, la foto se corta a la proporción de su espacio, centrada en la cara.
async function preparePerson(images: any, person: PortadaImage, slot: { x: number; w: number }): Promise<PortadaImage> {
  // Capa guardada de una portada anterior (editor): ya está lista.
  if (person.prepared) return person;
  // Ya viene recortada (news-images.ts prueba varias fotos hasta lograrlo).
  if (person.cutout) return { ...(await withBox(person)), prepared: true };
  if (!images) {
    const cutout = hasAlpha(person.bytes);
    return cutout ? { ...(await withBox({ ...person, cutout })), prepared: true } : { ...person, cutout: false, prepared: true };
  }
  try {
    const cut = await viaImages(images, person, { height: 900, fit: "scale-down", segment: "foreground" }, "image/png");
    if (hasAlpha(cut)) return { ...(await withBox({ bytes: cut, type: "image/png", cutout: true })), prepared: true };
  } catch { /* sigue sin recorte */ }
  const size = { width: slot.w, height: PORTADA_HEIGHT - PERSON_TOP, fit: "cover" };
  const framed = await viaImages(images, person, { ...size, gravity: "face" }, "image/jpeg")
    .catch(() => viaImages(images, person, { ...size, gravity: "auto" }, "image/jpeg"))
    .catch(() => viaImages(images, person, { width: 900, fit: "scale-down" }, "image/jpeg"))
    .catch(() => null);
  return framed ? { bytes: framed, type: "image/jpeg", cutout: false, prepared: true } : { ...person, cutout: false, prepared: true };
}

// Lo que se usó para dibujar la portada (se guarda como receta para editarla).
export type PreparedPortada = { people: PortadaImage[]; circle: PortadaImage | null; credit: string; framed?: boolean };

// Prepara las fotos (tamaño, formato y recorte de personas) y dibuja la portada.
export async function renderPortada(images: any, input: PortadaInput, render: SvgRenderer = renderWithResvg): Promise<{ bytes: Uint8Array; type: string; prepared: PreparedPortada }> {
  const people: PortadaImage[] = [];
  const sources = input.people.slice(0, 2);
  const slots = personSlots(sources.length, Boolean(input.circle));
  for (const [index, person] of sources.entries()) {
    const adjust = { zoom: person.zoom, dx: person.dx, dy: person.dy, gray: person.gray };
    people.push({ ...(await preparePerson(images, person, slots[index])), ...adjust });
  }
  let circle = input.circle ?? null;
  if (circle && images && !circle.prepared) {
    const source = circle;
    circle = await viaImages(images, source, { width: 1280, fit: "scale-down" }, "image/jpeg")
      .then((bytes) => ({ bytes, type: "image/jpeg", prepared: true }))
      .catch(() => source);
  }
  const prepared: PreparedPortada = { people, circle, credit: input.credit, framed: input.framed };

  const png = await render(buildPortadaSvg(prepared), fontBytes());
  if (!images) return { bytes: png, type: "image/png", prepared };
  try {
    return { bytes: await viaImages(images, { bytes: png, type: "image/png" }, {}, "image/jpeg"), type: "image/jpeg", prepared };
  } catch {
    return { bytes: png, type: "image/png", prepared };
  }
}
