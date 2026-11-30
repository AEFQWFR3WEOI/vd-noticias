"use client";
/* eslint-disable @next/next/no-img-element */
import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { uploadMediaFile } from "./media-upload";

const W = 1200;
const H = 675;
const RED = "#e3101b";
const NAVY = "#03113a";
const BLUE = "#0037d6";

type Layout = "impacto" | "clasico" | "duelo";
type Tint = "rojo" | "azul" | "natural";

type Source = { img: HTMLImageElement; cut: HTMLCanvasElement | null; name: string };
type LibraryTarget = { setter: (s: Source | null) => void; cut: boolean; label: string };

const SECTIONS: Record<string, string> = {
  nacionales: "NACIONALES", politica: "POLÍTICA", economia: "ECONOMÍA", mundo: "MUNDO", deportes: "DEPORTES",
  revista: "REVISTA", entretenimiento: "ENTRETENIMIENTO", tecnologia: "TECNOLOGÍA", salud: "SALUD", educacion: "EDUCACIÓN",
  turismo: "TURISMO", cultura: "CULTURA", opinion: "OPINIÓN", planeta: "PLANETA", videos: "VIDEOS",
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo abrir la imagen"));
    img.src = src;
  });
}

function fileToImage(file: File) {
  return loadImage(URL.createObjectURL(file));
}

let fontsReady: Promise<void> | null = null;
function ensureFonts() {
  if (fontsReady) return fontsReady;
  fontsReady = (async () => {
    if (!document.querySelector("link[data-vd-cover-fonts]")) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@600;800;900&display=swap";
      link.dataset.vdCoverFonts = "1";
      document.head.appendChild(link);
    }
    try { await Promise.all([document.fonts.load("64px Anton"), document.fonts.load("800 30px Inter"), document.fonts.load("900 30px Inter")]); } catch { /* se usa la letra del sistema */ }
  })();
  return fontsReady;
}

// --- Quitar fondo: MediaPipe Image Segmenter (Google, Apache 2.0), corre en el navegador ---
const MP_VERSION = "0.10.14";
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MP_MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite";
type MpMask = { width: number; height: number; getAsFloat32Array(): Float32Array; close(): void };
type MpSegmenter = { segment(image: HTMLCanvasElement): { confidenceMasks?: MpMask[]; close?(): void } };
let segmenterPromise: Promise<MpSegmenter> | null = null;
function getSegmenter() {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const url = `${MP_BASE}/vision_bundle.mjs`;
      const vision = (await import(/* @vite-ignore */ /* webpackIgnore: true */ url)) as {
        FilesetResolver: { forVisionTasks(path: string): Promise<unknown> };
        ImageSegmenter: { createFromOptions(fileset: unknown, options: object): Promise<MpSegmenter> };
      };
      const fileset = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
      return vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MP_MODEL, delegate: "CPU" },
        runningMode: "IMAGE",
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    })().catch((error) => { segmenterPromise = null; throw error; });
  }
  return segmenterPromise;
}

async function removeBackground(img: HTMLImageElement): Promise<HTMLCanvasElement> {
  const segmenter = await getSegmenter();
  const max = 1400;
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const result = segmenter.segment(c);
  const masks = result.confidenceMasks ?? [];
  if (!masks.length) throw new Error("Sin máscara");
  const background = masks[0];
  const values = background.getAsFloat32Array();
  // Máscara en escala de grises a su tamaño, luego se escala con suavizado
  const m = document.createElement("canvas");
  m.width = background.width; m.height = background.height;
  const mctx = m.getContext("2d")!;
  const maskData = mctx.createImageData(m.width, m.height);
  let person = 0;
  for (let i = 0; i < values.length; i++) {
    const fg = Math.min(1, Math.max(0, (1 - values[i] - 0.25) / 0.5));
    if (fg > 0.5) person++;
    maskData.data[i * 4 + 3] = Math.round(fg * 255);
  }
  mctx.putImageData(maskData, 0, 0);
  masks.forEach((mask) => mask.close());
  result.close?.();
  if (person < values.length * 0.03) throw new Error("No se encontró una persona");
  const out = document.createElement("canvas");
  out.width = c.width; out.height = c.height;
  const octx = out.getContext("2d")!;
  octx.filter = "blur(1.5px)";
  octx.drawImage(m, 0, 0, out.width, out.height);
  octx.filter = "none";
  octx.globalCompositeOperation = "source-in";
  octx.drawImage(c, 0, 0);
  return trimCanvas(out);
}

