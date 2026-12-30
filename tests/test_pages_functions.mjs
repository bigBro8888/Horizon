import assert from "node:assert/strict";

import {
  ADMIN_SESSION_COOKIE,
  cleanPath,
  cleanReferrer,
  createAdminSessionToken,
  normalizeAds,
  requireContentApiKey,
} from "../functions/_lib/common.js";
import {
  articleFromRow,
  buildFeedFromArticles,
  makeArticleSlug,
  normalizeArticleInput,
} from "../functions/_lib/content.js";
import { onRequest as opsMiddleware } from "../functions/api/ops/_middleware.js";
import { onRequestPost as login } from "../functions/api/ops/login.js";
import { onRequestPost as track } from "../functions/api/track.js";
import { onRequestGet as pushGet, onRequestPost as pushPost } from "../functions/api/push.js";

assert.equal(cleanPath("/article/test?utm_source=x"), "/article/test");
assert.equal(cleanPath("article/test"), "/article/test");
assert.equal(
  cleanReferrer("https://www.google.com/search?q=ai", "https://nowainews.com"),
  "google.com"
);
assert.equal(
  cleanReferrer("https://nowainews.com/article/test", "https://nowainews.com"),
  "internal"
);

assert.deepEqual(
  normalizeAds({
    enabled: true,
    publisher_id: "ca-pub-4598371924010228",
    home_feed_slot: "1234567890",
    article_inline_slot: "",
    article_end_slot: "9876543210",
  }),
  {
    enabled: true,
    publisher_id: "ca-pub-4598371924010228",
    home_feed_slot: "1234567890",
    article_inline_slot: "",
    article_end_slot: "9876543210",
  }
);
assert.throws(
  () =>
    normalizeAds({
      enabled: true,
      publisher_id: "<script>alert(1)</script>",
    }),
  /publisher_id/
);

const unauthorized = await opsMiddleware({
  request: new Request("https://nowainews.com/api/ops/stats"),
  data: {},
  next: () => new Response("unexpected"),
});
assert.equal(unauthorized.status, 401);

const loginAllowed = await opsMiddleware({
  request: new Request("https://nowainews.com/api/ops/login", {
    method: "POST",
  }),
  data: {},
  next: () => new Response("login-ok"),
});
assert.equal(loginAllowed.status, 200);
assert.equal(await loginAllowed.text(), "login-ok");

const badLogin = await login({
  request: new Request("https://nowainews.com/api/ops/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "wrong" }),
  }),
  env: { ADMIN_PASSWORD: "dk++8429", ANALYTICS_SALT: "test-salt" },
});
assert.equal(badLogin.status, 401);

const goodLogin = await login({
  request: new Request("https://nowainews.com/api/ops/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: "dk++8429" }),
  }),
  env: { ADMIN_PASSWORD: "dk++8429", ANALYTICS_SALT: "test-salt" },
});
assert.equal(goodLogin.status, 200);
assert.match(goodLogin.headers.get("set-cookie") || "", new RegExp(ADMIN_SESSION_COOKIE));

let continued = false;
const authorized = await opsMiddleware({
  request: new Request("https://nowainews.com/api/ops/stats", {
    headers: { "cf-access-authenticated-user-email": "Admin@example.com" },
  }),
  data: {},
  next: () => {
    continued = true;
    return new Response("ok");
  },
});
assert.equal(authorized.status, 200);
assert.equal(continued, true);

