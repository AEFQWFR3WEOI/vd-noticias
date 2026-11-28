import { and, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { getDbReady } from "../../db";
import { adCampaigns } from "../../db/schema";

export type PublicAd = { id: number; imageUrl: string; clientName: string; placement: string };

export const AD_PLACEMENTS: Record<string, { name: string; size: string }> = {
  "homepage-top": { name: "Impacto principal (arriba del encabezado)", size: "970 × 90 (o 970 × 250)" },
  "homepage-middle": { name: "Portada premium (mitad de la portada)", size: "970 × 90" },
  "article-inline": { name: "Dentro de noticia", size: "728 × 90 o 300 × 250" },
  "sidebar-300x600": { name: "Robapágina (columna de la noticia)", size: "300 × 600" },
};

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" });

/** Un anuncio activo por posición (si hay varios, se rota al azar). */
export async function getActiveAds(placements: string[]): Promise<Record<string, PublicAd>> {
  try {
    const day = today();
    const rows = await (await getDbReady())
      .select({ id: adCampaigns.id, clientName: adCampaigns.clientName, placement: adCampaigns.placementCode, mediaId: adCampaigns.creativeMediaId })
      .from(adCampaigns)
      .where(and(eq(adCampaigns.status, "active"), inArray(adCampaigns.placementCode, placements), isNotNull(adCampaigns.creativeMediaId), lte(adCampaigns.startsAt, day), gte(adCampaigns.endsAt, day)));
    const result: Record<string, PublicAd> = {};
    for (const placement of placements) {
      const options = rows.filter((row) => row.placement === placement);
      if (!options.length) continue;
      const pick = options[Math.floor(Math.random() * options.length)];
      result[placement] = { id: pick.id, clientName: pick.clientName, placement, imageUrl: `/api/media/${pick.mediaId}?kind=image` };
    }
    return result;
  } catch {
    return {};
  }
}
