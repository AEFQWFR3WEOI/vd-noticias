import { drawByKey, LOTTERY_DRAWS, LOTTERY_GROUPS } from "../lib/lotteries";
import type { LotteryResult } from "../lib/lottery-results";

export function formatDrawDate(date: string) {
  return new Date(`${date}T12:00:00-04:00`).toLocaleDateString("es-DO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Santo_Domingo" });
}

export const Balls = ({ numbers }: { numbers: string[] }) => <span className="lot-balls">{numbers.map((number, index) => <b key={index} className={index === 0 ? "is-first" : undefined}>{number}</b>)}</span>;

/** Tablero completo agrupado por lotería. */
export function LotteryBoard({ results, showDates = false }: { results: LotteryResult[]; showDates?: boolean }) {
  const byKey = new Map(results.map((result) => [result.drawKey, result]));
  return <div className="lot-board">
    {LOTTERY_GROUPS.map((group) => {
      const draws = LOTTERY_DRAWS.filter((draw) => draw.lottery === group);
      return <section key={group} className="lot-group" aria-label={group}>
        <h2>{group}</h2>
        <ul>
          {draws.map((draw) => {
            const result = byKey.get(draw.key);
            return <li key={draw.key} className={result ? undefined : "is-pending"}>
              <span className="lot-name">{draw.name}{showDates && result && <small>{formatDrawDate(result.drawDate)}</small>}</span>
              {result ? <Balls numbers={result.numbers} /> : <span className="lot-wait">Pendiente</span>}
            </li>;
          })}
        </ul>
      </section>;
    })}
  </div>;
}

/** Franja compacta para la portada. */
export function LotteryStrip({ results }: { results: LotteryResult[] }) {
  if (!results.length) return null;
  return <section className="lot-strip" aria-labelledby="lot-strip-title">
    <header><h2 id="lot-strip-title"><i aria-hidden="true" />Loterías</h2><a href="/loterias">Ver todos los resultados</a></header>
    <div className="lot-strip-row">
      {results.slice(0, 12).map((result) => {
        const draw = drawByKey(result.drawKey)!;
        return <a key={result.drawKey} href="/loterias" className="lot-card">
          <span className="lot-card-top"><em>{draw.lottery}</em><small>{formatDrawDate(result.drawDate).split(",")[0]}</small></span>
          <b className="lot-card-name">{draw.name}</b>
          <Balls numbers={result.numbers.slice(0, 6)} />
        </a>;
      })}
    </div>
  </section>;
}
