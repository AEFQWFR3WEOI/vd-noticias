import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDbReady } from "../../../../db";
import { articles } from "../../../../db/schema";
import { isLocalEditorialIdentity, requireSessionUser } from "../../../session-auth";
import { canPublish, getEditorialUser } from "../../../lib/editorial-auth";
import ArticleEditor from "../../ArticleEditor";
import Shell, { buildGroups, Icon, ROLE_LABELS } from "../../Shell";
import { STATUS_LABEL } from "../../labels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Editar noticia", robots: { index: false, follow: false } };

export default async function EditArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  const identity = await requireSessionUser(`/redaccion/editar/${rawId}`);
  const user = await getEditorialUser();
  const id = Number(rawId);
  if (!user || !Number.isInteger(id)) notFound();
  const [article] = await (await getDbReady()).select().from(articles).where(eq(articles.id, id)).limit(1);
  if (!article) notFound();
  const isLocal = isLocalEditorialIdentity(identity.email);
  return (
    <Shell
      active="editar"
      displayName={identity.displayName}
      roleLabel={ROLE_LABELS[user.role] ?? user.role}
      isLocal={isLocal}
      groups={buildGroups(user.role, isLocal)}
      title="Editar noticia"
      subtitle={`Estado: ${STATUS_LABEL[article.status] ?? article.status}. Cada cambio queda guardado en el historial.`}
      actions={<>
        <a className="rd-btn rd-btn--ghost" href="/redaccion?v=noticias">← Volver a noticias</a>
        {article.status === "published" && <a className="rd-btn rd-btn--ghost" href={`/noticia/${article.slug}`} target="_blank" rel="noreferrer"><Icon name="ver" size={16} /> Ver publicada</a>}
      </>}
    >
      <section className="rd-card rd-card--editor editor-panel"><ArticleEditor canPublish={canPublish(user.role)} article={article} /></section>
    </Shell>
  );
}
