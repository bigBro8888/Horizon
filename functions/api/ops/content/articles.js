import { getDatabase, json } from "../../../_lib/common.js";
import {
  ARTICLE_COLUMNS,
  ARTICLE_INSERT_SQL,
  articleBindValues,
  articleFromRow,
  normalizeArticleInput,
} from "../../../_lib/content.js";

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const status = String(url.searchParams.get("status") || "").trim().toLowerCase();
  const issueDate = String(url.searchParams.get("issue_date") || "").trim();
  const query = String(url.searchParams.get("q") || "").trim().toLowerCase();
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 100, 1), 500);

  const where = [];
  const binds = [];
  if (status === "draft" || status === "published") {
    where.push("status = ?");
    binds.push(status);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
    where.push("issue_date = ?");
    binds.push(issueDate);
  }
  if (query) {
    where.push(
      `(LOWER(title_zh) LIKE ? OR LOWER(title_en) LIKE ? OR LOWER(slug) LIKE ? OR LOWER(id) LIKE ?)`
    );
    const like = `%${query}%`;
    binds.push(like, like, like, like);
  }

  const sql = `SELECT ${ARTICLE_COLUMNS}
               FROM articles
               ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
               ORDER BY issue_date DESC, rank ASC, updated_at DESC
               LIMIT ?`;
  binds.push(limit);

  try {
    const database = getDatabase(context);
    const result = await database.prepare(sql).bind(...binds).all();
    const articles = (result.results || []).map((row) =>
      articleFromRow(row, { includeBody: true })
    );
    return json({
      articles,
      count: articles.length,
      email: context.data.adminEmail,
      via: context.data.adminVia || "password",
    });
  } catch (error) {
    console.error("ops list articles failed", error);
    return json({ ok: false, error: "无法读取文章列表" }, 503);
  }
}

export async function onRequestPost(context) {
  let payload;
  try {
    payload = await context.request.json();
  } catch (_) {
    return json({ ok: false, error: "请求格式无效" }, 400);
  }

  let article;
  try {
    article = await normalizeArticleInput(payload);
  } catch (error) {
    return json({ ok: false, error: error.message }, 400);
  }

  try {
    const database = getDatabase(context);
    const existingSlug = await database
      .prepare(`SELECT id FROM articles WHERE slug = ? AND id != ?`)
      .bind(article.slug, article.id)
      .first();
    if (existingSlug) {
      return json({ ok: false, error: "slug 已被其他文章占用" }, 409);
    }

    await database
      .prepare(ARTICLE_INSERT_SQL)
      .bind(...articleBindValues(article, context.data.adminEmail))
      .run();

    const row = await database
      .prepare(`SELECT ${ARTICLE_COLUMNS} FROM articles WHERE id = ?`)
      .bind(article.id)
      .first();

    return json({
      ok: true,
      article: articleFromRow(row, { includeBody: true }),
    });
  } catch (error) {
    console.error("ops create article failed", error);
    return json({ ok: false, error: "创建文章失败" }, 503);
  }
}
