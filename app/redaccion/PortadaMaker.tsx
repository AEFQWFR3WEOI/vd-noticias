"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { uploadMediaFile } from "./media-upload";

// «Hacer portada»: el editor escoge 1-2 fotos de personas y, si quiere, la foto
// del hecho para el círculo. El sistema arma la portada con el diseño VD.
export default function PortadaMaker({ onReady }: { onReady: (url: string) => void }) {
  const [files, setFiles] = useState<{ p1?: File; p2?: File; circle?: File }>({});
  const [credit, setCredit] = useState("");
  const [status, setStatus] = useState("");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);

  async function make() {
    if (!files.p1 && !files.p2 && !files.circle) { setStatus("Escoge al menos una foto"); return; }
    setBusy(true);
    try {
      const upload = async (file?: File) => file ? (await uploadMediaFile(file, "Foto para portada", undefined, setStatus)).url : undefined;
      setStatus("Subiendo fotos…");
      const [p1, p2, circle] = [await upload(files.p1), await upload(files.p2), await upload(files.circle)];
      setStatus("Armando la portada…");
      const title = (document.querySelector('input[name="title"]') as HTMLInputElement | null)?.value ?? "";
      const response = await fetch("/api/portada", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ people: [p1, p2].filter(Boolean), circle, credit, title }) });
      const result = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? "No se pudo hacer la portada");
      setPreview(result.url);
      onReady(result.url);
      setStatus("Portada lista. Ya quedó puesta como foto principal; guarda la noticia.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo hacer la portada");
    }
    setBusy(false);
  }

  const pick = (key: "p1" | "p2" | "circle") => (event: React.ChangeEvent<HTMLInputElement>) => setFiles((current) => ({ ...current, [key]: event.target.files?.[0] }));
  return (
    <div className="portada-maker">
      <b>Hacer portada</b>
      <small>Persona a la izquierda, persona a la derecha (en blanco y negro) y la foto del hecho en el círculo. Sin logo.</small>
      <div className="portada-maker-inputs">
        <label>Persona 1<input type="file" accept="image/*" onChange={pick("p1")} /></label>
        <label>Persona 2 (opcional)<input type="file" accept="image/*" onChange={pick("p2")} /></label>
        <label>Foto del círculo (opcional)<input type="file" accept="image/*" onChange={pick("circle")} /></label>
        <label>Crédito de las fotos<input value={credit} onChange={(event) => setCredit(event.target.value)} placeholder="Fotos: Instagram @artista; Policía Nacional" /></label>
      </div>
      <button type="button" className="rd-btn rd-btn--small" disabled={busy} onClick={() => void make()}>{busy ? "Armando…" : "Hacer portada"}</button>
      {status && <small role="status">{status}</small>}
      {preview && <img src={preview} alt="Portada generada" />}
    </div>
  );
}
