import { getDbReady } from "../../../db";
import { auditLog } from "../../../db/schema";
import { getEditorialUser } from "../../lib/editorial-auth";
import { drawByKey, parseLotteryNumbers } from "../../lib/lotteries";
import { deleteResult, getResultsForDate, saveResult } from "../../lib/lottery-results";
import { rdDay } from "../../lib/analytics";

const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("fecha");
  return Response.json({ date: isDate(date) ? date : rdDay(), results: await getResultsForDate(isDate(date) ? date : rdDay()) });
}

// Publicar o corregir un resultado (cualquier miembro del equipo).
export async function POST(request: Request) {
  const user = await getEditorialUser();
  if (!user) return Response.json({ error: "Acceso no autorizado" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { drawKey?: string; drawDate?: string; numbers?: string };
  if (!body.drawKey || !drawByKey(body.drawKey)) return Response.json({ error: "Elige el sorteo" }, { status: 400 });
  const drawDate = isDate(body.drawDate) ? body.drawDate : rdDay();
  if (drawDate > rdDay()) return Response.json({ error: "La fecha no puede ser futura" }, { status: 400 });
  const numbers = parseLotteryNumbers(String(body.numbers ?? ""));
  if (!numbers) return Response.json({ error: "Escribe los números separados por espacios (ej.: 05 23 71)" }, { status: 400 });
  await saveResult(body.drawKey, drawDate, numbers, user.email);
  await (await getDbReady()).insert(auditLog).values({ actorEmail: user.email, action: "lottery.saved", entityType: "lottery_result", entityId: `${body.drawKey}:${drawDate}`, detail: numbers.join(" ") });
  return Response.json({ ok: true, numbers });
}

export async function DELETE(request: Request) {
  const user = await getEditorialUser();
  if (!user) return Response.json({ error: "Acceso no autorizado" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const drawKey = params.get("sorteo") ?? ""; const drawDate = params.get("fecha");
  if (!drawByKey(drawKey) || !isDate(drawDate)) return Response.json({ error: "Resultado inválido" }, { status: 400 });
  await deleteResult(drawKey, drawDate);
  await (await getDbReady()).insert(auditLog).values({ actorEmail: user.email, action: "lottery.deleted", entityType: "lottery_result", entityId: `${drawKey}:${drawDate}`, detail: "" });
  return Response.json({ ok: true });
}
