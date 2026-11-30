"use client";

import { FormEvent, useRef, useState } from "react";
import CoverMaker from "./CoverMaker";
import { evaluateEditorialQuality, wordCount } from "../lib/editorial-quality";
import { uploadMediaFile } from "./media-upload";
import { PROVINCES } from "../lib/provinces";

export type EditableArticle = {
  id: number;
  title: string;
  summary: string;
  body: string;
  categorySlug: string;
  heroImageUrl: string | null;
  province?: string | null;
  isBreaking: boolean;
  status: string;
};

type Props = { canPublish: boolean; article?: EditableArticle };

const categories = [
  ["nacionales", "Nacionales"], ["politica", "Política"], ["economia", "Economía"], ["mundo", "Mundo"],
  ["deportes", "Deportes"], ["revista", "Revista"], ["entretenimiento", "Entretenimiento"], ["tecnologia", "Tecnología"],
  ["salud", "Salud"], ["educacion", "Educación"], ["turismo", "Turismo"], ["cultura", "Cultura"],
  ["opinion", "Opinión"], ["planeta", "Planeta"], ["videos", "Videos"],
];

export default function ArticleEditor({ canPublish, article }: Props) {
  const initialBody = article?.body.split(/\n+/).filter((line) => !line.startsWith("Fuente consultada:")).join("\n\n") || "";
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [findings, setFindings] = useState(() => evaluateEditorialQuality(article || {}));
  const [words, setWords] = useState(wordCount(initialBody));
  const [coverOpen, setCoverOpen] = useState(false);
  const [coverUrl, setCoverUrl] = useState(article?.heroImageUrl || "");
  const [coverDefaults, setCoverDefaults] = useState({ title: "", section: "nacionales" });
  const formRef = useRef<HTMLFormElement>(null);

  function openCover() {
    const form = formRef.current;
    const values = form ? new FormData(form) : null;
    setCoverDefaults({ title: String(values?.get("title") || ""), section: String(values?.get("categorySlug") || "nacionales") });
    setCoverOpen(true);
  }

  function applyCover(url: string) {
    const form = formRef.current;
    const absolute = new URL(url, window.location.origin).toString();
    const input = form?.elements.namedItem("mediaUrl") as HTMLInputElement | null;
    if (input) input.value = absolute;
    setCoverUrl(absolute);
    setCoverOpen(false);
    if (form) inspect(form);
    setMessage("Portada lista. Ya está puesta como foto principal de la noticia.");
  }

  function inspect(form: HTMLFormElement) {
    const values = new FormData(form);
    const body = String(values.get("body") || "");
    const completeBody = body;
    setWords(wordCount(body));
    setFindings(evaluateEditorialQuality({
      title: String(values.get("title") || ""), summary: String(values.get("summary") || ""), body: completeBody,
      categorySlug: String(values.get("categorySlug") || ""),
      heroImageUrl: String(values.get("mediaUrl") || "") || ((values.get("hero") as File | null)?.size ? "upload-pending" : ""),
    }));
  }

  async function remove() {
    if (!article) return;
    if (!window.confirm(`¿Borrar definitivamente "${article.title}"? Esta acción no se puede deshacer.`)) return;
    setBusy(true);
    const response = await fetch(`/api/articles/${article.id}`, { method: "DELETE" });
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) { setMessage(result.error ?? "No se pudo borrar la noticia"); return; }
    window.location.href = "/redaccion";
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const status = (submitter?.value ?? "draft") as "draft" | "review" | "published";
    setBusy(true); setMessage("");
    const form = event.currentTarget;
    const values = new FormData(form);
    let heroImageUrl = String(values.get("mediaUrl") ?? "").trim();
    const file = values.get("hero") as File | null;
    if (file?.size) {
      try {
        const asset = await uploadMediaFile(file, String(values.get("imageAlt") ?? ""), (progress) => setMessage(`Subiendo multimedia… ${progress}%`));
        heroImageUrl = asset.url;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "No se pudo subir el archivo multimedia"); setBusy(false); return;
      }
    }
    const endpoint = article ? `/api/articles/${article.id}` : "/api/articles";
    const response = await fetch(endpoint, { method: article ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: values.get("title"), summary: values.get("summary"), body: values.get("body"), categorySlug: values.get("categorySlug"), heroImageUrl, province: values.get("province") || "", isBreaking: values.get("isBreaking") === "on", status }) });
    const result = await response.json() as { article?: { id: number }; error?: string };
    setMessage(response.ok ? `Noticia ${article ? "actualizada" : "guardada"} correctamente · #${result.article?.id}` : result.error ?? "No se pudo guardar");
    if (response.ok && !article) form.reset();
    setBusy(false);
  }

  return <form ref={formRef} className="editor-form" onSubmit={save} onInput={(event) => inspect(event.currentTarget)}>
    <div className="editor-top"><label>Titular<input name="title" required defaultValue={article?.title} placeholder="Escribe un titular claro y verificable" /></label><label>Sección<select name="categorySlug" defaultValue={article?.categorySlug || "nacionales"}>{categories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label>Provincia<select name="province" defaultValue={article?.province || ""}><option value="">Detectar automáticamente</option>{PROVINCES.map((province) => <option value={province.slug} key={province.slug}>{province.name}</option>)}</select></label></div>
    <label>Resumen (sale en la portada y en Google)<textarea name="summary" rows={2} maxLength={170} required defaultValue={article?.summary} placeholder="Resume qué pasó, dónde y por qué importa (80–170 caracteres)" /></label>
    <label>Texto de la noticia<textarea className="body-editor" name="body" rows={14} required defaultValue={initialBody} placeholder="Redacta el cuerpo completo de la noticia…" /><small>{words} palabras · mínimo 150</small></label>
    <div className="cover-cta">{coverUrl ? <img src={coverUrl} alt="" /> : <span className="cover-cta-empty">Sin portada</span>}<div><b>Portada de la noticia</b><small>Crea una portada con el estilo de VD: persona recortada, fotos en círculo, franja roja y logo.</small></div><button type="button" className="rd-btn" onClick={openCover}>{coverUrl ? "Crear otra portada" : "Crear portada"}</button></div>
    {coverOpen && <div className="cover-modal" role="dialog" aria-modal="true" aria-label="Creador de portadas"><div className="cover-modal-box"><header><h2>Creador de portadas</h2><button type="button" onClick={() => setCoverOpen(false)} aria-label="Cerrar">×</button></header><CoverMaker defaultHeadline={coverDefaults.title} defaultSection={coverDefaults.section} onDone={applyCover} onCancel={() => setCoverOpen(false)} /></div></div>}
    <div className="editor-media"><label>Foto o video principal<input type="file" name="hero" accept="image/*,video/*,audio/*" /><small>Desde tu computadora o celular · máximo 100 MB</small></label><label>¿Qué se ve en la foto?<input name="imageAlt" placeholder="Describe con precisión la imagen, el video o el audio" /></label><label className="media-url-field">O pega el enlace de una foto de «Fotos y videos»<input name="mediaUrl" type="url" onChange={(event) => setCoverUrl(event.target.value)} defaultValue={article?.heroImageUrl || ""} placeholder="Pega aquí el enlace que copiaste de Multimedia" /><small>Los videos publicados aparecen automáticamente en VD Play y enlazan al artículo.</small></label><label className="checkbox-label"><input type="checkbox" name="isBreaking" defaultChecked={article?.isBreaking} /> Marcar como última hora</label></div>
    <aside className={`quality-agent ${findings.some((finding) => finding.level === "error") ? "quality-agent--pending" : "quality-agent--ready"}`}><span>ANTES DE PUBLICAR</span><h3>{findings.length ? `${findings.length} cosas por completar` : "Todo listo para publicar"}</h3>{findings.length ? <ul>{findings.map((finding) => <li className={finding.level} key={finding.code}>{finding.label}</li>)}</ul> : <p>El sistema no detecta bloqueos técnicos. Un editor todavía debe verificar los hechos y aprobar la publicación.</p>}</aside>
    <div className="editor-actions">{article && canPublish && <button className="editor-delete" type="button" onClick={() => void remove()} disabled={busy}>Borrar noticia</button>}<button type="submit" value="draft" disabled={busy}>Guardar borrador</button><button type="submit" value="review" disabled={busy}>Enviar a revisión</button>{canPublish && <button className="publish" type="submit" value="published" disabled={busy}>{article?.status === "published" ? "Actualizar publicación" : "Publicar ahora"}</button>}</div>{message && <p className="editor-message">{message}</p>}
  </form>;
}
