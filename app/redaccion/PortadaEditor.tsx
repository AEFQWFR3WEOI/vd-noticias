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
const box: React.CSSProperties = { border: "1px solid #ddd", borderRadius: 8, padding: 10, display: "grid", gap: 6, minWidth: 220, flex: "1 1 220px" };
const row: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" };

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
      }).replace('width="1280" height="720"', 'width="100%" style="display:block;border-radius:6px"')
    : "";

  return (
    <div className="portada-maker">
      <div style={{ ...row, justifyContent: "space-between" }}>
        <b>Editar portada</b>
        <button type="button" className="rd-btn rd-btn--small" onClick={() => { setOpen(false); setRecipe(null); setStatus(""); }}>Cerrar</button>
      </div>
      {status && <small role="status">{status}</small>}
      {recipe && (
        <>
          <div dangerouslySetInnerHTML={{ __html: svg }} />
          <div style={{ ...row, alignItems: "stretch" }}>
            {recipe.people.map((person, index) => (
              <div key={index} style={box}>
                <b>{index === 0 ? "Persona principal" : "Segunda persona"}</b>
                <label>Tamaño<input type="range" min={0.5} max={2} step={0.05} value={person.zoom ?? 1} onChange={(event) => update(index, { zoom: Number(event.target.value) })} /></label>
                <label>Izquierda ↔ derecha<input type="range" min={-600} max={600} step={5} value={person.dx ?? 0} onChange={(event) => update(index, { dx: Number(event.target.value) })} /></label>
                <label>Arriba ↕ abajo<input type="range" min={-300} max={500} step={5} value={person.dy ?? 0} onChange={(event) => update(index, { dy: Number(event.target.value) })} /></label>
                <label className="checkbox-label"><input type="checkbox" checked={person.gray ?? (recipe.people.length === 2 && index === 1)} onChange={(event) => update(index, { gray: event.target.checked })} /> Blanco y negro</label>
                <label>Cambiar foto<input type="file" accept="image/*" disabled={busy} onChange={(event) => void replace(index, event.target.files?.[0])} /></label>
                <div style={row}>
                  <button type="button" className="rd-btn rd-btn--small" onClick={() => update(index, { zoom: 1, dx: 0, dy: 0 })}>Volver a como estaba</button>
                  <button type="button" className="rd-btn rd-btn--small" onClick={() => setRecipe({ ...recipe, people: recipe.people.filter((_, at) => at !== index) })}>Quitar</button>
                </div>
              </div>
            ))}
            {recipe.people.length < 2 && (
              <div style={box}>
                <b>Agregar persona</b>
                <small>Sube su foto; se recorta sola.</small>
                <input type="file" accept="image/*" disabled={busy} onChange={(event) => void replace(recipe.people.length, event.target.files?.[0])} />
              </div>
            )}
            <div style={box}>
              <b>Fondo (foto del hecho)</b>
              <label>Cambiar fondo<input type="file" accept="image/*" disabled={busy} onChange={(event) => void replace("scene", event.target.files?.[0])} /></label>
              {recipe.scene && <button type="button" className="rd-btn rd-btn--small" onClick={() => setRecipe({ ...recipe, scene: null })}>Quitar fondo</button>}
              <label>Crédito de las fotos<input value={recipe.credit} onChange={(event) => setRecipe({ ...recipe, credit: event.target.value })} /></label>
            </div>
          </div>
          <div style={row}>
            {recipe.people.length === 2 && <button type="button" className="rd-btn rd-btn--small" onClick={() => setRecipe({ ...recipe, people: [recipe.people[1], recipe.people[0]] })}>Intercambiar personas</button>}
            <button type="button" className="rd-btn" disabled={busy} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar portada"}</button>
          </div>
        </>
      )}
    </div>
  );
}
