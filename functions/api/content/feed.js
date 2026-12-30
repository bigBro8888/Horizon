import { getDatabase, json } from "../../_lib/common.js";
import {
  ARTICLE_COLUMNS,
  articleFromRow,
  buildFeedFromArticles,
} from "../../_lib/content.js";

export async function onRequestGet(context) {
  try {
    const database = getDatabase(context);
    const result = await database
      .prepare(
        `SELECT ${ARTICLE_COLUMNS}
         FROM articles
         WHERE status = 'published'
         ORDER BY COALESCE(published_at, fetched_at, updated_at) DESC, rank ASC`
      )
      .all();

    const articles = (result.results || []).map((row) =>
      articleFromRow(row, { includeBody: false })
    );
    const feed = buildFeedFromArticles(articles);
    return json(feed, 200, {
      "cache-control": "public, max-age=30",
    });
  } catch (error) {
    console.error("public content feed failed", error);
    return json({ issues: [], articles: [], error: "无法读取内容" }, 503);
  }
}
