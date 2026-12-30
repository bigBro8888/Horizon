import { getDatabase, json } from "../../../../../_lib/common.js";
import { ARTICLE_COLUMNS, articleFromRow } from "../../../../../_lib/content.js";

export async function onRequestPost(context) {
  const id = String(context.params?.id || "").trim();
  if (!id) return json({ ok: false, error: "缺少文章 id" }, 400);

  let payload = {};
  try {
    payload = await context.request.json();
  } catch (_) {
    payload = {};
  }

  const statusRaw = String(payload.status || "published").trim().toLowerCase();
  const status = statusRaw === "draft" ? "draft" : "published";
  const updatedAt = new Date().toISOString();

  try {
    const database = getDatabase(context);
    const existing = await database
      .prepare(`SELECT ${ARTICLE_COLUMNS} FROM articles WHERE id = ?`)
      .bind(id)
      .first();
    if (!existing) return json({ ok: false, error: "文章不存在" }, 404);

    const publishedAt =
      status === "published"
        ? existing.published_at || updatedAt
        : existing.published_at;

    await database
      .prepare(
        `UPDATE articles
         SET status = ?, published_at = ?, updated_at = ?, updated_by = ?
         WHERE id = ?`
      )
      .bind(status, publishedAt, updatedAt, context.data.adminEmail || "", id)
      .run();

    const row = await database
      .prepare(`SELECT ${ARTICLE_COLUMNS} FROM articles WHERE id = ?`)
      .bind(id)
      .first();

    return json({
      ok: true,
      article: articleFromRow(row, { includeBody: true }),
    });
  } catch (error) {
    console.error("ops publish article failed", error);
    return json({ ok: false, error: "更新发布状态失败" }, 503);
  }
}
