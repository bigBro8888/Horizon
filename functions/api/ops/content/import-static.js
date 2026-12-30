import { getDatabase, json } from "../../../_lib/common.js";
import {
  ARTICLE_INSERT_SQL,
  articleBindValues,
  articleFromStaticIssueItem,
  makeArticleSlug,
} from "../../../_lib/content.js";

async function fetchJson(url) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) {
    throw new Error(`拉取失败 ${response.status}: ${url}`);
  }
  return response.json();
}

export async function onRequestPost(context) {
  const origin = new URL(context.request.url).origin;
  let payload = {};
  try {
    payload = await context.request.json();
  } catch (_) {
    payload = {};
  }

  const maxIssues = Math.min(Math.max(Number(payload.max_issues) || 120, 1), 400);

  try {
    const index = await fetchJson(`${origin}/data/issues/index.json`);
    const metas = Array.isArray(index)
      ? index
      : Array.isArray(index?.issues)
        ? index.issues
        : [];

    const database = getDatabase(context);
    let imported = 0;
    let skipped = 0;
    const dates = [];

    for (const meta of metas.slice(0, maxIssues)) {
      const date = String(meta?.date || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        skipped += 1;
        continue;
      }

      let issue;
      try {
        issue = await fetchJson(`${origin}/data/issues/${date}.json`);
      } catch (error) {
        console.error("import issue failed", date, error);
        skipped += 1;
        continue;
      }

      const articles = Array.isArray(issue?.articles) ? issue.articles : [];
      const generatedAt = issue?.generated_at || meta?.generated_at || new Date().toISOString();

      for (const item of articles) {
        let article = articleFromStaticIssueItem(item, date, generatedAt);
        if (!article.slug) {
          article.slug = await makeArticleSlug(
            date,
            article.id,
            article.title_en || article.title_zh,
            article.rank
          );
        }
        if (!article.title_zh && !article.title_en) {
          skipped += 1;
          continue;
        }

        await database
          .prepare(ARTICLE_INSERT_SQL)
          .bind(...articleBindValues(article, context.data.adminEmail || "import"))
          .run();
        imported += 1;
      }
      dates.push(date);
    }

    return json({
      ok: true,
      imported,
      skipped,
      issue_dates: dates,
      email: context.data.adminEmail,
    });
  } catch (error) {
    console.error("import-static failed", error);
    return json(
      { ok: false, error: error.message || "导入静态内容失败" },
      503
    );
  }
}
