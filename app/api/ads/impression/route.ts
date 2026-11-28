import { eq, sql } from "drizzle-orm";
import { getDbReady } from "../../../../db";
import { adCampaigns } from "../../../../db/schema";

// Cuenta una vista del anuncio (el navegador la envía cuando el anuncio se ve en pantalla).
export async function POST(request: Request) {
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return new Response(null, { status: 204 });
  try {
    await (await getDbReady()).update(adCampaigns).set({ impressions: sql`${adCampaigns.impressions} + 1` }).where(eq(adCampaigns.id, id));
  } catch { /* nunca romper la página por una métrica */ }
  return new Response(null, { status: 204 });
}
