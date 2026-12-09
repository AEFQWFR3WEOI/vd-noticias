"use client";
import { useState } from "react";
import { buildLayersSvg, type LayerBox } from "../lib/portada-svg";
import { uploadMediaFile } from "./media-upload";

// «Editar portada»: abre la portada que ya tiene la noticia (la del agente o una
// hecha con «Hacer portada») y deja mover, agrandar o cambiar cada foto.
// La vista previa se dibuja aquí mismo, igual que la imagen final.

type Layer = { key?: string; url?: string; type?: string; width?: number; height?: number; box?: LayerBox; cutout?: boolean; zoom?: number; dx?: number; dy?: number; gray?: boolean };
type Recipe = { people: Layer[]; scene: Layer | null; credit: string; framed?: boolean };

const href = (layer: Layer) => (layer.key ? `/api/portada?capa=${encodeURIComponent(layer.key)}` : layer.url ?? "");
// Estilos propios del editor (con prefijo pe-) para que no los cambien los del formulario.
const STYLES = `
.pe{gap:14px}
.pe-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.pe-head b{font-size:15px}
.pe-status{font-size:13px;color:#4c5664}
.pe-preview{border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.pe-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
.pe-card{border:1px solid #e1e5eb;border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:12px;background:#fafbfc;min-width:0}
.pe-card-title{font:700 13px system-ui,sans-serif;color:#1d2530;text-transform:uppercase;letter-spacing:.04em}
.pe .pe-field{display:flex;flex-direction:column;gap:6px;font:600 12px system-ui,sans-serif;color:#4c5664}
.pe .pe-field-top{display:flex;justify-content:space-between;align-items:center}
.pe .pe-field-top span{font-weight:500;color:#8a93a0;font-variant-numeric:tabular-nums}
.pe input.pe-range{width:100%;box-sizing:border-box;margin:0;padding:0;border:0;background:transparent;accent-color:#083d8c;height:18px;box-shadow:none}
.pe input.pe-text{width:100%;box-sizing:border-box;padding:8px 10px;font-size:13px;border:1px solid #cfd6df;border-radius:8px}
.pe .pe-check{display:flex;flex-direction:row;align-items:center;gap:8px;font:600 13px system-ui,sans-serif;color:#1d2530;cursor:pointer}
.pe .pe-check input{width:16px;height:16px;margin:0;padding:0;accent-color:#083d8c}
.pe .pe-file{display:none}
.pe .pe-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto}
.pe .pe-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:7px 12px;border-radius:8px;font:600 13px system-ui,sans-serif;border:1px solid #cfd6df;background:#fff;color:#1d2530;cursor:pointer;white-space:nowrap;flex:0 0 auto}
.pe .pe-btn:hover{background:#f1f4f9}
.pe .pe-btn:disabled{opacity:.5;cursor:wait}
.pe .pe-btn--danger{color:#c8102e;border-color:#f2c6cd}
.pe .pe-btn--danger:hover{background:#fdecef}
.pe .pe-btn--primary{background:#083d8c;border-color:#083d8c;color:#fff;padding:10px 20px;font-size:14px}
.pe .pe-btn--primary:hover{filter:brightness(1.1);background:#083d8c}
.pe .pe-btn--block{width:100%}
.pe-foot{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;border-top:1px solid #e1e5eb;padding-top:12px}
.pe-hint{font-size:12px;color:#8a93a0}
`;

