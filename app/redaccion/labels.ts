export const STATUS_LABEL: Record<string, string> = {
  published: "Publicada",
  draft: "Borrador",
  review: "En revisión",
  scheduled: "Programada",
  archived: "Retirada",
};

export const SECTION_LABEL: Record<string, string> = {
  nacionales: "Nacionales", politica: "Política", economia: "Economía", mundo: "Mundo", deportes: "Deportes",
  revista: "Revista", entretenimiento: "Entretenimiento", tecnologia: "Tecnología", salud: "Salud", educacion: "Educación",
  turismo: "Turismo", cultura: "Cultura", opinion: "Opinión", planeta: "Planeta", videos: "Videos",
};

export function sectionLabel(slug: string) { return SECTION_LABEL[slug] ?? slug; }

