"use client";
import { useState } from "react";
import CoverMaker from "./CoverMaker";

export default function CoverMakerPage() {
  const [saved, setSaved] = useState("");
  return (
    <>
      {saved && <p className="cm-saved">Portada guardada en «Fotos y videos». Para usarla en una noticia, abre la noticia y pega este enlace en la foto principal: <code>{saved}</code> <button type="button" className="rd-btn rd-btn--small" onClick={() => void navigator.clipboard.writeText(saved)}>Copiar enlace</button></p>}
      <CoverMaker saveLabel="Guardar en Fotos y videos" onDone={(url) => setSaved(new URL(url, window.location.origin).toString())} />
    </>
  );
}
