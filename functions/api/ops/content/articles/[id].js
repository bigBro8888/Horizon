import { getDatabase, json } from "../../../../_lib/common.js";
import {
  ARTICLE_COLUMNS,
  ARTICLE_INSERT_SQL,
  articleBindValues,
  articleFromRow,
  normalizeArticleInput,
} from "../../../../_lib/content.js";

function articleId(context) {
  return String(context.params?.id || "").trim();
}

export async function onRequestGet(context) {
  const id = articleId(context);
  if (!id) return json({ ok: false, error: "缺少文章 id" }, 400);

  try {
    const database = getDatabase(context);
    const row = await database
      .prepare(`SELECT ${ARTICLE_COLUMNS} FROM articles WHERE id = ?`)
      .bind(id)
      .first();
    if (!row) return json({ ok: false, error: "文章不存在" }, 404);
    return json({ article: articleFromRow(row, { includeBody: true }) });
  } catch (error) {
    console.error("ops get article failed", error);
    return json({ ok: false, error: "无法读取文章" }, 503);
  }
}

export async function onRequestPut(context) {
  const id = articleId(context);
  if (!id) return json({ ok: false, error: "缺少文章 id" }, 400);

  let payload;
  try {
    payload = await context.request.json();
  } catch (_) {
    return json({ ok: false, error: "请求格式无效" }, 400);
  }

  try {
    const database = getDatabase(context);
    const existing = await database
      .prepare(`SELECT ${ARTICLE_COLUMNS} FROM articles WHERE id = ?`)
      .bind(id)
      .first();
    if (!existing) return json({ ok: false, error: "文章不存在" }, 404);

    const article = await normalizeArticleInput(
      { ...payload, id },
      { existing, requireTitle: true }
    );

    const slugOwner = await database
      .prepare(`SELECT id FROM articles WHERE slug = ? AND id != ?`)
      .bind(article.slug, id)
      .first();
    if (slugOwner) {
      return json({ ok: false, error: "slug 已被其他文章占用" }, 409);
    }

    await database
      .prepare(ARTICLE_INSERT_SQL)
      .bind(...articleBindValues(article, context.data.adminEmail))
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
    if (error?.message) {
      return json({ ok: false, error: error.message }, 400);
    }
    console.error("ops update article failed", error);
    return json({ ok: false, error: "更新文章失败" }, 503);
  }
}

export async function onRequestDelete(context) {
  const id = articleId(context);
  if (!id) return json({ ok: false, error: "缺少文章 id" }, 400);

  try {
    const database = getDatabase(context);
    const existing = await database
      .prepare(`SELECT id FROM articles WHERE id = ?`)
      .bind(id)
      .first();
    if (!existing) return json({ ok: false, error: "文章不存在" }, 404);

    await database.prepare(`DELETE FROM articles WHERE id = ?`).bind(id).run();
    return json({ ok: true, deleted: id });
  } catch (error) {
    console.error("ops delete article failed", error);
    return json({ ok: false, error: "删除文章失败" }, 503);
  }
}
