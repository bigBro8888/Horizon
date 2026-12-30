/** Content CMS helpers for D1-backed articles. */

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha1Hex(text) {
  const digest = await crypto.subtle.digest(
    "SHA-1",
    new TextEncoder().encode(text)
  );
  return bytesToHex(new Uint8Array(digest));
}

export function slugifyTitle(title) {
  const text = String(title || "")
    .toLowerCase()
    .replace(/[^\w\u4e00-\u9fff]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
    .replace(/-$/g, "");
  return text || "article";
}

export async function makeArticleSlug(date, id, title, rank = null) {
  const digest = (await sha1Hex(`${date}:${id}`)).slice(0, 8);
  const text = slugifyTitle(title);
  let prefix = String(date || "").trim() || "undated";
  if (rank) {
    prefix += `-${String(rank).padStart(2, "0")}`;
  }
  return `${prefix}-${text}-${digest}`;
}

export function newArticleId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `manual:${crypto.randomUUID()}`;
  }
  return `manual:${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

function parseJsonArray(raw, fallback = []) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (_) {
    return fallback;
  }
}

function asLangMap(zh, en) {
  return {
    zh: String(zh || "").trim(),
    en: String(en || "").trim(),
  };
}

export function imagePathFromUrl(imageUrl) {
  const value = String(imageUrl || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value) || value.startsWith("data:")) return value;
  return value.replace(/^\//, "");
}

export function articleFromRow(row, { includeBody = false } = {}) {
  if (!row) return null;
  const title = asLangMap(row.title_zh, row.title_en);
  const summary = asLangMap(row.summary_zh, row.summary_en);
  const imageUrl = String(row.image_url || "").trim();
  const article = {
    id: row.id,
    slug: row.slug,
    path: `/article/${row.slug}`,
    rank: Number(row.rank) || 1,
    score: row.score == null || row.score === "" ? null : Number(row.score),
    source: row.source || "manual",
    author: row.author || "",
    url: row.url || "",
    published_at: row.published_at || null,
    fetched_at: row.fetched_at || row.updated_at || null,
    tags: parseJsonArray(row.tags_json),
    image_url: imageUrl,
    image_path: imagePathFromUrl(imageUrl),
    title,
    summary,
    issue_date: row.issue_date,
    generated_at: row.generated_at || row.updated_at || null,
    status: row.status || "draft",
    origin: "cms",
    updated_at: row.updated_at || null,
    updated_by: row.updated_by || "",
  };

  if (includeBody) {
    article.body = asLangMap(row.body_zh, row.body_en);
    article.background = asLangMap(row.background_zh, row.background_en);
    article.discussion = asLangMap(row.discussion_zh, row.discussion_en);
    article.sources = parseJsonArray(row.sources_json)
      .filter((item) => item && typeof item === "object" && item.url)
      .map((item) => ({
        url: String(item.url),
        title: String(item.title || item.url),
      }));
  }

  return article;
}

function normalizeTags(input) {
  if (Array.isArray(input)) {
    return input.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 20);
  }
  if (typeof input === "string") {
    return input
      .split(/[,，#\n]+/)
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 20);
  }
  return [];
}

function normalizeSources(input) {
  if (!Array.isArray(input)) return [];
  return input
    .filter((item) => item && typeof item === "object" && item.url)
    .map((item) => ({
      url: String(item.url).trim().slice(0, 2000),
      title: String(item.title || item.url).trim().slice(0, 500),
    }))
    .filter((item) => item.url)
    .slice(0, 30);
}

function isValidDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

export async function normalizeArticleInput(payload, { existing = null, requireTitle = true } = {}) {
  const source = payload && typeof payload === "object" ? payload : {};
  const issueDate = String(source.issue_date || existing?.issue_date || "").trim();
  if (!isValidDate(issueDate)) {
    throw new Error("issue_date 必须是 YYYY-MM-DD");
  }

  let finalTitleZh = String(source.title_zh ?? source.title?.zh ?? "").trim();
  let finalTitleEn = String(source.title_en ?? source.title?.en ?? "").trim();
  if (!finalTitleZh && !finalTitleEn && typeof source.title === "string") {
    finalTitleZh = source.title.trim();
    finalTitleEn = source.title.trim();
  }
  if (existing) {
    if (!("title_zh" in source) && source.title == null) {
      finalTitleZh = finalTitleZh || existing.title_zh || "";
    }
    if (!("title_en" in source) && source.title == null) {
      finalTitleEn = finalTitleEn || existing.title_en || "";
    }
    if (source.title && typeof source.title === "object") {
      if (!("zh" in source.title)) finalTitleZh = finalTitleZh || existing.title_zh || "";
      if (!("en" in source.title)) finalTitleEn = finalTitleEn || existing.title_en || "";
    }
  }
  if (requireTitle && !finalTitleZh && !finalTitleEn) {
    throw new Error("至少填写中文或英文标题");
  }

  const statusRaw = String(source.status || existing?.status || "draft").trim().toLowerCase();
  const status = statusRaw === "published" ? "published" : "draft";

  let rank = Number(source.rank ?? existing?.rank ?? 1);
  if (!Number.isFinite(rank) || rank < 1) rank = 1;
  rank = Math.min(Math.floor(rank), 9999);

  let score = source.score;
  if (score === "" || score == null) {
    score = existing?.score ?? null;
  } else {
    score = Number(score);
    if (!Number.isFinite(score)) score = null;
    else score = Math.max(0, Math.min(10, score));
  }

  let id = String(source.id || existing?.id || "").trim();
  if (!id && source.external_id) {
    id = `gpt:${String(source.external_id).trim().slice(0, 120)}`;
  }
  if (!id) id = newArticleId();
  let slug = String(source.slug || existing?.slug || "").trim();
  if (!slug) {
    slug = await makeArticleSlug(issueDate, id, finalTitleEn || finalTitleZh, rank);
  }
  slug = slug
    .replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 180);
  if (!slug) {
    throw new Error("slug 无效");
  }

  const now = new Date().toISOString();
  let publishedAt = source.published_at || existing?.published_at || null;
  if (status === "published") {
    publishedAt = publishedAt || now;
  } else if (source.status === "draft") {
    // keep previous published_at for history, or clear if explicitly null
    if (source.published_at === null) publishedAt = null;
  }

  function field(flatKey, nestedKey, nestedProp, existingKey, fallback = "") {
    if (flatKey in source) return String(source[flatKey] ?? "").trim();
    if (source[nestedKey] && typeof source[nestedKey] === "object" && nestedProp in source[nestedKey]) {
      return String(source[nestedKey][nestedProp] ?? "").trim();
    }
    if (existing && existingKey) return String(existing[existingKey] ?? "").trim();
    return fallback;
  }

  const summaryZh = field("summary_zh", "summary", "zh", "summary_zh");
  const summaryEn = field("summary_en", "summary", "en", "summary_en");
  let bodyZh = field("body_zh", "body", "zh", "body_zh");
  let bodyEn = field("body_en", "body", "en", "body_en");
  if (!bodyZh) bodyZh = summaryZh;
  if (!bodyEn) bodyEn = summaryEn;

  const tagsProvided = "tags" in source;
  const sourcesProvided = "sources" in source;

  return {
    id,
    slug,
    issue_date: issueDate,
    status,
    rank,
    score,
    source: String(source.source || existing?.source || "manual").trim().slice(0, 80) || "manual",
    author: String(source.author ?? existing?.author ?? "").trim().slice(0, 200),
    url: String(source.url ?? existing?.url ?? "").trim().slice(0, 2000),
    image_url: String(source.image_url ?? source.image_path ?? existing?.image_url ?? "")
      .trim()
      .slice(0, 2000),
    tags_json: JSON.stringify(
      normalizeTags(
        tagsProvided
          ? source.tags
          : existing
            ? parseJsonArray(existing.tags_json)
            : []
      )
    ),
    title_zh: finalTitleZh.slice(0, 500),
    title_en: finalTitleEn.slice(0, 500),
    summary_zh: summaryZh.slice(0, 5000),
    summary_en: summaryEn.slice(0, 5000),
    body_zh: bodyZh.slice(0, 100000),
    body_en: bodyEn.slice(0, 100000),
    background_zh: field("background_zh", "background", "zh", "background_zh").slice(0, 20000),
    background_en: field("background_en", "background", "en", "background_en").slice(0, 20000),
    discussion_zh: field("discussion_zh", "discussion", "zh", "discussion_zh").slice(0, 20000),
    discussion_en: field("discussion_en", "discussion", "en", "discussion_en").slice(0, 20000),
    sources_json: JSON.stringify(
      normalizeSources(
        sourcesProvided
          ? source.sources
          : existing
            ? parseJsonArray(existing.sources_json)
            : []
      )
    ),
    published_at: publishedAt,
    fetched_at: source.fetched_at || existing?.fetched_at || now,
    generated_at: source.generated_at || existing?.generated_at || now,
    updated_at: now,
  };
}

/**
 * Upsert one article into D1.
 * Resolves existing row by id, external_id→gpt:id, or slug.
 */
export async function upsertArticle(database, payload, updatedBy = "api-push") {
  const source = payload && typeof payload === "object" ? payload : {};
  let existing = null;

  if (source.id) {
    existing = await database
      .prepare(`SELECT ${ARTICLE_COLUMNS} FROM articles WHERE id = ?`)
      .bind(String(source.id).trim())
      .first();
  }
  if (!existing && source.external_id) {
    const externalId = `gpt:${String(source.external_id).trim().slice(0, 120)}`;
    existing = await database
      .prepare(`SELECT ${ARTICLE_COLUMNS} FROM articles WHERE id = ?`)
      .bind(externalId)
      .first();
  }
  if (!existing && source.slug) {
    existing = await database
      .prepare(`SELECT ${ARTICLE_COLUMNS} FROM articles WHERE slug = ?`)
      .bind(String(source.slug).trim())
      .first();
  }

  const article = await normalizeArticleInput(source, {
    existing,
    requireTitle: true,
  });

  const slugOwner = await database
    .prepare(`SELECT id FROM articles WHERE slug = ? AND id != ?`)
    .bind(article.slug, article.id)
    .first();
  if (slugOwner) {
    const error = new Error("slug 已被其他文章占用");
    error.status = 409;
    throw error;
  }

  const created = !existing;
  await database
    .prepare(ARTICLE_INSERT_SQL)
    .bind(...articleBindValues(article, updatedBy))
    .run();

  const row = await database
    .prepare(`SELECT ${ARTICLE_COLUMNS} FROM articles WHERE id = ?`)
    .bind(article.id)
    .first();

  return {
    created,
    article: articleFromRow(row, { includeBody: true }),
  };
}

export function articleBindValues(article, updatedBy) {
  return [
    article.id,
    article.slug,
    article.issue_date,
    article.status,
    article.rank,
    article.score,
    article.source,
    article.author,
    article.url,
    article.image_url,
    article.tags_json,
    article.title_zh,
    article.title_en,
    article.summary_zh,
    article.summary_en,
    article.body_zh,
    article.body_en,
    article.background_zh,
    article.background_en,
    article.discussion_zh,
    article.discussion_en,
    article.sources_json,
    article.published_at,
    article.fetched_at,
    article.generated_at,
    article.updated_at,
    String(updatedBy || "").slice(0, 200),
  ];
}

export const ARTICLE_INSERT_SQL = `INSERT INTO articles (
  id, slug, issue_date, status, rank, score, source, author, url, image_url,
  tags_json, title_zh, title_en, summary_zh, summary_en, body_zh, body_en,
  background_zh, background_en, discussion_zh, discussion_en, sources_json,
  published_at, fetched_at, generated_at, updated_at, updated_by
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
  slug = excluded.slug,
  issue_date = excluded.issue_date,
  status = excluded.status,
  rank = excluded.rank,
  score = excluded.score,
  source = excluded.source,
  author = excluded.author,
  url = excluded.url,
  image_url = excluded.image_url,
  tags_json = excluded.tags_json,
  title_zh = excluded.title_zh,
  title_en = excluded.title_en,
  summary_zh = excluded.summary_zh,
  summary_en = excluded.summary_en,
  body_zh = excluded.body_zh,
  body_en = excluded.body_en,
  background_zh = excluded.background_zh,
  background_en = excluded.background_en,
  discussion_zh = excluded.discussion_zh,
  discussion_en = excluded.discussion_en,
  sources_json = excluded.sources_json,
  published_at = excluded.published_at,
  fetched_at = excluded.fetched_at,
  generated_at = excluded.generated_at,
  updated_at = excluded.updated_at,
  updated_by = excluded.updated_by`;

export const ARTICLE_COLUMNS = `id, slug, issue_date, status, rank, score, source, author, url,
  image_url, tags_json, title_zh, title_en, summary_zh, summary_en, body_zh, body_en,
  background_zh, background_en, discussion_zh, discussion_en, sources_json,
  published_at, fetched_at, generated_at, updated_at, updated_by`;

export function buildFeedFromArticles(articles) {
  const issueMap = new Map();
  for (const article of articles) {
    const date = article.issue_date;
    if (!date) continue;
    const existing = issueMap.get(date) || {
      date,
      count: 0,
      generated_at: article.generated_at || article.updated_at || null,
    };
    existing.count += 1;
    if (
      !existing.generated_at ||
      (article.generated_at && article.generated_at > existing.generated_at)
    ) {
      existing.generated_at = article.generated_at || existing.generated_at;
    }
    issueMap.set(date, existing);
  }
  const issues = Array.from(issueMap.values()).sort((a, b) =>
    String(b.date).localeCompare(String(a.date))
  );
  return { issues, articles };
}

export function articleFromStaticIssueItem(item, issueDate, generatedAt) {
  const title = item?.title || {};
  const summary = item?.summary || {};
  const body = item?.body || {};
  const background = item?.background || {};
  const discussion = item?.discussion || {};
  const image =
    String(item.image_url || item.image_path || "").trim();
  return {
    id: String(item.id || `import:${issueDate}:${item.slug || crypto.randomUUID()}`),
    slug: String(item.slug || "").trim(),
    issue_date: issueDate,
    status: "published",
    rank: Number(item.rank) || 1,
    score: item.score == null ? null : Number(item.score),
    source: String(item.source || "import").slice(0, 80),
    author: String(item.author || "").slice(0, 200),
    url: String(item.url || "").slice(0, 2000),
    image_url: image.startsWith("http") || image.startsWith("data:") ? image : image.replace(/^\//, ""),
    tags_json: JSON.stringify(Array.isArray(item.tags) ? item.tags : []),
    title_zh: String(title.zh || "").slice(0, 500),
    title_en: String(title.en || "").slice(0, 500),
    summary_zh: String(summary.zh || "").slice(0, 5000),
    summary_en: String(summary.en || "").slice(0, 5000),
    body_zh: String(body.zh || summary.zh || "").slice(0, 100000),
    body_en: String(body.en || summary.en || "").slice(0, 100000),
    background_zh: String(background.zh || "").slice(0, 20000),
    background_en: String(background.en || "").slice(0, 20000),
    discussion_zh: String(discussion.zh || "").slice(0, 20000),
    discussion_en: String(discussion.en || "").slice(0, 20000),
    sources_json: JSON.stringify(Array.isArray(item.sources) ? item.sources : []),
    published_at: item.published_at || generatedAt || new Date().toISOString(),
    fetched_at: item.fetched_at || generatedAt || new Date().toISOString(),
    generated_at: generatedAt || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}
