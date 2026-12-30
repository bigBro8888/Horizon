/**
 * Machine content push API for local GPT / automation.
 *
 * POST /api/push
 * Authorization: Bearer <CONTENT_API_KEY>
 *   or X-API-Key: <CONTENT_API_KEY>
 *
 * Body: one article object (see deploy/CONTENT_PUSH_API.md)
 * Default status: published
 */
import { getDatabase, json, requireContentApiKey } from "../_lib/common.js";
import { upsertArticle } from "../_lib/content.js";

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

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json({ ok: false, error: "请求体必须是文章对象" }, 400);
  }

  // Convenience: allow { article: {...} }
  if (payload.article && typeof payload.article === "object") {
    payload = payload.article;
  }

  if (!payload.status) {
    payload = { ...payload, status: "published" };
  }

  try {
    const database = getDatabase(context);
    const result = await upsertArticle(database, payload, auth.label);
    return json({
      ok: true,
      created: result.created,
      article: result.article,
    });
  } catch (error) {
    if (error?.status === 409 || /slug/.test(error?.message || "")) {
      return json({ ok: false, error: error.message }, 409);
    }
    if (error?.message) {
      return json({ ok: false, error: error.message }, 400);
    }
    console.error("push article failed", error);
    return json({ ok: false, error: "推送失败" }, 503);
  }
}

export async function onRequestGet() {
  return json({
    ok: true,
    service: "nowainews-content-push",
    usage: "POST /api/push with Authorization: Bearer <CONTENT_API_KEY>",
    docs: "/ops/ 内容管理；详见仓库 deploy/CONTENT_PUSH_API.md",
  });
}
