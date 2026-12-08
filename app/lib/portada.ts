// Portadas de noticias con el estilo VD (sin logo):
//   - fondo rojo oscuro con la foto del hecho difuminada detrás;
//   - una o dos personas recortadas (la segunda en blanco y negro);
//   - la foto oficial del hecho en un círculo con borde blanco;
//   - el crédito de las fotos abajo a la izquierda.
// Se dibuja como SVG y se convierte a imagen con resvg (funciona dentro de
// Cloudflare Workers). El recorte de las personas lo hace el servicio de
// imágenes de Cloudflare; si no está disponible, la foto se funde con el fondo.

import { CREDIT_FONT_BASE64 } from "./fonts/credit-font";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type PortadaImage = { bytes: Uint8Array; type: string; width?: number; height?: number; cutout?: boolean };
// framed: la foto del hecho no es oficial (Google/Instagram). Sin personas, va en
// un recuadro sobre el fondo VD, nunca a pantalla completa.
export type PortadaInput = { people: PortadaImage[]; circle?: PortadaImage | null; credit: string; framed?: boolean };

export const PORTADA_WIDTH = 1280;
export const PORTADA_HEIGHT = 720;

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
const escapeXml = (value: string) => value.replace(/[<>&"']/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[char]!);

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

export function buildPortadaSvg(input: PortadaInput) {
  const W = PORTADA_WIDTH;
  const H = PORTADA_HEIGHT;
  const people = input.people.slice(0, 2);
  const circle = input.circle ?? null;
  const backdrop = circle ?? people[0];
  const parts: string[] = [];

  parts.push(`<defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#7d1219"/><stop offset=".6" stop-color="#4a0a0f"/><stop offset="1" stop-color="#1c0306"/></radialGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient>
    <linearGradient id="fadeX" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".16" stop-color="#fff"/><stop offset=".84" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="fadeY" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".12" stop-color="#fff"/></linearGradient>
    <filter id="blur" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="7"/><feColorMatrix type="saturate" values=".15"/></filter>
    <filter id="gray"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="1.08"/><feFuncG type="linear" slope="1.08"/><feFuncB type="linear" slope="1.08"/></feComponentTransfer></filter>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#000" flood-opacity=".55"/></filter>
    <filter id="grayshadow" x="-20%" y="-20%" width="140%" height="140%"><feColorMatrix type="saturate" values="0"/><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#000" flood-opacity=".55"/></filter>
    <clipPath id="circle"><circle cx="205" cy="215" r="160"/></clipPath>
  </defs>`);

  // Fondo: rojo oscuro con la foto del hecho difuminada.
  parts.push(`<rect width="${W}" height="${H}" fill="url(#bg)"/>`);
  if (backdrop) parts.push(`<image href="${dataUri(backdrop)}" x="-20" y="-20" width="${W + 40}" height="${H + 40}" preserveAspectRatio="xMidYMid slice" opacity=".22" filter="url(#blur)"/>`);
  parts.push(`<rect width="${W}" height="${H}" fill="#5a0a10" opacity=".35"/>`);

  // Personas.
  const slots = personSlots(people.length, Boolean(circle));
  people.forEach((person, index) => {
    const slot = slots[index];
    const top = PERSON_TOP;
    const height = H - top;
    const secondary = people.length === 2 && index === 1;
    if (person.cutout) {
      parts.push(`<image href="${dataUri(person)}" x="${slot.x}" y="${top}" width="${slot.w}" height="${height}" preserveAspectRatio="xMidYMax meet" filter="url(#${secondary ? "grayshadow" : "shadow"})"/>`);
    } else {
      // Sin recorte: la foto va en un recuadro con borde blanco y sombra
      // (nunca con bordes difuminados).
      const id = `p${index}`;
      const fx = slot.x + 24, fy = top + 24, fw = slot.w - 48, fh = height - 72;
      parts.push(`<clipPath id="${id}c"><rect x="${fx}" y="${fy}" width="${fw}" height="${fh}"/></clipPath>`);
      parts.push(`<rect x="${fx - 8}" y="${fy - 8}" width="${fw + 16}" height="${fh + 16}" fill="#fff" filter="url(#shadow)"/>`);
      parts.push(`<image href="${dataUri(person)}" x="${fx}" y="${fy}" width="${fw}" height="${fh}" preserveAspectRatio="xMidYMin slice" clip-path="url(#${id}c)"${secondary ? ` filter="url(#gray)"` : ""}/>`);
    }
  });

  // Sin personas: la foto del hecho ocupa toda la portada.
  if (!people.length && circle && input.framed) {
    // Foto de Google/Instagram sin personas: recuadro con borde blanco, sombra y
    // franja roja, sobre el fondo rojo VD con la misma foto difuminada.
    const fw = 1000, fh = 562, fx = (W - fw) / 2, fy = (H - fh) / 2 - 12;
    parts.push(`<rect x="${fx - 10}" y="${fy - 10}" width="${fw + 20}" height="${fh + 20}" fill="#fff" filter="url(#shadow)"/>`);
    parts.push(`<image href="${dataUri(circle)}" x="${fx}" y="${fy}" width="${fw}" height="${fh}" preserveAspectRatio="xMidYMid slice"/>`);
    parts.push(`<rect x="${fx - 10}" y="${fy + fh + 10}" width="260" height="12" fill="#d0121b"/>`);
  } else if (!people.length && circle) {
    parts.push(`<image href="${dataUri(circle)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>`);
    parts.push(`<rect width="${W}" height="${H}" fill="#3a060b" opacity=".18"/>`);
  }

  parts.push(`<rect width="${W}" height="${H}" fill="url(#floor)"/>`);

  // Foto del hecho en el círculo.
  if (people.length && circle) {
    parts.push(`<circle cx="205" cy="215" r="170" fill="#fff" filter="url(#shadow)"/>`);
    parts.push(`<image href="${dataUri(circle)}" x="45" y="55" width="320" height="320" preserveAspectRatio="xMidYMid slice" clip-path="url(#circle)"/>`);
  }

  // Crédito de las fotos.
  if (input.credit) {
    parts.push(`<text x="24" y="${H - 22}" font-family="DejaVu Sans" font-weight="bold" font-size="15" fill="#fff" fill-opacity=".88" stroke="#000" stroke-opacity=".35" stroke-width="2" paint-order="stroke">${escapeXml(input.credit.slice(0, 150))}</text>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join("")}</svg>`;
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

// Quita el fondo de la foto de una persona. Devuelve la imagen recortada o el motivo.
export async function cutoutPerson(images: any, person: PortadaImage): Promise<{ image: PortadaImage | null; error?: string }> {
  if (!images) return { image: null, error: "sin servicio de imágenes" };
  try {
    const cut = await viaImages(images, person, { height: 900, fit: "scale-down", segment: "foreground" }, "image/png");
    if (hasAlpha(cut)) return { image: { bytes: cut, type: "image/png", cutout: true } };
    const kind = cut[0] === 0x89 && cut[1] === 0x50 ? `PNG tipo ${cut[25]}` : `formato ${Array.from(cut.slice(0, 4)).join(",")}`;
    return { image: null, error: `el recorte no trajo transparencia (${kind}, ${cut.length} bytes)` };
  } catch (error) {
    return { image: null, error: String(error instanceof Error ? error.message : error).slice(0, 120) };
  }
}

// Prepara las fotos (tamaño, formato y recorte de personas) y dibuja la portada.
export async function renderPortada(images: any, input: PortadaInput, render: SvgRenderer = renderWithResvg): Promise<{ bytes: Uint8Array; type: string }> {
  const people: PortadaImage[] = [];
  const sources = input.people.slice(0, 2);
  const slots = personSlots(sources.length, Boolean(input.circle));
  for (const [index, person] of sources.entries()) {
    // Ya viene recortada (news-images.ts prueba varias fotos hasta lograrlo).
    if (person.cutout) { people.push(person); continue; }
    if (!images) { people.push({ ...person, cutout: hasAlpha(person.bytes) }); continue; }
    try {
      // Recorte de la persona (quita el fondo). Si el servicio no lo hace, se
      // devuelve la foto sin transparencia y se usa el estilo con bordes fundidos.
      const cut = await viaImages(images, person, { height: 900, fit: "scale-down", segment: "foreground" }, "image/png");
      if (hasAlpha(cut)) { people.push({ bytes: cut, type: "image/png", cutout: true }); continue; }
    } catch { /* sigue sin recorte */ }
    // Sin recorte: la foto (de Google puede venir en cualquier tamaño) se corta
    // a la proporción exacta de su espacio, centrada en la cara.
    const slot = slots[index];
    const size = { width: slot.w, height: PORTADA_HEIGHT - PERSON_TOP, fit: "cover" };
    const framed = await viaImages(images, person, { ...size, gravity: "face" }, "image/jpeg")
      .catch(() => viaImages(images, person, { ...size, gravity: "auto" }, "image/jpeg"))
      .catch(() => viaImages(images, person, { width: 900, fit: "scale-down" }, "image/jpeg"))
      .catch(() => null);
    people.push(framed ? { bytes: framed, type: "image/jpeg", cutout: false } : { ...person, cutout: false });
  }
  let circle = input.circle ?? null;
  if (circle && images) circle = { bytes: await viaImages(images, circle, { width: 900, fit: "scale-down" }, "image/jpeg").catch(() => circle!.bytes), type: "image/jpeg" };

  const png = await render(buildPortadaSvg({ people, circle, credit: input.credit, framed: input.framed }), fontBytes());
  if (!images) return { bytes: png, type: "image/png" };
  try {
    return { bytes: await viaImages(images, { bytes: png, type: "image/png" }, {}, "image/jpeg"), type: "image/jpeg" };
  } catch {
    return { bytes: png, type: "image/png" };
  }
}
