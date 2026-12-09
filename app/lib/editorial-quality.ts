export type EditorialDraft = {
  title?: string | null;
  summary?: string | null;
  body?: string | null;
  categorySlug?: string | null;
  heroImageUrl?: string | null;
};

export type QualityFinding = {
  code: string;
  label: string;
  level: "error" | "warning";
};

export function wordCount(value = "") {
  return value.trim() ? value.trim().split(/\s+/).length : 0;
}

export function evaluateEditorialQuality(draft: EditorialDraft): QualityFinding[] {
  const title = draft.title?.trim() ?? "";
  const summary = draft.summary?.trim() ?? "";
  const body = draft.body?.trim() ?? "";
  const isOpinion = draft.categorySlug === "opinion";
  const findings: QualityFinding[] = [];

  if (title.length < 25) findings.push({ code: "short-title", label: "El titular necesita más contexto.", level: "error" });
  if (title.length > 120) findings.push({ code: "long-title", label: "El titular supera 120 caracteres; conviene hacerlo más directo.", level: "warning" });
  if (summary.length < 80) findings.push({ code: "short-summary", label: "La descripción debe explicar el hecho en al menos 80 caracteres.", level: "error" });
  if (wordCount(body) < 150) findings.push({ code: "thin-body", label: "El artículo necesita al menos 150 palabras verificadas.", level: "error" });
  if (!draft.heroImageUrl) findings.push({ code: "missing-media", label: "Falta la multimedia principal.", level: "warning" });
  return findings;
}

// Texto para buscadores: el resumen puede ser largo; aquí se corta a 170
// caracteres sin partir palabras.
export function seoText(value: string, max = 170) {
  const text = value.trim().replace(/\s+/g, " ");
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.\-–—]+$/, "")}…`;
}

export function isIndexableArticle(draft: EditorialDraft) {
  return !evaluateEditorialQuality(draft).some((finding) => finding.level === "error");
}

