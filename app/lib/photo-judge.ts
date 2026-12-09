// «Ojo de diseñador»: antes de escoger la foto de una persona para la portada,
// la IA mira las miniaturas de Google (todas juntas, en una sola consulta barata)
// y dice cuáles sirven como retrato y en qué orden. Solo juzga la composición
// (una persona, encuadre, nitidez, nada tapándola); quién es lo dice el título.

export type JudgePhoto = { url: string; thumb?: string; title?: string };

const JUDGE_TOOL = {
  name: "fotos_que_sirven",
  description: "Devuelve los números de las fotos que sirven, de la mejor a la peor.",
  input_schema: {
    type: "object",
    properties: { fotos: { type: "array", items: { type: "integer" }, description: "Números de las fotos que sirven, de mejor a peor. Vacío si ninguna sirve." } },
    required: ["fotos"],
  },
};

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

async function thumbnail(url?: string) {
  if (!url || !/^https:\/\//.test(url)) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 500 || bytes.length > 400000) return null;
    return { type, data: toBase64(bytes) };
  } catch {
    return null;
  }
}

// Devuelve los índices (de photos) que sirven, de mejor a peor; [] si ninguna
// sirve; null si no se pudo consultar (entonces se usa el orden de Google).
export async function rankPortraits(apiKey: string, model: string, personName: string, photos: JudgePhoto[]): Promise<number[] | null> {
  const thumbs = await Promise.all(photos.map((photo) => thumbnail(photo.thumb)));
  const content: unknown[] = [];
  thumbs.forEach((thumb, index) => {
    if (!thumb) return;
    content.push({ type: "text", text: `Foto ${index}: ${(photos[index].title ?? "").slice(0, 120)}` });
    content.push({ type: "image", source: { type: "base64", media_type: thumb.type, data: thumb.data } });
  });
  if (!content.length) return null;
  content.push({
    type: "text",
    text: [
      `Son fotos de Google sobre «${personName}» para la portada de un periódico. En la portada la persona se recorta (se le quita el fondo) y se pone grande, de pecho para arriba, como en las portadas profesionales de noticias.`,
      "Escoge SOLO las fotos que sirven para eso:",
      "- una sola persona clara; sin otras personas pegadas, detrás muy cerca ni delante;",
      "- de la cintura o el pecho para arriba (o de cuerpo entero si se ve grande y nítida);",
      "- de frente o de tres cuartos, con la cara bien visible;",
      "- nítida y bien iluminada (no borrosa, no oscura, no pixelada);",
      "- nada tapándola: micrófonos, banderas, carteles, brazos de otros, rejas;",
      "- sin textos, logos ni marcos encima; que no sea un montaje, una portada de otro medio ni una captura de video.",
      "Ordénalas de la mejor a la peor. Si ninguna sirve, devuelve la lista vacía.",
    ].join("\n"),
  });
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model,
        max_tokens: 300,
        tools: [JUDGE_TOOL],
        tool_choice: { type: "tool", name: JUDGE_TOOL.name },
        messages: [{ role: "user", content }],
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { content?: { type: string; input?: { fotos?: unknown } }[] };
    const picked = data.content?.find((block) => block.type === "tool_use")?.input?.fotos;
    if (!Array.isArray(picked)) return null;
    const valid = picked.map(Number).filter((index) => Number.isInteger(index) && index >= 0 && index < photos.length && thumbs[index]);
    return [...new Set(valid)];
  } catch {
    return null;
  }
}
