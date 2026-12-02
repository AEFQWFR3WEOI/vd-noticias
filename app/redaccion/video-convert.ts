/**
 * Convierte videos a un formato que se reproduce en TODOS los teléfonos:
 * MP4 (H.264 + AAC), máximo 1280 px, con el índice al principio (faststart).
 *
 * Corre en el navegador del editor con ffmpeg.wasm. El envoltorio (MIT) está en
 * /vendor/ffmpeg/; el núcleo (GPL) se descarga de jsDelivr solo cuando hace falta.
 */

const CORE_VERSION = "0.12.10";
const CORE_BASE = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/esm`;

type VideoInfo = { codec: "h264" | "hevc" | "otro"; moovFirst: boolean; isMp4: boolean };

async function readSlice(blob: Blob, start: number, end: number) {
  return new TextDecoder("latin1").decode(await blob.slice(start, end).arrayBuffer());
}

/** Revisa el archivo sin convertirlo: códec y si el índice («moov») está al principio. */
export async function inspectVideo(blob: Blob): Promise<VideoInfo> {
  const head = await readSlice(blob, 0, Math.min(blob.size, 2_000_000));
  const tail = await readSlice(blob, Math.max(0, blob.size - 3_000_000), blob.size);
  const all = head + tail;
  const codec = /hvc1|hev1/.test(all) ? "hevc" : /avc1/.test(all) ? "h264" : "otro";
  const moovIndex = head.indexOf("moov");
  const mdatIndex = head.indexOf("mdat");
  const moovFirst = moovIndex >= 0 && (mdatIndex < 0 || moovIndex < mdatIndex);
  const isMp4 = /ftyp(isom|mp4|avc1|M4V|iso)/.test(head.slice(0, 64));
  return { codec, moovFirst, isMp4 };
}

/** ¿Hace falta arreglar este video para que funcione en teléfonos? */
export async function videoNeedsFix(blob: Blob) {
  const info = await inspectVideo(blob);
  return !(info.codec === "h264" && info.moovFirst && info.isMp4);
}

type FFmpegLike = {
  load(config: { coreURL: string; wasmURL: string }): Promise<boolean>;
  on(event: "progress", callback: (event: { progress: number }) => void): void;
  off(event: "progress", callback: (event: { progress: number }) => void): void;
  writeFile(path: string, data: Uint8Array): Promise<boolean>;
  readFile(path: string): Promise<Uint8Array | string>;
  deleteFile(path: string): Promise<boolean>;
  exec(args: string[]): Promise<number>;
};

let ffmpegPromise: Promise<FFmpegLike> | null = null;
function getFFmpeg() {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const url = "/vendor/ffmpeg/index.js";
      const mod = (await import(/* @vite-ignore */ /* webpackIgnore: true */ url)) as { FFmpeg: new () => FFmpegLike };
      const ffmpeg = new mod.FFmpeg();
      const base = (globalThis as { __VD_FFMPEG_CORE?: string }).__VD_FFMPEG_CORE ?? CORE_BASE;
      await ffmpeg.load({ coreURL: `${base}/ffmpeg-core.js`, wasmURL: `${base}/ffmpeg-core.wasm` });
      return ffmpeg;
    })().catch((error) => { ffmpegPromise = null; throw error; });
  }
  return ffmpegPromise;
}

/**
 * Devuelve un MP4 listo para teléfonos. Si el video ya es H.264 solo
 * reacomoda el índice (segundos); si es HEVC/MOV lo vuelve a codificar.
 */
export async function makePhoneFriendly(input: Blob, name: string, onStatus?: (text: string) => void): Promise<File> {
  const info = await inspectVideo(input);
  onStatus?.("Preparando el convertidor de video… (la primera vez tarda un poco)");
  const ffmpeg = await getFFmpeg();
  const ext = /\.(\w+)$/.exec(name)?.[1]?.toLowerCase() || "mp4";
  const inName = `entrada.${ext}`;
  const outName = "salida.mp4";
  await ffmpeg.writeFile(inName, new Uint8Array(await input.arrayBuffer()));
  const reencode = info.codec !== "h264";
  const onProgress = ({ progress }: { progress: number }) => {
    const percent = Math.max(0, Math.min(99, Math.round(progress * 100)));
    onStatus?.(reencode ? `Convirtiendo el video para que funcione en todos los teléfonos… ${percent}%` : `Optimizando el video… ${percent}%`);
  };
  ffmpeg.on("progress", onProgress);
  try {
    const args = reencode
      ? ["-i", inName,
        "-vf", "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v", "libx264", "-preset", "superfast", "-crf", "26", "-profile:v", "main", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-ac", "2",
        "-movflags", "+faststart", outName]
      : ["-i", inName, "-c", "copy", "-movflags", "+faststart", outName];
    const code = await ffmpeg.exec(args);
    if (code !== 0) throw new Error("No se pudo convertir el video");
    const data = await ffmpeg.readFile(outName);
    if (typeof data === "string" || data.byteLength < 1000) throw new Error("La conversión no produjo un video válido");
    const base = name.replace(/\.\w+$/, "") || "video";
    return new File([new Uint8Array(data)], `${base}-movil.mp4`, { type: "video/mp4" });
  } finally {
    ffmpeg.off("progress", onProgress);
    await ffmpeg.deleteFile(inName).catch(() => false);
    await ffmpeg.deleteFile(outName).catch(() => false);
  }
}
