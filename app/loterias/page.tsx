/* eslint-disable @next/next/no-html-link-for-pages */
import type { Metadata } from "next";
import { PageFooter, PageHeader } from "../components/PageChrome";
import { formatDrawDate, LotteryBoard } from "../components/LotteryBoard";
import { getLatestResults, getResultsForDate } from "../lib/lottery-results";
import { rdDay } from "../lib/analytics";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Resultados de loterías de hoy en República Dominicana",
  description: "Números ganadores de hoy: Lotería Nacional, Gana Más, Leidsa, Loteka, Real, La Primera, La Suerte, LoteDom, Anguila, King Lottery, Florida y New York.",
  alternates: { canonical: "/loterias" },
};

type Props = { searchParams: Promise<{ fecha?: string }> };

export default async function LoteriasPage({ searchParams }: Props) {
  const { fecha } = await searchParams;
  const today = rdDay();
  const selected = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha <= today ? fecha : null;
  const results = selected ? await getResultsForDate(selected) : await getLatestResults();
  const days = Array.from({ length: 7 }, (_, index) => rdDay(index));
  return (
    <main className="public-site">
      <PageHeader />
      <section className="lot-hero"><div className="container">
        <h1>Resultados de loterías</h1>
        <p>{selected ? `Números del ${formatDrawDate(selected)}` : "Los números más recientes de cada sorteo dominicano y americano"}</p>
        <nav className="lot-days" aria-label="Elegir día">
          <a href="/loterias" className={!selected ? "is-active" : undefined}>Últimos</a>
          {days.map((day, index) => <a key={day} href={`/loterias?fecha=${day}`} className={selected === day ? "is-active" : undefined}>{index === 0 ? "Hoy" : index === 1 ? "Ayer" : formatDrawDate(day).split(",")[0]}</a>)}
        </nav>
      </div></section>
      <div className="container lot-body">
        <LotteryBoard results={results} showDates={!selected} />
        <p className="lot-note">Resultados publicados por la Redacción de VD Noticias a partir de los sorteos oficiales. Ante cualquier diferencia, prevalece el acta oficial de cada lotería.</p>
      </div>
      <PageFooter />
    </main>
  );
}
