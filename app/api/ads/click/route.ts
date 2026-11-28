import { eq, sql } from "drizzle-orm";
import { getDbReady } from "../../../../db";
import { adCampaigns } from "../../../../db/schema";

// Cuenta el clic y lleva al lector a la página del anunciante.
export async function GET(request: Request) {
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return Response.redirect(new URL("/", request.url), 302);
  const db = await getDbReady();
  const [campaign] = await db.select({ url: adCampaigns.destinationUrl }).from(adCampaigns).where(eq(adCampaigns.id, id)).limit(1);
  if (!campaign?.url || !/^https?:\/\//.test(campaign.url)) return Response.redirect(new URL("/", request.url), 302);
  try {
    await db.update(adCampaigns).set({ clicks: sql`${adCampaigns.clicks} + 1` }).where(eq(adCampaigns.id, id));
  } catch { /* seguir aunque falle la métrica */ }
  return new Response(null, { status: 302, headers: { location: campaign.url, "cache-control": "no-store" } });
}
