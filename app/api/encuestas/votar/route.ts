import { castVote, getPoll, voterHash } from "../../../lib/polls";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { pollId?: number; option?: number };
  const pollId = Number(body.pollId); const option = Number(body.option);
  if (!Number.isInteger(pollId)) return Response.json({ error: "Encuesta inválida" }, { status: 400 });
  try {
    const counted = await castVote(pollId, option, await voterHash(request, pollId));
    return Response.json({ counted, poll: await getPoll(pollId) });
  } catch (error) {
    const closed = error instanceof Error && error.message === "closed";
    return Response.json({ error: closed ? "Esta encuesta ya cerró" : "Opción no válida" }, { status: 400 });
  }
}
