/**
 * Batch push for daily GPT runs.
 *
 * POST /api/push/batch
 * Authorization: Bearer <CONTENT_API_KEY>
 * Body: { "articles": [ {...}, ... ] }  (max 50)
 */
import { getDatabase, json, requireContentApiKey } from "../../_lib/common.js";
import { upsertArticle } from "../../_lib/content.js";

const MAX_BATCH = 50;

export async function onRequestPost(context) {
  const auth = requireContentApiKey(context.request, context.env);
  if (!auth.ok) {
    return json({ ok: false, error: auth.error }, auth.status);
  }

  let payload;
  try {
    payload = await context.request.json();
  } catch (_) {
    return json({ ok: false, error: "请求体必须是 JSON" }, 400);
  }

  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.articles)
      ? payload.articles
      : null;

  if (!list) {
    return json(
      { ok: false, error: "请传 { articles: [...] } 或文章数组" },
      400
    );
  }
  if (!list.length) {
    return json({ ok: false, error: "articles 不能为空" }, 400);
  }
  if (list.length > MAX_BATCH) {
    return json(
      { ok: false, error: `单次最多 ${MAX_BATCH} 篇，当前 ${list.length}` },
      400
    );
  }

  const database = getDatabase(context);
  const results = [];
  let created = 0;
  let updated = 0;
  let failed = 0;

  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    try {
      const body =
        item && typeof item === "object"
          ? { status: "published", ...item }
          : null;
      if (!body) {
        throw new Error("文章必须是对象");
      }
      const result = await upsertArticle(database, body, auth.label);
      if (result.created) created += 1;
      else updated += 1;
      results.push({
        index,
        ok: true,
        created: result.created,
        id: result.article.id,
        slug: result.article.slug,
        status: result.article.status,
      });
    } catch (error) {
      failed += 1;
      results.push({
        index,
        ok: false,
        error: error?.message || "推送失败",
      });
    }
  }

  return json({
    ok: failed === 0,
    created,
    updated,
    failed,
    count: list.length,
    results,
  });
}
