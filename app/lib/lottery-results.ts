import { getDbReady } from "../../db";
import { LOTTERY_DRAWS } from "./lotteries";
import { rdDay } from "./analytics";

export type LotteryResult = { drawKey: string; drawDate: string; numbers: string[] };

type Stmt = { bind(...values: unknown[]): Stmt; run(): Promise<unknown>; all<T>(): Promise<{ results: T[] }> };
async function d1() {
  await getDbReady();
  const { env } = await import("cloudflare:workers");
  return env.DB as unknown as { prepare(query: string): Stmt };
}
type Row = { draw_key: string; draw_date: string; numbers: string };
const toResult = (row: Row): LotteryResult => ({ drawKey: row.draw_key, drawDate: row.draw_date, numbers: JSON.parse(row.numbers) as string[] });

export async function getResultsForDate(date: string): Promise<LotteryResult[]> {
  try {
    const { results } = await (await d1()).prepare(`SELECT draw_key, draw_date, numbers FROM lottery_results WHERE draw_date = ?`).bind(date).all<Row>();
    return results.map(toResult);
  } catch { return []; }
}

/** Último resultado de cada sorteo (para la portada y la página principal de loterías). */
export async function getLatestResults(): Promise<LotteryResult[]> {
  try {
    const { results } = await (await d1()).prepare(
      `SELECT r.draw_key, r.draw_date, r.numbers FROM lottery_results r
       JOIN (SELECT draw_key, MAX(draw_date) AS d FROM lottery_results WHERE draw_date >= ? GROUP BY draw_key) last
       ON last.draw_key = r.draw_key AND last.d = r.draw_date`,
    ).bind(rdDay(6)).all<Row>();
    const order = new Map(LOTTERY_DRAWS.map((draw, index) => [draw.key, index]));
    return results.map(toResult).filter((result) => order.has(result.drawKey)).sort((a, b) => (order.get(a.drawKey)! - order.get(b.drawKey)!));
  } catch { return []; }
}

export async function saveResult(drawKey: string, drawDate: string, numbers: string[], email: string) {
  await (await d1()).prepare(
    `INSERT INTO lottery_results (draw_key, draw_date, numbers, created_by) VALUES (?, ?, ?, ?)
     ON CONFLICT(draw_key, draw_date) DO UPDATE SET numbers = excluded.numbers, created_by = excluded.created_by, updated_at = CURRENT_TIMESTAMP`,
  ).bind(drawKey, drawDate, JSON.stringify(numbers), email).run();
}

export async function deleteResult(drawKey: string, drawDate: string) {
  await (await d1()).prepare(`DELETE FROM lottery_results WHERE draw_key = ? AND draw_date = ?`).bind(drawKey, drawDate).run();
}
