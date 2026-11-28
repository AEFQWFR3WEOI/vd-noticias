"use client";
import { useEffect, useState } from "react";
import type { PollData } from "../lib/polls";

const pct = (count: number, total: number) => (total ? (count / total) * 100 : 0);
const fmt = (value: number) => value.toLocaleString("es-DO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export default function PollWidget({ poll: initial, variant = "side" }: { poll: PollData; variant?: "side" | "wide" }) {
  const [poll, setPoll] = useState(initial);
  const [choice, setChoice] = useState<number | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const storageKey = `vd-poll:${initial.id}`;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leer el voto guardado solo en el navegador
      if (saved !== null) { setChoice(Number(saved)); setShowResults(true); }
    } catch { /* sin almacenamiento */ }
  }, [storageKey]);

  async function vote(option: number) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/encuestas/votar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pollId: poll.id, option }) });
      const result = await response.json() as { poll?: PollData; error?: string };
      if (!response.ok || !result.poll) { setError(result.error ?? "No se pudo registrar el voto"); return; }
      setPoll(result.poll); setChoice(option); setShowResults(true);
      try { localStorage.setItem(storageKey, String(option)); } catch { /* */ }
    } catch { setError("Revisa tu conexión e inténtalo de nuevo"); }
    finally { setBusy(false); }
  }

  const date = new Date(`${poll.createdAt.replace(" ", "T")}Z`).toLocaleDateString("es-DO", { day: "numeric", month: "long", timeZone: "America/Santo_Domingo" });
  const leader = Math.max(...poll.counts);

  return <section className={`vd-poll vd-poll--${variant}`} aria-labelledby={`vd-poll-${poll.id}`}>
    <header className="vd-poll-head"><h2><i aria-hidden="true" />Encuesta</h2><span>{date}</span></header>
    <p className="vd-poll-question" id={`vd-poll-${poll.id}`}>{poll.question}</p>
    {showResults
      ? <ul className="vd-poll-results">
          {poll.options.map((option, index) => {
            const value = pct(poll.counts[index], poll.total);
            return <li key={index} className={[poll.counts[index] === leader && poll.total ? "is-leader" : "", choice === index ? "is-mine" : ""].join(" ").trim() || undefined}>
              <span className="vd-poll-label"><b>{option}</b>{choice === index && <small>Tu voto</small>}<em>{fmt(value)} %</em></span>
              <span className="vd-poll-bar"><i style={{ width: `${value}%` }} /></span>
            </li>;
          })}
        </ul>
      : <div className="vd-poll-options">
          {poll.options.map((option, index) => <button key={index} type="button" disabled={busy} onClick={() => void vote(index)}>{option}</button>)}
        </div>}
    {error && <p className="vd-poll-error" role="alert">{error}</p>}
    <footer className="vd-poll-foot">
      <span>Total de votos: <b>{poll.total.toLocaleString("es-DO")}</b></span>
      {!showResults && <button type="button" onClick={() => setShowResults(true)}>Ver resultados</button>}
      {showResults && choice === null && <button type="button" onClick={() => setShowResults(false)}>Votar</button>}
    </footer>
  </section>;
}