export default function PortadaEditor({ onReady }: { onReady: (url: string) => void }) {
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const currentUrl = () => (document.querySelector('input[name="mediaUrl"]') as HTMLInputElement | null)?.value ?? "";
  const title = () => (document.querySelector('input[name="title"]') as HTMLInputElement | null)?.value ?? "Portada";

  async function load(url = currentUrl()) {
    setOpen(true);
    if (!/\/api\/media\/\d+/.test(url)) { setRecipe(null); setStatus("Esta noticia no tiene portada todavía. Hazla con «Hacer portada»."); return; }
    setStatus("Abriendo la portada…");
    const response = await fetch(`/api/portada?media=${encodeURIComponent(url)}`);
    const result = (await response.json().catch(() => ({}))) as { recipe?: Recipe; error?: string };
    if (!response.ok || !result.recipe) { setRecipe(null); setStatus(result.error ?? "Esta portada no se puede editar."); return; }
    setRecipe(result.recipe);
    setStatus("");
  }

  async function save(next: Recipe | null = recipe) {
    if (!next) return;
    setBusy(true);
    setStatus("Guardando la portada…");
    try {
      const response = await fetch("/api/portada", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ recipe: next, title: title() }) });
      const result = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? "No se pudo guardar la portada");
      onReady(result.url);
      await load(result.url);
      setStatus("Portada guardada. Ya quedó puesta como foto principal; guarda la noticia.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo guardar la portada");
    }
    setBusy(false);
  }

  // Foto nueva (persona o fondo): se sube, el sistema la recorta y redibuja.
  async function replace(slot: number | "scene", file?: File) {
    if (!file || !recipe) return;
    setBusy(true);
    try {
      const { url } = await uploadMediaFile(file, "Foto para portada", undefined, setStatus);
      const layer: Layer = { url };
      const people = [...recipe.people];
      if (slot !== "scene") { if (slot >= people.length) people.push(layer); else people[slot] = layer; }
      setBusy(false);
      await save(slot === "scene" ? { ...recipe, scene: layer } : { ...recipe, people });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo subir la foto");
      setBusy(false);
    }
  }

  const update = (index: number, patch: Partial<Layer>) => setRecipe((current) => current && { ...current, people: current.people.map((person, at) => (at === index ? { ...person, ...patch } : person)) });

  if (!open) {
    return (
      <div className="portada-maker">
        <b>Editar portada</b>
        <small>Cambia la portada que ya tiene la noticia: mueve o agranda a las personas, cambia fotos o el fondo.</small>
        <button type="button" className="rd-btn rd-btn--small" onClick={() => void load()}>Editar portada</button>
      </div>
    );
  }

  const svg = recipe
    ? buildLayersSvg({
        people: recipe.people.map((person) => ({ ...person, href: href(person) })),
        scene: recipe.scene ? { ...recipe.scene, href: href(recipe.scene) } : null,
        credit: recipe.credit,
        framed: recipe.framed,
      }).replace('width="1280" height="720"', 'width="100%" style="display:block"')
    : "";

  // Botón para subir una foto (el input de archivo queda oculto).
  const upload = (label: string, slot: number | "scene", extra = "") => (
    <label className={`pe-btn ${extra}`} aria-disabled={busy}>
      {label}
      <input className="pe-file" type="file" accept="image/*" disabled={busy} onChange={(event) => { void replace(slot, event.target.files?.[0]); event.target.value = ""; }} />
    </label>
  );
  const slider = (label: string, value: number, min: number, max: number, step: number, shown: string, onChange: (value: number) => void) => (
    <label className="pe-field">
      <span className="pe-field-top">{label}<span>{shown}</span></span>
      <input className="pe-range" type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );

  return (
    <div className="portada-maker pe">
      <style>{STYLES}</style>
      <div className="pe-head">
        <b>Editar portada</b>
        <button type="button" className="pe-btn" onClick={() => { setOpen(false); setRecipe(null); setStatus(""); }}>Cerrar</button>
      </div>
      {status && <div className="pe-status" role="status">{status}</div>}
      {recipe && (
        <>
          <div className="pe-preview" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="pe-grid">
            {recipe.people.map((person, index) => (
              <div key={index} className="pe-card">
                <div className="pe-card-title">{index === 0 ? "Persona principal" : "Segunda persona"}</div>
                {slider("Tamaño", person.zoom ?? 1, 0.5, 2, 0.05, `${Math.round((person.zoom ?? 1) * 100)} %`, (value) => update(index, { zoom: value }))}
                {slider("Posición horizontal", person.dx ?? 0, -600, 600, 5, `${person.dx ?? 0}`, (value) => update(index, { dx: value }))}
                {slider("Posición vertical", person.dy ?? 0, -300, 500, 5, `${person.dy ?? 0}`, (value) => update(index, { dy: value }))}
                <label className="pe-check"><input type="checkbox" checked={person.gray ?? (recipe.people.length === 2 && index === 1)} onChange={(event) => update(index, { gray: event.target.checked })} /> Blanco y negro</label>
                <div className="pe-actions">
                  {upload("Cambiar foto", index)}
                  <button type="button" className="pe-btn" onClick={() => update(index, { zoom: 1, dx: 0, dy: 0 })}>Restablecer</button>
                  <button type="button" className="pe-btn pe-btn--danger" onClick={() => setRecipe({ ...recipe, people: recipe.people.filter((_, at) => at !== index) })}>Quitar</button>
                </div>
              </div>
            ))}
            {recipe.people.length < 2 && (
              <div className="pe-card">
                <div className="pe-card-title">Agregar persona</div>
                <div className="pe-hint">Sube su foto; se recorta sola.</div>
                <div className="pe-actions">{upload("Subir foto", recipe.people.length)}</div>
              </div>
            )}
            <div className="pe-card">
              <div className="pe-card-title">Fondo y crédito</div>
              <div className="pe-hint">{recipe.scene ? "Foto del hecho detrás de las personas." : "Sin foto de fondo."}</div>
              <div className="pe-actions" style={{ marginTop: 0 }}>
                {upload(recipe.scene ? "Cambiar fondo" : "Subir fondo", "scene")}
                {recipe.scene && <button type="button" className="pe-btn pe-btn--danger" onClick={() => setRecipe({ ...recipe, scene: null })}>Quitar fondo</button>}
              </div>
              <label className="pe-field">Crédito de las fotos<input className="pe-text" value={recipe.credit} onChange={(event) => setRecipe({ ...recipe, credit: event.target.value })} /></label>
            </div>
          </div>
          <div className="pe-foot">
            {recipe.people.length === 2 && <button type="button" className="pe-btn" onClick={() => setRecipe({ ...recipe, people: [recipe.people[1], recipe.people[0]] })}>⇄ Intercambiar personas</button>}
            <button type="button" className="pe-btn pe-btn--primary" disabled={busy} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar portada"}</button>
          </div>
        </>
      )}
    </div>
  );
}