function trimCanvas(source: HTMLCanvasElement) {
  const ctx = source.getContext("2d")!;
  const { data, width, height } = ctx.getImageData(0, 0, source.width, source.height);
  let top = height, left = width, right = 0, bottom = 0;
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
    if (data[(y * width + x) * 4 + 3] > 40) { if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y; }
  }
  if (right <= left || bottom <= top) return source;
  const out = document.createElement("canvas");
  out.width = right - left + 1; out.height = bottom - top + 1;
  out.getContext("2d")!.drawImage(source, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

// --- Utilidades de dibujo ---
type Drawable = HTMLImageElement | HTMLCanvasElement;
function size(d: Drawable) { return d instanceof HTMLImageElement ? [d.naturalWidth, d.naturalHeight] : [d.width, d.height]; }

function cover(ctx: CanvasRenderingContext2D, d: Drawable, x: number, y: number, w: number, h: number, focusY = 0.35) {
  const [iw, ih] = size(d);
  const s = Math.max(w / iw, h / ih);
  const dw = iw * s, dh = ih * s;
  ctx.drawImage(d, x + (w - dw) / 2, y + (h - dh) * focusY, dw, dh);
}

function halftone(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, fromLeft = true) {
  ctx.save();
  ctx.fillStyle = color;
  const step = 14;
  for (let yy = y; yy < y + h; yy += step) for (let xx = x; xx < x + w; xx += step) {
    const t = fromLeft ? 1 - (xx - x) / w : (xx - x) / w;
    const r = Math.max(0, t * step * 0.42);
    if (r < 0.6) continue;
    ctx.beginPath(); ctx.arc(xx + ((yy / step) % 2 ? step / 2 : 0), yy, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function tintLayer(ctx: CanvasRenderingContext2D, tint: Tint, strength = 1) {
  if (tint === "natural") {
    ctx.fillStyle = `rgba(3,17,58,${0.35 * strength})`; ctx.fillRect(0, 0, W, H); return;
  }
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = tint === "rojo" ? "#b3121b" : "#0a2a9e";
  ctx.globalAlpha = 0.85 * strength; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  ctx.fillStyle = `rgba(3,17,58,${0.28 * strength})`; ctx.fillRect(0, 0, W, H);
}

function circlePhoto(ctx: CanvasRenderingContext2D, d: Drawable, cx: number, cy: number, r: number, ring = RED) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 24;
  ctx.beginPath(); ctx.arc(cx, cy, r + 9, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2); ctx.fillStyle = ring; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  cover(ctx, d, cx - r, cy - r, r * 2, r * 2, 0.3);
  ctx.restore();
}

function cutout(ctx: CanvasRenderingContext2D, d: HTMLCanvasElement, anchorX: number, heightRatio: number) {
  const [iw, ih] = size(d);
  const h = H * heightRatio;
  const w = (iw / ih) * h;
  const x = anchorX - w / 2;
  const y = H - h;
  // contorno blanco + sombra para que "salte" del fondo
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 40; ctx.shadowOffsetX = -8;
  const outline = document.createElement("canvas");
  outline.width = Math.ceil(w) + 24; outline.height = Math.ceil(h) + 24;
  const o = outline.getContext("2d")!;
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) o.drawImage(d, 12 + Math.cos(a) * 6, 12 + Math.sin(a) * 6, w, h);
  o.globalCompositeOperation = "source-in"; o.fillStyle = "#fff"; o.fillRect(0, 0, outline.width, outline.height);
  ctx.drawImage(outline, x - 12, y - 12);
  ctx.restore();
  ctx.drawImage(d, x, y, w, h);
}

function sectionTag(ctx: CanvasRenderingContext2D, label: string, x: number, y: number) {
  if (!label) return;
  ctx.font = "900 22px Inter, Arial, sans-serif";
  const w = ctx.measureText(label).width + 34;
  ctx.fillStyle = RED; ctx.fillRect(x, y, w, 42);
  ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(label, x + 17, y + 22);
}

function credit(ctx: CanvasRenderingContext2D, text: string) {
  if (!text.trim()) return;
  ctx.font = "600 15px Inter, Arial, sans-serif";
  ctx.textBaseline = "bottom"; ctx.textAlign = "right";
  ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillText(`Foto: ${text}`, W - 17, H - 9);
  ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillText(`Foto: ${text}`, W - 18, H - 10);
  ctx.textAlign = "left";
}

function logo(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null) {
  if (!img) return;
  const w = 150, h = (img.naturalHeight / img.naturalWidth) * w;
  const x = W - w - 26;
  ctx.save(); ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 16;
  ctx.drawImage(img, x, 22, w, h);
  ctx.restore();
}

type DrawOptions = {
  layout: Layout; tint: Tint; main: Source | null; second: Source | null; background: Source | null;
  inset1: Source | null; inset2: Source | null; section: string; creditText: string;
  subjectSize: number; subjectX: number; logoImg: HTMLImageElement | null; flip: boolean;
};

function draw(ctx: CanvasRenderingContext2D, o: DrawOptions) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = NAVY; ctx.fillRect(0, 0, W, H);
  const bgSource = o.background?.img ?? o.main?.img ?? null;

  if (o.layout === "clasico") {
    if (bgSource) cover(ctx, bgSource, 0, 0, W, H);
    const g = ctx.createLinearGradient(0, H * 0.55, 0, H);
    g.addColorStop(0, "rgba(3,17,58,0)"); g.addColorStop(1, "rgba(3,17,58,.55)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (o.tint !== "natural") { ctx.save(); ctx.globalAlpha = 0.25; tintLayer(ctx, o.tint, 0.6); ctx.restore(); }
    if (o.inset1) circlePhoto(ctx, o.inset1.img, W - 160, 330, 100);
    if (o.inset2) circlePhoto(ctx, o.inset2.img, W - 160, 545, 76, BLUE);
    sectionTag(ctx, o.section, 34, 30);
    logo(ctx, o.logoImg);
    credit(ctx, o.creditText);
    return;
  }

  // Fondo desenfocado con color de la marca
  if (bgSource) {
    ctx.save(); ctx.filter = "blur(14px) saturate(1.1)"; cover(ctx, bgSource, -40, -40, W + 80, H + 80); ctx.restore();
  }
  tintLayer(ctx, o.tint);

  if (o.layout === "duelo") {
    const left = o.main, right = o.second;
    const stripe = () => {
      ctx.save();
      ctx.beginPath(); ctx.moveTo(W / 2 + 70, 0); ctx.lineTo(W / 2 + 110, 0); ctx.lineTo(W / 2 - 70, H); ctx.lineTo(W / 2 - 110, H); ctx.closePath();
      ctx.fillStyle = RED; ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = 20; ctx.fill(); ctx.restore();
    };
    stripe();
    halftone(ctx, 0, 0, 380, H, "rgba(255,255,255,.18)", true);
    halftone(ctx, W - 380, 0, 380, H, "rgba(255,255,255,.18)", false);
    const drawSide = (s: Source | null, cx: number, mirror: boolean) => {
      if (!s) return;
      if (s.cut) {
        if (mirror) { ctx.save(); ctx.translate(cx * 2, 0); ctx.scale(-1, 1); cutout(ctx, s.cut, cx, o.subjectSize); ctx.restore(); }
        else cutout(ctx, s.cut, cx, o.subjectSize);
      } else {
        ctx.save(); ctx.beginPath(); ctx.rect(cx - 300, 0, 600, H); ctx.clip(); cover(ctx, s.img, cx - 300, 0, 600, H); ctx.restore();
      }
    };
    drawSide(left, W * 0.26, false);
    drawSide(right, W * 0.74, o.flip);
    if ((left && !left.cut) || (right && !right.cut)) stripe();
    ctx.font = "96px Anton, Impact, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 12; ctx.strokeStyle = NAVY; ctx.strokeText("VS", W / 2, H * 0.5); ctx.fillStyle = "#fff"; ctx.fillText("VS", W / 2, H * 0.5);
    ctx.textAlign = "left";
    sectionTag(ctx, o.section, 34, 30);
    logo(ctx, o.logoImg);
    credit(ctx, o.creditText);
    return;
  }

  // IMPACTO: protagonista recortado a la derecha, fotos en círculo a la izquierda
  halftone(ctx, 0, 0, 560, H, "rgba(255,255,255,.16)", true);
  ctx.save();
  ctx.beginPath(); ctx.moveTo(W * 0.52, 0); ctx.lineTo(W * 0.66, 0); ctx.lineTo(W * 0.5, H); ctx.lineTo(W * 0.36, H); ctx.closePath();
  ctx.fillStyle = "rgba(227,16,27,.85)"; ctx.fill();
  ctx.restore();
  const anchor = W * (o.subjectX / 100);
  if (o.main?.cut) {
    if (o.flip) { ctx.save(); ctx.translate(anchor * 2, 0); ctx.scale(-1, 1); cutout(ctx, o.main.cut, anchor, o.subjectSize); ctx.restore(); }
    else cutout(ctx, o.main.cut, anchor, o.subjectSize);
  } else if (o.main) {
    // sin recorte: foto en un marco inclinado
    ctx.save();
    ctx.translate(anchor, H * 0.5); ctx.rotate(-0.03);
    ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 30;
    ctx.fillStyle = "#fff"; ctx.fillRect(-300, -250, 600, 500);
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.rect(-290, -240, 580, 480); ctx.clip();
    cover(ctx, o.main.img, -290, -240, 580, 480);
    ctx.restore();
  }
  if (o.inset1) circlePhoto(ctx, o.inset1.img, 190, 250, 118);
  if (o.inset2) circlePhoto(ctx, o.inset2.img, o.inset1 ? 300 : 190, o.inset1 ? 500 : 250, o.inset1 ? 92 : 118, BLUE);
  sectionTag(ctx, o.section, 34, 30);
  logo(ctx, o.logoImg);
  credit(ctx, o.creditText);
}

type Props = {
  defaultHeadline?: string;
  defaultSection?: string;
  onDone?: (url: string) => void;
  onCancel?: () => void;
  saveLabel?: string;
};

export default function CoverMaker({ defaultHeadline = "", defaultSection = "nacionales", onDone, onCancel, saveLabel = "Usar como portada" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [layout, setLayout] = useState<Layout>("impacto");
  const [tint, setTint] = useState<Tint>("rojo");
  const [main, setMain] = useState<Source | null>(null);
  const [second, setSecond] = useState<Source | null>(null);
  const [background, setBackground] = useState<Source | null>(null);
  const [inset1, setInset1] = useState<Source | null>(null);
  const [inset2, setInset2] = useState<Source | null>(null);
  const [section, setSection] = useState("");
  void defaultSection;
  const [creditText, setCreditText] = useState("");
  const [subjectSize, setSubjectSize] = useState(1.02);
  const [subjectX, setSubjectX] = useState(76);
  const [flip, setFlip] = useState(false);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [fontTick, setFontTick] = useState(0);
  const [library, setLibrary] = useState<{ target: LibraryTarget; items: { id: number; filename: string; url: string }[] | null } | null>(null);

  useEffect(() => {
    loadImage("/vd-logo-header.png").then(setLogoImg).catch(() => setLogoImg(null));
    ensureFonts().then(() => setFontTick((n) => n + 1));
  }, []);

  const render = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    draw(ctx, { layout, tint, main, second, background, inset1, inset2, section, creditText, subjectSize, subjectX, logoImg, flip });
  }, [layout, tint, main, second, background, inset1, inset2, section, creditText, subjectSize, subjectX, logoImg, flip]);

  useEffect(() => { render(); }, [render, fontTick]);

  async function pick(event: ChangeEvent<HTMLInputElement>, setter: (s: Source | null) => void, cut: boolean) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { setStatus("Ese archivo no es una imagen."); return; }
    await applyImage(() => fileToImage(file), file.name, setter, cut);
  }

  async function openLibrary(target: LibraryTarget) {
    setLibrary({ target, items: null });
    try {
      const response = await fetch("/api/media");
      const result = (await response.json()) as { assets?: { id: number; filename: string; url: string; kind: string }[] };
      setLibrary({ target, items: (result.assets ?? []).filter((asset) => asset.kind === "image" && !asset.filename.startsWith("portada-")) });
    } catch { setLibrary(null); setStatus("No se pudo abrir Fotos y videos."); }
  }

  async function applyImage(load: () => Promise<HTMLImageElement>, name: string, setter: (s: Source | null) => void, cut: boolean) {
    try {
      const img = await load();
      const source: Source = { img, cut: null, name };
      setter(source);
      if (cut) {
        setBusy(true);
        setStatus("Quitando el fondo… (la primera vez tarda un poco porque descarga la herramienta)");
        try {
          const canvas = await removeBackground(img);
          setter({ ...source, cut: canvas });
          setStatus("Listo: fondo quitado.");
        } catch {
          setStatus("No encontré una persona en esta foto para recortarla. Se usará la foto completa en un marco.");
        } finally { setBusy(false); }
      } else setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo abrir la imagen");
    }
  }

  async function save() {
    if (!main && !background) { setStatus("Sube al menos la foto principal."); return; }
    const canvas = canvasRef.current;
    if (!canvas) return;
    setBusy(true); setStatus("Guardando portada…");
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) throw new Error("No se pudo crear la imagen");
      const slug = (defaultHeadline || "portada").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "portada";
      const asset = await uploadMediaFile(new File([blob], `portada-${slug}.jpg`, { type: "image/jpeg" }), defaultHeadline || "Portada VD Noticias", (p) => setStatus(`Subiendo… ${p}%`));
      setStatus("Portada guardada en Fotos y videos.");
      onDone?.(asset.url);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo guardar la portada");
    } finally { setBusy(false); }
  }

  function download() {
    const a = document.createElement("a");
    a.href = canvasRef.current!.toDataURL("image/jpeg", 0.92);
    a.download = "portada-vd.jpg";
    a.click();
  }

  const slot = (label: string, help: string, value: Source | null, setter: (s: Source | null) => void, cut: boolean) => (
    <div className="cm-slot-wrap">
    <div className={`cm-slot${value ? " has-file" : ""}`}>
      <label>
        <span className="cm-thumb">{value ? <img src={value.img.src} alt="" /> : "+"}</span>
        <span className="cm-slot-text"><b>{label}</b><small>{value ? (cut ? (value.cut ? "Fondo quitado ✓" : busy ? "Procesando…" : "Foto completa") : "Cargada ✓") : help}</small></span>
        <input type="file" accept="image/*" onChange={(event) => void pick(event, setter, cut)} disabled={busy} />
      </label>
      {value && <button type="button" onClick={() => setter(null)} aria-label={`Quitar ${label}`}>×</button>}
    </div>
    <button type="button" className="cm-from-library" onClick={() => void openLibrary({ setter, cut, label })} disabled={busy}>o elegir de Fotos y videos</button>
    </div>
  );

  return (
    <div className="cm" onKeyDown={(event) => { if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") event.preventDefault(); }}>
      <div className="cm-preview">
        <canvas ref={canvasRef} width={W} height={H} aria-label="Vista previa de la portada" />
        {!main && !background && <div className="cm-placeholder"><b>Sube la foto principal</b><span>La portada se arma sola mientras subes las fotos</span></div>}
      </div>
      <div className="cm-panel">
        <div className="cm-group">
          <span className="cm-label">1. Estilo</span>
          <div className="cm-choices">
            {([["impacto", "Impacto", "Persona recortada + círculos"], ["clasico", "Foto completa", "Foto con color y círculos"], ["duelo", "Duelo", "Dos personas cara a cara"]] as const).map(([value, name, hint]) => (
              <button key={value} type="button" className={layout === value ? "is-active" : ""} onClick={() => setLayout(value)}><b>{name}</b><small>{hint}</small></button>
            ))}
          </div>
          <div className="cm-tints">
            {([["rojo", "Rojo"], ["azul", "Azul"], ["natural", "Natural"]] as const).map(([value, name]) => (
              <button key={value} type="button" className={`cm-tint cm-tint--${value}${tint === value ? " is-active" : ""}`} onClick={() => setTint(value)}>{name}</button>
            ))}
          </div>
        </div>
        <div className="cm-group">
          <span className="cm-label">2. Fotos</span>
          {slot(layout === "duelo" ? "Persona de la izquierda" : "Foto principal", layout === "clasico" ? "La foto de fondo" : "Se le quita el fondo sola", main, setMain, layout !== "clasico")}
          {layout === "duelo" && slot("Persona de la derecha", "Se le quita el fondo sola", second, setSecond, true)}
          {layout !== "clasico" && slot("Fondo (opcional)", "Un lugar: Palacio, Congreso, estadio…", background, setBackground, false)}
          {layout !== "duelo" && slot("Foto en círculo 1 (opcional)", "Otra persona o detalle", inset1, setInset1, false)}
          {layout !== "duelo" && slot("Foto en círculo 2 (opcional)", "Otra persona o detalle", inset2, setInset2, false)}
          {layout !== "clasico" && (main?.cut || second?.cut) && (
            <div className="cm-sliders">
              <label>Tamaño de la persona<input type="range" min="0.7" max="1.3" step="0.02" value={subjectSize} onChange={(event) => setSubjectSize(Number(event.target.value))} /></label>
              {layout === "impacto" && <label>Posición<input type="range" min="45" max="90" step="1" value={subjectX} onChange={(event) => setSubjectX(Number(event.target.value))} /></label>}
              <label className="cm-check"><input type="checkbox" checked={flip} onChange={(event) => setFlip(event.target.checked)} /> Voltear para que mire al centro</label>
            </div>
          )}
        </div>
        <div className="cm-group">
          <span className="cm-label">3. Detalles</span>
          <div className="cm-row">
            <label>Etiqueta (opcional)<select value={section} onChange={(event) => setSection(event.target.value)}><option value="">Sin etiqueta</option>{[...new Set([...Object.values(SECTIONS), "ÚLTIMA HORA", "EXCLUSIVA", "EN VIVO"])].map((value) => <option key={value}>{value}</option>)}</select></label>
            <label>Crédito de la foto<input value={creditText} maxLength={60} onChange={(event) => setCreditText(event.target.value)} placeholder="Ej.: Presidencia RD" /></label>
          </div>
        </div>
        {status && <p className="cm-status" role="status">{status}</p>}
        <div className="cm-actions">
          {onCancel && <button type="button" className="rd-btn rd-btn--ghost" onClick={onCancel} disabled={busy}>Cancelar</button>}
          <button type="button" className="rd-btn rd-btn--ghost" onClick={download} disabled={busy || (!main && !background)}>Descargar</button>
          <button type="button" className="rd-btn rd-btn--green" onClick={() => void save()} disabled={busy || (!main && !background)}>{saveLabel}</button>
        </div>
        <p className="cm-note">Usa solo fotos propias, oficiales (con su crédito) o de agencias con licencia.</p>
      </div>
      {library && (
        <div className="cm-library" role="dialog" aria-label="Elegir de Fotos y videos">
          <div className="cm-library-box">
            <header><b>Elegir: {library.target.label}</b><button type="button" onClick={() => setLibrary(null)} aria-label="Cerrar">×</button></header>
            {library.items === null ? <p>Cargando fotos…</p> : library.items.length === 0 ? <p>No hay fotos en la biblioteca todavía.</p> : (
              <div className="cm-library-grid">
                {library.items.map((item) => (
                  <button key={item.id} type="button" title={item.filename} onClick={() => { const target = library.target; setLibrary(null); void applyImage(() => loadImage(item.url), item.filename, target.setter, target.cut); }}>
                    <img src={item.url} alt={item.filename} loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
