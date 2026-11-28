import { desc, eq } from "drizzle-orm";
import { getDbReady } from "../../../db";
import { adCampaigns, auditLog } from "../../../db/schema";
import { canManageAds, getEditorialUser } from "../../lib/editorial-auth";
import { AD_PLACEMENTS } from "../../lib/ads";

const STATUSES = ["proposal", "approved", "active", "paused", "completed"] as const;
type Status = (typeof STATUSES)[number];
const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

export async function GET() {
  const user = await getEditorialUser();
  if (!user || !canManageAds(user.role)) return Response.json({ error: "Acceso no autorizado" }, { status: 403 });
  return Response.json({ campaigns: await (await getDbReady()).select().from(adCampaigns).orderBy(desc(adCampaigns.createdAt)).limit(100) });
}

export async function POST(request: Request) {
  try {
    const user = await getEditorialUser();
    if (!user || !canManageAds(user.role)) return Response.json({ error: "Acceso no autorizado" }, { status: 403 });
    const body = (await request.json()) as Record<string, string | number | null>;
    const clientName = String(body.clientName ?? "").trim();
    const contactEmail = String(body.contactEmail ?? "").trim().toLowerCase();
    const placementCode = String(body.placementCode ?? "");
    const destinationUrl = String(body.destinationUrl ?? "").trim();
    if (!clientName || !contactEmail.includes("@") || !isDate(body.startsAt) || !isDate(body.endsAt)) return Response.json({ error: "Completa cliente, correo y fechas" }, { status: 400 });
    if (!AD_PLACEMENTS[placementCode]) return Response.json({ error: "Posición no válida" }, { status: 400 });
    if (destinationUrl && !/^https?:\/\//.test(destinationUrl)) return Response.json({ error: "El enlace debe empezar con https://" }, { status: 400 });
    if (String(body.endsAt) < String(body.startsAt)) return Response.json({ error: "La fecha de fin es anterior al inicio" }, { status: 400 });
    const creativeMediaId = Number(body.creativeMediaId) || null;
    const requested = String(body.status ?? "proposal") as Status;
    const status: Status = STATUSES.includes(requested) ? requested : "proposal";
    if (status === "active" && !creativeMediaId) return Response.json({ error: "Para activar la campaña sube la imagen del anuncio" }, { status: 400 });
    const db = await getDbReady();
    const [campaign] = await db.insert(adCampaigns).values({ clientName, contactEmail, placementCode, destinationUrl: destinationUrl || null, startsAt: String(body.startsAt), endsAt: String(body.endsAt), status, creativeMediaId }).returning();
    await db.insert(auditLog).values({ actorEmail: user.email, action: "campaign.created", entityType: "ad_campaign", entityId: String(campaign.id), detail: `${clientName}:${placementCode}:${status}` });
    return Response.json({ campaign }, { status: 201 });
  } catch { return Response.json({ error: "No se pudo crear la campaña" }, { status: 500 }); }
}

// Cambiar estado (activar, pausar, finalizar) o fechas.
export async function PATCH(request: Request) {
  const user = await getEditorialUser();
  if (!user || !canManageAds(user.role)) return Response.json({ error: "Acceso no autorizado" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { id?: number; status?: string; endsAt?: string };
  if (!Number.isInteger(body.id)) return Response.json({ error: "Campaña inválida" }, { status: 400 });
  const db = await getDbReady();
  const [current] = await db.select().from(adCampaigns).where(eq(adCampaigns.id, body.id as number)).limit(1);
  if (!current) return Response.json({ error: "Campaña no encontrada" }, { status: 404 });
  const changes: Partial<typeof adCampaigns.$inferInsert> = {};
  if (body.status) {
    if (!STATUSES.includes(body.status as Status)) return Response.json({ error: "Estado no válido" }, { status: 400 });
    if (body.status === "active" && !current.creativeMediaId) return Response.json({ error: "Esta campaña no tiene imagen" }, { status: 400 });
    changes.status = body.status as Status;
  }
  if (body.endsAt) {
    if (!isDate(body.endsAt)) return Response.json({ error: "Fecha no válida" }, { status: 400 });
    changes.endsAt = body.endsAt;
  }
  await db.update(adCampaigns).set(changes).where(eq(adCampaigns.id, current.id));
  await db.insert(auditLog).values({ actorEmail: user.email, action: "campaign.updated", entityType: "ad_campaign", entityId: String(current.id), detail: JSON.stringify(changes) });
  return Response.json({ ok: true });
}
