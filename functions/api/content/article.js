import { getDatabase, json } from "../../_lib/common.js";
import { ARTICLE_COLUMNS, articleFromRow } from "../../_lib/content.js";

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const slug = String(url.searchParams.get("slug") || "").trim();
  const id = String(url.searchParams.get("id") || "").trim();
  if (!slug && !id) {
    return json({ ok: false, error: "缺少 slug 或 id" }, 400);
  }

  try {
    const database = getDatabase(context);
    const row = slug
      ? await database
          .prepare(
            `SELECT ${ARTICLE_COLUMNS} FROM articles WHERE slug = ? AND status = 'published'`
          )
          .bind(slug)
          .first()
      : await database
          .prepare(
            `SELECT ${ARTICLE_COLUMNS} FROM articles WHERE id = ? AND status = 'published'`
          )
          .bind(id)
          .first();

    if (!row) {
      return json({ ok: false, error: "文章不存在" }, 404);
    }

    return json(
      { article: articleFromRow(row, { includeBody: true }) },
      200,
      { "cache-control": "public, max-age=30" }
    );
  } catch (error) {
    console.error("public content article failed", error);
    return json({ ok: false, error: "无法读取文章" }, 503);
  }
}
