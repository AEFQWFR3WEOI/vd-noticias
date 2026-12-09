// Dibujo de la portada VD (SVG). No depende de nada más: lo usan el servidor
// (para hacer la imagen final) y el editor de portadas en el navegador (vista
// previa en vivo), así las dos se ven igual.

export const PORTADA_WIDTH = 1280;
export const PORTADA_HEIGHT = 720;

export type LayerBox = { x: number; y: number; w: number; h: number };
// Ajustes que el editor puede cambiar a mano en cada persona.
export type LayerAdjust = { zoom?: number; dx?: number; dy?: number; gray?: boolean };
export type SvgLayer = LayerAdjust & { href: string; width?: number; height?: number; cutout?: boolean; box?: LayerBox };
export type SvgPortada = { people: SvgLayer[]; scene: SvgLayer | null; credit: string; framed?: boolean };

const escapeXml = (value: string) => value.replace(/[<>&"']/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[char]!);

export function buildLayersSvg(input: SvgPortada) {
  const W = PORTADA_WIDTH;
  const H = PORTADA_HEIGHT;
  const people = input.people.slice(0, 2);
  const scene = input.scene;
  const parts: string[] = [];

  parts.push(`<defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="80%"><stop offset="0" stop-color="#6e0f16"/><stop offset=".65" stop-color="#3a070c"/><stop offset="1" stop-color="#140204"/></radialGradient>
    <linearGradient id="redfloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a000a" stop-opacity="0"/><stop offset=".45" stop-color="#8a000a" stop-opacity=".22"/><stop offset="1" stop-color="#7a0008" stop-opacity=".95"/></linearGradient>
    <linearGradient id="redside" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5a0008" stop-opacity=".7"/><stop offset=".3" stop-color="#5a0008" stop-opacity="0"/><stop offset=".7" stop-color="#5a0008" stop-opacity="0"/><stop offset="1" stop-color="#5a0008" stop-opacity=".55"/></linearGradient>
    <linearGradient id="front" x1="0" y1="0" x2="0" y2="1"><stop offset=".78" stop-color="#5a0008" stop-opacity="0"/><stop offset="1" stop-color="#5a0008" stop-opacity=".6"/></linearGradient>
    <pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.4" fill="#000"/></pattern>
    <filter id="scene"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope=".85"/><feFuncG type="linear" slope=".85"/><feFuncB type="linear" slope=".85"/></feComponentTransfer></filter>
    <filter id="gray"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="1.08"/><feFuncG type="linear" slope="1.08"/><feFuncB type="linear" slope="1.08"/></feComponentTransfer></filter>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="8" stdDeviation="16" flood-color="#000" flood-opacity=".6"/></filter>
    <filter id="grayshadow" x="-20%" y="-20%" width="140%" height="140%"><feColorMatrix type="saturate" values="0"/><feDropShadow dx="0" dy="8" stdDeviation="16" flood-color="#000" flood-opacity=".55"/></filter>
  </defs>`);

  // Foto oficial sin personas: va directa, a pantalla completa y en color.
  if (!people.length && scene && !input.framed) {
    parts.push(`<image href="${escapeXml(scene.href)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>`);
  } else {
    // Fondo: la foto del hecho en gris, con degradado rojo y textura de puntos.
    parts.push(`<rect width="${W}" height="${H}" fill="url(#bg)"/>`);
    if (scene) parts.push(`<image href="${escapeXml(scene.href)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" filter="url(#scene)"/>`);
    parts.push(`<rect width="${W}" height="${H}" fill="url(#redside)"/>`);
    parts.push(`<rect width="${W}" height="${H}" fill="url(#redfloor)"/>`);
    parts.push(`<rect width="${W}" height="${H}" fill="url(#dots)" opacity=".16"/>`);

    // Foto de Google/Instagram sin personas: recuadro con borde blanco.
    if (!people.length && scene) {
      const fw = 1000, fh = 562, fx = (W - fw) / 2, fy = (H - fh) / 2 - 12;
      parts.push(`<rect x="${fx - 10}" y="${fy - 10}" width="${fw + 20}" height="${fh + 20}" fill="#fff" filter="url(#shadow)"/>`);
      parts.push(`<image href="${escapeXml(scene.href)}" x="${fx}" y="${fy}" width="${fw}" height="${fh}" preserveAspectRatio="xMidYMid slice"/>`);
    }

    // Personas recortadas y grandes, de pecho para arriba, saliendo por abajo.
    // La principal (en color) delante; la segunda a la derecha en blanco y negro.
    // zoom/dx/dy/gray: ajustes hechos a mano en el editor de portadas.
    const centers = people.length >= 2 ? [W * 0.33, W * 0.77] : [W * 0.5];
    for (let index = people.length - 1; index >= 0; index--) {
      const person = people[index];
      const second = people.length === 2 && index === 1;
      const gray = person.gray ?? second;
      const zoom = person.zoom ?? 1;
      const dx = person.dx ?? 0;
      const dy = person.dy ?? 0;
      const shadow = gray ? "grayshadow" : "shadow";
      const cx = centers[index];
      const href = escapeXml(person.href);
      if (person.cutout && person.width && person.height) {
        const box = person.box ?? { x: 0, y: 0, w: person.width, h: person.height };
        const visible = Math.min(box.h, box.w * 1.35);
        const scale = ((second ? H * 0.84 : H * 0.98) / visible) * zoom;
        const x = cx - (box.x + box.w / 2) * scale + dx;
        const y = (second ? H * 0.17 : H * 0.03) - box.y * scale + dy;
        parts.push(`<image href="${href}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(person.width * scale).toFixed(1)}" height="${(person.height * scale).toFixed(1)}" preserveAspectRatio="none" filter="url(#${shadow})"/>`);
      } else if (person.cutout) {
        const w = 720 * zoom, h = H * zoom;
        parts.push(`<image href="${href}" x="${cx - w / 2 + dx}" y="${H * 0.04 + dy}" width="${w}" height="${h}" preserveAspectRatio="xMidYMin meet" filter="url(#${shadow})"/>`);
      } else {
        // Sin recorte: recuadro con borde blanco (nunca bordes difuminados).
        const fw = (people.length >= 2 ? 500 : 620) * zoom, fh = (H - 110) * zoom, fx = cx - fw / 2 + dx, fy = 40 + dy;
        parts.push(`<clipPath id="p${index}c"><rect x="${fx}" y="${fy}" width="${fw}" height="${fh}"/></clipPath>`);
        parts.push(`<rect x="${fx - 8}" y="${fy - 8}" width="${fw + 16}" height="${fh + 16}" fill="#fff" filter="url(#shadow)"/>`);
        parts.push(`<image href="${href}" x="${fx}" y="${fy}" width="${fw}" height="${fh}" preserveAspectRatio="xMidYMin slice" clip-path="url(#p${index}c)"${gray ? ` filter="url(#gray)"` : ""}/>`);
      }
    }
    if (people.length) parts.push(`<rect width="${W}" height="${H}" fill="url(#front)"/>`);
  }

  // Crédito de las fotos.
  if (input.credit) {
    parts.push(`<text x="24" y="${H - 22}" font-family="DejaVu Sans" font-weight="bold" font-size="15" fill="#fff" fill-opacity=".9" stroke="#000" stroke-opacity=".4" stroke-width="2" paint-order="stroke">${escapeXml(input.credit.slice(0, 150))}</text>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join("")}</svg>`;
}
