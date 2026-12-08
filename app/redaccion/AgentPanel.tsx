"use client";
import { useEffect, useState } from "react";

type Run = { id: number; started_at: string; status: string; detail: string; article_id: number | null };
type Source = { id: string; name: string; feed_url?: string; last_count?: number; last_note?: string; checked_at?: string };
type Status = { instagram?: boolean; youtube?: boolean; google?: boolean; configured: boolean; enabled: boolean; runs: Run[]; sources: Source[] };

const RUN_LABEL: Record<string, string> = { ok: "Borrador creado", skipped: "Sin nota", error: "Error" };

function when(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("es-DO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export default function AgentPanel({ isAdmin }: { isAdmin: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    return fetch("/api/agente")
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as Status & { error?: string };
        if (!response.ok) setError(data.error ?? "No se pudo cargar el agente");
        else setStatus(data);
      })
      .catch(() => setError("No se pudo cargar el agente"));
  }
  useEffect(() => { void load(); }, []);

  async function runNow() {
    setBusy(true); setError("");
    const response = await fetch("/api/agente", { method: "POST" });
    const data = (await response.json().catch(() => ({}))) as { detail?: string; error?: string };
    setBusy(false);
    if (!response.ok) setError(data.error ?? data.detail ?? "El agente falló");
    await load();
  }

  if (!status) return <div className="rd-empty"><b>{error || "Cargando agente…"}</b></div>;
  return (
    <div className="agent-panel">
      <p className="rd-note">
        Cada hora en punto el agente lee las fuentes, escoge el hecho más importante que aún no cubrimos y lo redacta al estilo VD.
        Además, cada 10 minutos vigila las fuentes: si sale una noticia de último minuto (en dos medios o más, o de una fuente oficial), la redacta enseguida.
        La nota queda como <b>Borrador</b> en Noticias, sin foto: revísala, ponle una imagen propia y publícala.
      </p>
      {!status.configured && <p className="rd-note is-warning">Falta la clave de Claude: agrega el secreto <code>ANTHROPIC_API_KEY</code> en Cloudflare.</p>}
      <p className="rd-note">Fotos de la nota y de la portada desde Google Imágenes (Serper): <b>{status.google ? "conectado" : "sin conectar"}</b>.{!status.google && <> Agrega el secreto <code>SERPER_API_KEY</code> en Cloudflare.</>}</p>
      <p className="rd-note">Respaldo para fotos de personas · Instagram: <b>{status.instagram ? "conectado" : "sin conectar"}</b> · YouTube: <b>{status.youtube ? "conectado" : "sin conectar"}</b>. Sin conexión, el agente usa Wikimedia Commons.</p>
      {!status.enabled && <p className="rd-note is-warning">El agente está apagado (<code>NEWS_AGENT_ENABLED=false</code>).</p>}
      {error && <p className="rd-note is-warning">{error}</p>}
      {isAdmin && <p><button type="button" className="rd-btn" disabled={busy} onClick={() => void runNow()}>{busy ? "Redactando… (hasta 2 min)" : "Escribir una nota ahora"}</button></p>}

      <h3>Fuentes</h3>
      <table className="agent-table">
        <thead><tr><th>Medio</th><th>Notas leídas</th><th>Estado</th><th>Revisado</th></tr></thead>
        <tbody>
          {status.sources.map((source) => (
            <tr key={source.id}>
              <td>{source.name}</td>
              <td>{source.last_count ?? "—"}</td>
              <td>{source.checked_at ? (source.last_note || (source.feed_url ? "RSS funcionando" : "OK")) : "Aún no revisada"}</td>
              <td>{when(source.checked_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Últimas ejecuciones</h3>
      {status.runs.length ? (
        <ul className="agent-runs">
          {status.runs.map((run) => (
            <li key={run.id} className={`is-${run.status}`}>
              <b>{RUN_LABEL[run.status] ?? run.status}</b> · <time>{when(run.started_at)}</time>
              {run.article_id ? <> · <a href={`/redaccion/editar/${run.article_id}`}>Abrir borrador</a></> : null}
              <small>{run.detail}</small>
            </li>
          ))}
        </ul>
      ) : <p className="rd-note">Todavía no se ha ejecutado. La primera vez será en la próxima hora en punto.</p>}
    </div>
  );
}
