import { getDbReady } from "../../db";

export type PollData = { id: number; question: string; options: string[]; counts: number[]; total: number; status: string; createdAt: string };

type Stmt = { bind(...values: unknown[]): Stmt; run(): Promise<unknown>; all<T>(): Promise<{ results: T[] }>; first<T>(): Promise<T | null> };
async function d1() {
  await getDbReady();
  const { env } = await import("cloudflare:workers");
  return env.DB as unknown as { prepare(query: string): Stmt };
}
type PollRow = { id: number; question: string; options: string; status: string; created_at: string };

async function withCounts(rows: PollRow[]): Promise<PollData[]> {
  if (!rows.length) return [];
  const db = await d1();
  const ids = rows.map((row) => row.id);
  const { results } = await db.prepare(`SELECT poll_id, option_index, COUNT(*) AS c FROM poll_votes WHERE poll_id IN (${ids.map(() => "?").join(",")}) GROUP BY poll_id, option_index`).bind(...ids).all<{ poll_id: number; option_index: number; c: number }>();
  return rows.map((row) => {
    const options = JSON.parse(row.options) as string[];
    const counts = options.map((_, index) => Number(results.find((r) => r.poll_id === row.id && r.option_index === index)?.c ?? 0));
    return { id: row.id, question: row.question, options, counts, total: counts.reduce((a, b) => a + b, 0), status: row.status, createdAt: row.created_at };
  });
}

/** Encuesta activa más reciente (la que se muestra en el sitio). */
export async function getActivePoll(): Promise<PollData | null> {
  try {
    const row = await (await d1()).prepare(`SELECT id, question, options, status, created_at FROM polls WHERE status = 'active' ORDER BY id DESC LIMIT 1`).first<PollRow>();
    return row ? (await withCounts([row]))[0] : null;
  } catch { return null; }
}

export async function listPolls(): Promise<PollData[]> {
  const { results } = await (await d1()).prepare(`SELECT id, question, options, status, created_at FROM polls ORDER BY id DESC LIMIT 30`).all<PollRow>();
  return withCounts(results);
}

export async function createPoll(question: string, options: string[], email: string) {
  const db = await d1();
  // Solo una encuesta activa a la vez: la nueva reemplaza a la anterior.
  await db.prepare(`UPDATE polls SET status = 'closed' WHERE status = 'active'`).run();
  await db.prepare(`INSERT INTO polls (question, options, status, created_by) VALUES (?, ?, 'active', ?)`).bind(question, JSON.stringify(options), email).run();
}

export async function setPollStatus(id: number, status: "active" | "closed") {
  const db = await d1();
  if (status === "active") await db.prepare(`UPDATE polls SET status = 'closed' WHERE status = 'active'`).run();
  await db.prepare(`UPDATE polls SET status = ? WHERE id = ?`).bind(status, id).run();
}

export async function deletePoll(id: number) {
  const db = await d1();
  await db.prepare(`DELETE FROM poll_votes WHERE poll_id = ?`).bind(id).run();
  await db.prepare(`DELETE FROM polls WHERE id = ?`).bind(id).run();
}

/** Registra un voto. Devuelve false si esa persona ya votó. */
export async function castVote(pollId: number, optionIndex: number, voterHash: string) {
  const db = await d1();
  const poll = await db.prepare(`SELECT options, status FROM polls WHERE id = ?`).bind(pollId).first<{ options: string; status: string }>();
  if (!poll || poll.status !== "active") throw new Error("closed");
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= (JSON.parse(poll.options) as string[]).length) throw new Error("option");
  const existing = await db.prepare(`SELECT 1 AS x FROM poll_votes WHERE poll_id = ? AND voter_hash = ?`).bind(pollId, voterHash).first<{ x: number }>();
  if (existing) return false;
  await db.prepare(`INSERT OR IGNORE INTO poll_votes (poll_id, option_index, voter_hash) VALUES (?, ?, ?)`).bind(pollId, optionIndex, voterHash).run();
  return true;
}

export async function getPoll(id: number) {
  const row = await (await d1()).prepare(`SELECT id, question, options, status, created_at FROM polls WHERE id = ?`).bind(id).first<PollRow>();
  return row ? (await withCounts([row]))[0] : null;
}

export async function voterHash(request: Request, pollId: number) {
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for") ?? "local";
  const agent = request.headers.get("user-agent") ?? "";
  const data = new TextEncoder().encode(`vd-poll|${pollId}|${ip}|${agent}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