const sessionToken = await createAdminSessionToken(
  { ADMIN_PASSWORD: "dk++8429", ANALYTICS_SALT: "test-salt" },
  "password-admin"
);
const passwordContext = {
  request: new Request("https://nowainews.com/api/ops/stats", {
    headers: {
      cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(sessionToken)}`,
    },
  }),
  env: { ADMIN_PASSWORD: "dk++8429", ANALYTICS_SALT: "test-salt" },
  data: {},
  next: () => new Response("ok"),
};
const passwordAuthorized = await opsMiddleware(passwordContext);
assert.equal(passwordAuthorized.status, 200);
assert.equal(passwordContext.data.adminEmail, "password-admin");
assert.equal(passwordContext.data.adminVia, "password");

const botResponse = await track({
  request: new Request("https://nowainews.com/api/track", {
    method: "POST",
    headers: { "user-agent": "Googlebot/2.1" },
  }),
  env: {},
});
assert.equal(botResponse.status, 200);
assert.equal((await botResponse.json()).tracked, false);

const slug = await makeArticleSlug("2026-11-18", "manual:test", "Hello World", 1);
assert.match(slug, /^2026-11-18-01-hello-world-[a-f0-9]{8}$/);

const normalized = await normalizeArticleInput({
  issue_date: "2026-11-18",
  title_zh: "测试标题",
  title_en: "Test Title",
  summary_zh: "摘要",
  body_zh: "正文",
  tags: "AI, news",
  status: "published",
});
assert.equal(normalized.status, "published");
assert.equal(normalized.title_zh, "测试标题");
assert.ok(normalized.slug);
assert.ok(normalized.published_at);

await assert.rejects(
  () => normalizeArticleInput({ issue_date: "bad", title_zh: "x" }),
  /issue_date/
);

const feedArticle = articleFromRow(
  {
    id: normalized.id,
    slug: normalized.slug,
    issue_date: "2026-11-18",
    status: "published",
    rank: 1,
    score: 8,
    source: "manual",
    author: "",
    url: "https://example.com",
    image_url: "media/demo.jpg",
    tags_json: '["AI"]',
    title_zh: "测试标题",
    title_en: "Test Title",
    summary_zh: "摘要",
    summary_en: "",
    body_zh: "正文",
    body_en: "",
    background_zh: "",
    background_en: "",
    discussion_zh: "",
    discussion_en: "",
    sources_json: "[]",
    published_at: normalized.published_at,
    fetched_at: normalized.fetched_at,
    generated_at: normalized.generated_at,
    updated_at: normalized.updated_at,
    updated_by: "tester",
  },
  { includeBody: false }
);
assert.equal(feedArticle.origin, "cms");
assert.equal(feedArticle.image_path, "media/demo.jpg");
assert.equal(feedArticle.body, undefined);

const feed = buildFeedFromArticles([feedArticle]);
assert.equal(feed.issues.length, 1);
assert.equal(feed.issues[0].date, "2026-11-18");
assert.equal(feed.articles.length, 1);

const contentUnauthorized = await opsMiddleware({
  request: new Request("https://nowainews.com/api/ops/content/articles"),
  data: {},
  next: () => new Response("unexpected"),
});
assert.equal(contentUnauthorized.status, 401);

assert.equal(
  requireContentApiKey(new Request("https://nowainews.com/api/push"), {}).ok,
  false
);
assert.equal(
  requireContentApiKey(
    new Request("https://nowainews.com/api/push", {
      headers: { authorization: "Bearer secret-key" },
    }),
    { CONTENT_API_KEY: "secret-key" }
  ).ok,
  true
);

const pushProbe = await pushGet();
assert.equal(pushProbe.status, 200);

const pushDenied = await pushPost({
  request: new Request("https://nowainews.com/api/push", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title_zh: "x", issue_date: "2026-03-30" }),
  }),
  env: { CONTENT_API_KEY: "secret-key" },
});
assert.equal(pushDenied.status, 401);

const pushNoSecret = await pushPost({
  request: new Request("https://nowainews.com/api/push", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer secret-key",
    },
    body: JSON.stringify({ title_zh: "x", issue_date: "2026-03-30" }),
  }),
  env: {},
});
assert.equal(pushNoSecret.status, 503);

const apiAuthorized = await opsMiddleware({
  request: new Request("https://nowainews.com/api/ops/content/articles", {
    headers: { authorization: "Bearer secret-key" },
  }),
  env: { CONTENT_API_KEY: "secret-key" },
  data: {},
  next: () => new Response("ok"),
});
assert.equal(apiAuthorized.status, 200);

const withExternal = await normalizeArticleInput({
  external_id: "daily-1",
  issue_date: "2026-03-30",
  title_zh: "外部ID",
});
assert.equal(withExternal.id, "gpt:daily-1");

console.log("Pages Functions tests passed");
