import { getDbReady } from "../../../db";
import { auditLog } from "../../../db/schema";
import { canPublish, getEditorialUser } from "../../lib/editorial-auth";
import { createPoll, deletePoll, listPolls, setPollStatus } from "../../lib/polls";

async function editor() {
  const user = await getEditorialUser();
  return user && canPublish(user.role) ? user : null;
}
const log = async (email: string, action: string, id: string, detail = "") => (await getDbReady()).insert(auditLog).values({ actorEmail: email, action, entityType: "poll", entityId: id, detail });

export async function GET() {
  if (!(await editor())) return Response.json({ error: "Acceso no autorizado" }, { status: 403 });
  return Response.json({ polls: await listPolls() });
}

export async function POST(request: Request) {
  const user = await editor();
  if (!user) return Response.json({ error: "Solo editores y administradores pueden crear encuestas" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { question?: string; options?: string[] };
  const question = String(body.question ?? "").trim().slice(0, 240);
  const options = (Array.isArray(body.options) ? body.options : []).map((option) => String(option).trim().slice(0, 80)).filter(Boolean);
  if (question.length < 10) return Response.json({ error: "Escribe la pregunta completa" }, { status: 400 });
  if (options.length < 2 || options.length > 5) return Response.json({ error: "Pon entre 2 y 5 opciones" }, { status: 400 });
  await createPoll(question, options, user.email);
  await log(user.email, "poll.created", "new", question);
  return Response.json({ ok: true }, { status: 201 });
}

export async function PATCH(request: Request) {
  const user = await editor();
  if (!user) return Response.json({ error: "Acceso no autorizado" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { id?: number; status?: string };
  if (!Number.isInteger(body.id) || (body.status !== "active" && body.status !== "closed")) return Response.json({ error: "Solicitud inválida" }, { status: 400 });
  await setPollStatus(body.id as number, body.status);
  await log(user.email, "poll.status", String(body.id), body.status);
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const user = await editor();
  if (!user) return Response.json({ error: "Acceso no autorizado" }, { status: 403 });
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return Response.json({ error: "Encuesta inválida" }, { status: 400 });
  await deletePoll(id);
  await log(user.email, "poll.deleted", String(id));
  return Response.json({ ok: true });
}
