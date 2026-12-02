"use client";
/* eslint-disable @next/next/no-img-element */
import { ChangeEvent, useState } from "react";
import { mediaLine } from "../lib/body-media";
import { uploadMediaFile } from "./media-upload";

type Asset = { id: number; filename: string; url: string; kind: string };

export default function InsertMedia({ onInsert }: { onInsert: (line: string) => void }) {
  const [open, setOpen] = useState(false);
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [chosen, setChosen] = useState<{ url: string; kind: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [credit, setCredit] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function show() {
    setOpen(true); setChosen(null); setCaption(""); setCredit(""); setStatus("");
    try {
      const response = await fetch("/api/media");
      const result = (await response.json()) as { assets?: Asset[] };
      setAssets((result.assets ?? []).filter((asset) => asset.kind === "image" || asset.kind === "video"));
    } catch { setAssets([]); }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) { setStatus("Solo fotos o videos."); return; }
    setBusy(true);
    try {
      const asset = await uploadMediaFile(file, caption || file.name, (percent) => setStatus(`Subiendo… ${percent}%`));
      setChosen({ url: asset.url, kind: file.type.startsWith("video/") ? "video" : "image" });
      setStatus("Archivo listo. Escribe la descripción y el crédito.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo subir el archivo");
    } finally { setBusy(false); }
  }

  function insert() {
    if (!chosen) return;
    const src = chosen.url.startsWith("/") ? chosen.url : new URL(chosen.url, window.location.origin).pathname + new URL(chosen.url, window.location.origin).search;
    onInsert(mediaLine({ src, caption, credit }));
    setOpen(false);
  }

  return (
    <>
      <button type="button" className="rd-btn rd-btn--ghost rd-btn--small insert-media-btn" onClick={() => void show()}>＋ Insertar foto o video en el texto</button>
      {open && (
        <div className="im-modal" role="dialog" aria-modal="true" aria-label="Insertar foto o video" onKeyDown={(event) => { if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") event.preventDefault(); }}>
          <div className="im-box">
            <header><h2>Insertar foto o video</h2><button type="button" onClick={() => setOpen(false)} aria-label="Cerrar">×</button></header>
            {!chosen ? (
              <>
                <label className="insert-media-upload">
                  <b>Subir desde tu computadora o celular</b>
                  <small>Fotos o videos · máximo 100 MB</small>
                  <input type="file" accept="image/*,video/*" onChange={(event) => void upload(event)} disabled={busy} />
                </label>
                <p className="insert-media-or">o elige uno de «Fotos y videos»</p>
                {assets === null ? <p>Cargando…</p> : assets.length === 0 ? <p>No hay archivos todavía.</p> : (
                  <div className="im-grid">
                    {assets.map((asset) => (
                      <button key={asset.id} type="button" title={asset.filename} onClick={() => setChosen({ url: asset.url, kind: asset.kind })}>
                        {asset.kind === "video" ? <video src={`${asset.url}#t=0.5`} muted preload="metadata" /> : <img src={asset.url} alt={asset.filename} loading="lazy" />}
                        {asset.kind === "video" && <span className="insert-media-play">▶</span>}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="insert-media-detail">
                <div className="insert-media-preview">{chosen.kind === "video" ? <video src={chosen.url} controls preload="metadata" /> : <img src={chosen.url} alt="" />}</div>
                <div className="insert-media-fields">
                  <label>Descripción (sale debajo)<input value={caption} maxLength={160} onChange={(event) => setCaption(event.target.value)} placeholder="Ej.: Agentes de la DNCD durante el allanamiento en Santiago." /></label>
                  <label>Crédito<input value={credit} maxLength={60} onChange={(event) => setCredit(event.target.value)} placeholder="Ej.: Foto: DNCD" /></label>
                  <div className="insert-media-actions">
                    <button type="button" className="rd-btn rd-btn--ghost" onClick={() => setChosen(null)}>Elegir otro</button>
                    <button type="button" className="rd-btn rd-btn--green" onClick={insert}>Insertar en el texto</button>
                  </div>
                  <p className="im-note">Se coloca donde estaba el cursor en el texto. En el texto se ve como una línea [[media:…]]; en la noticia publicada se ve la foto o el video.</p>
                </div>
              </div>
            )}
            {status && <p className="im-status" role="status">{status}</p>}
          </div>
        </div>
      )}
    </>
  );
}
