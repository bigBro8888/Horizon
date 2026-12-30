"use strict";

const dashboardState = {
  range: 7,
  stats: null,
  authenticated: false,
  articles: [],
  selectedId: "",
  panel: "content",
};

const PANEL_TITLES = {
  content: "内容管理",
  analytics: "流量概览",
  advertising: "广告管理",
};

function $(id) {
  return document.getElementById(id);
}

function formatNumber(value) {
  return new Intl.NumberFormat("zh-CN").format(Number(value) || 0);
}

function todayStr() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function showNotice(message, isError = false) {
  const notice = $("notice");
  notice.textContent = message;
  notice.className = `notice${isError ? " error" : ""}`;
  notice.hidden = false;
  window.clearTimeout(showNotice.timer);
  showNotice.timer = window.setTimeout(() => {
    notice.hidden = true;
  }, 5000);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    redirect: "manual",
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {}),
    },
  });

  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    const error = new Error("后台接口被 Cloudflare Access 拦截，请停用 Access 或改用 /ops 路径");
    error.status = 401;
    error.loginRequired = true;
    throw error;
  }

  const contentType = response.headers.get("content-type") || "";
  let payload = {};
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch (_) {
      payload = {};
    }
  } else {
    const error = new Error("后台接口返回异常，请确认 Pages Functions 已部署");
    error.status = response.status || 502;
    error.loginRequired = true;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(payload.error || `请求失败（${response.status}）`);
    error.status = response.status;
    error.loginRequired = Boolean(payload.login_required);
    throw error;
  }
  return payload;
}

function setAuthUi(authenticated, identity = {}) {
  dashboardState.authenticated = authenticated;
  $("loginGate").hidden = authenticated;
  $("adminShell").hidden = !authenticated;
  if (!authenticated) return;
  $("accountEmail").textContent =
    identity.email || identity.label || "password-admin";
  $("accountVia").textContent =
    identity.via === "access" ? "Cloudflare Access" : "密码登录";
}

function switchPanel(panel) {
  dashboardState.panel = panel;
  ["content", "analytics", "advertising"].forEach((name) => {
    const el = $(`${name}Panel`);
    if (el) el.classList.toggle("active", name === panel);
  });
  $("pageTitle").textContent = PANEL_TITLES[panel] || panel;
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.panel === panel);
  });
  if (panel === "analytics") loadStats();
  if (panel === "advertising") loadAds();
  if (panel === "content") loadArticles();
}

function buildDays(startDay, count) {
  const [year, month, day] = startDay.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return Array.from({ length: count }, (_, index) => {
    const current = new Date(date);
    current.setUTCDate(current.getUTCDate() + index);
    return current.toISOString().slice(0, 10);
  });
}

function renderChart(stats) {
  const chart = $("trafficChart");
  chart.replaceChildren();
  const values = new Map((stats.daily || []).map((item) => [item.day, item]));
  const days = buildDays(stats.start_day, stats.range);
  const maxValue = Math.max(
    1,
    ...days.map((day) => Number(values.get(day)?.pageviews || 0))
  );

  for (const day of days) {
    const item = values.get(day) || { pageviews: 0, visitors: 0 };
    const column = document.createElement("div");
    column.className = "chart-column";
    column.title = `${day}：${item.pageviews} PV / ${item.visitors} UV`;

    const bars = document.createElement("div");
    bars.className = "chart-bars";
    const pv = document.createElement("span");
    pv.className = "chart-bar";
    pv.style.height = `${Math.max(3, (Number(item.pageviews) / maxValue) * 100)}%`;
    const uv = document.createElement("span");
    uv.className = "chart-bar visitors";
    uv.style.height = `${Math.max(3, (Number(item.visitors) / maxValue) * 100)}%`;
    bars.append(pv, uv);

    const label = document.createElement("small");
    label.textContent = day.slice(5).replace("-", "/");
    column.append(bars, label);
    chart.appendChild(column);
  }
}

function renderRankList(containerId, rows, labelKey) {
  const container = $(containerId);
  container.replaceChildren();
  if (!rows?.length) {
    const empty = document.createElement("div");
    empty.className = "empty-row";
    empty.textContent = "暂无数据";
    container.appendChild(empty);
    return;
  }

  rows.forEach((item) => {
    const row = document.createElement("div");
    row.className = "rank-row";
    const label = document.createElement("span");
    label.textContent = item[labelKey];
    label.title = item[labelKey];
    const value = document.createElement("strong");
    value.textContent = formatNumber(item.pageviews);
    row.append(label, value);
    container.appendChild(row);
  });
}

function renderStats(stats) {
  dashboardState.stats = stats;
  $("accountEmail").textContent = stats.email || "password-admin";
  $("accountVia").textContent =
    stats.via === "access" ? "Cloudflare Access" : "密码登录";
  $("pageviews").textContent = formatNumber(stats.pageviews);
  $("visitors").textContent = formatNumber(stats.visitors);
  $("pagesPerVisitor").textContent = stats.visitors
    ? (stats.pageviews / stats.visitors).toFixed(2)
    : "0.00";
  $("rangeLabel").textContent =
    stats.range === 1 ? "今日" : `近 ${stats.range} 天`;
  renderChart(stats);
  renderRankList("topPages", stats.top_pages, "path");
  renderRankList("topReferrers", stats.top_referrers, "referrer");
}

async function loadStats(range = dashboardState.range) {
  dashboardState.range = range;
  try {
    const stats = await api(`/api/ops/stats?range=${range}`);
    setAuthUi(true, stats);
    renderStats(stats);
  } catch (error) {
    if (error.status === 401 || error.loginRequired) {
      setAuthUi(false);
      return;
    }
    showNotice(error.message, true);
  }
}

function fillAdsForm(payload) {
  const ads = payload.ads || {};
  $("adsEnabled").checked = Boolean(ads.enabled);
  $("publisherId").value = ads.publisher_id || "";
  $("homeFeedSlot").value = ads.home_feed_slot || "";
  $("articleInlineSlot").value = ads.article_inline_slot || "";
  $("articleEndSlot").value = ads.article_end_slot || "";
  $("accountEmail").textContent = payload.email || $("accountEmail").textContent;
  $("adsUpdated").textContent = payload.updated_at
    ? `最近更新：${new Date(payload.updated_at).toLocaleString("zh-CN")} · ${payload.updated_by || ""}`
    : "";
}

async function loadAds() {
  try {
    fillAdsForm(await api("/api/ops/ads"));
  } catch (error) {
    if (error.status === 401 || error.loginRequired) {
      setAuthUi(false);
      return;
    }
    showNotice(error.message, true);
  }
}

async function saveAds(event) {
  event.preventDefault();
  const button = $("saveAds");
  button.disabled = true;
  button.textContent = "正在保存…";
  try {
    const payload = await api("/api/ops/ads", {
      method: "PUT",
      body: JSON.stringify({
        enabled: $("adsEnabled").checked,
        publisher_id: $("publisherId").value,
        home_feed_slot: $("homeFeedSlot").value,
        article_inline_slot: $("articleInlineSlot").value,
        article_end_slot: $("articleEndSlot").value,
      }),
    });
    fillAdsForm(payload);
    showNotice("广告设置已保存，前台将在下次访问时使用新配置。");
  } catch (error) {
    if (error.status === 401 || error.loginRequired) {
      setAuthUi(false);
      return;
    }
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "保存广告设置";
  }
}

function pickLang(value, lang) {
  if (!value) return "";
  if (typeof value === "string") return value;
  return value[lang] || "";
}

function resetArticleForm() {
  dashboardState.selectedId = "";
  $("editorTitle").textContent = "新建文章";
  $("articleId").value = "";
  $("articleIssueDate").value = todayStr();
  $("articleRank").value = "1";
  $("articleSource").value = "manual";
  $("articleAuthor").value = "";
  $("articleUrl").value = "";
  $("articleImageUrl").value = "";
  $("articleSlug").value = "";
  $("articleTags").value = "";
  $("articleTitleZh").value = "";
  $("articleTitleEn").value = "";
  $("articleSummaryZh").value = "";
  $("articleSummaryEn").value = "";
  $("articleBodyZh").value = "";
  $("articleBodyEn").value = "";
  $("articleBackgroundZh").value = "";
  $("articleBackgroundEn").value = "";
  $("articleDiscussionZh").value = "";
  $("articleDiscussionEn").value = "";
  $("articleSources").value = "[]";
  $("deleteArticleButton").hidden = true;
  $("unpublishArticleButton").hidden = true;
  document.querySelectorAll(".article-row").forEach((row) => {
    row.classList.remove("active");
  });
}

function fillArticleForm(article) {
  dashboardState.selectedId = article.id || "";
  $("editorTitle").textContent = article.id ? "编辑文章" : "新建文章";
  $("articleId").value = article.id || "";
  $("articleIssueDate").value = article.issue_date || todayStr();
  $("articleRank").value = article.rank || 1;
  $("articleSource").value = article.source || "manual";
  $("articleAuthor").value = article.author || "";
  $("articleUrl").value = article.url || "";
  $("articleImageUrl").value = article.image_url || article.image_path || "";
  $("articleSlug").value = article.slug || "";
  $("articleTags").value = (article.tags || []).join(", ");
  $("articleTitleZh").value = pickLang(article.title, "zh");
  $("articleTitleEn").value = pickLang(article.title, "en");
  $("articleSummaryZh").value = pickLang(article.summary, "zh");
  $("articleSummaryEn").value = pickLang(article.summary, "en");
  $("articleBodyZh").value = pickLang(article.body, "zh");
  $("articleBodyEn").value = pickLang(article.body, "en");
  $("articleBackgroundZh").value = pickLang(article.background, "zh");
  $("articleBackgroundEn").value = pickLang(article.background, "en");
  $("articleDiscussionZh").value = pickLang(article.discussion, "zh");
  $("articleDiscussionEn").value = pickLang(article.discussion, "en");
  $("articleSources").value = JSON.stringify(article.sources || [], null, 2);
  $("deleteArticleButton").hidden = !article.id;
  $("unpublishArticleButton").hidden = article.status !== "published";
  document.querySelectorAll(".article-row").forEach((row) => {
    row.classList.toggle("active", row.dataset.id === article.id);
  });
}

function renderArticleList(articles) {
  const list = $("articleList");
  list.replaceChildren();
  $("contentListMeta").textContent = articles.length
    ? `共 ${articles.length} 篇`
    : "暂无文章";

  if (!articles.length) {
    const empty = document.createElement("div");
    empty.className = "empty-row";
    empty.textContent = "还没有内容。可以新建，或先导入静态历史。";
    list.appendChild(empty);
    return;
  }

  articles.forEach((article) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "article-row";
    button.dataset.id = article.id;
    if (article.id === dashboardState.selectedId) button.classList.add("active");

    const title =
      pickLang(article.title, "zh") ||
      pickLang(article.title, "en") ||
      article.slug ||
      article.id;
    const top = document.createElement("div");
    top.className = "article-row-top";
    const strong = document.createElement("strong");
    strong.textContent = title;
    const pill = document.createElement("span");
    pill.className = `status-pill ${article.status === "published" ? "published" : "draft"}`;
    pill.textContent = article.status === "published" ? "已发布" : "草稿";
    top.append(strong, pill);

    const meta = document.createElement("small");
    meta.textContent = `${article.issue_date || "无日期"} · #${article.rank || 1} · ${article.source || "manual"}`;

    button.append(top, meta);
    button.addEventListener("click", () => fillArticleForm(article));
    list.appendChild(button);
  });
}

async function loadArticles() {
  const params = new URLSearchParams();
  const status = $("contentStatusFilter").value;
  const date = $("contentDateFilter").value;
  const query = $("contentQuery").value.trim();
  if (status) params.set("status", status);
  if (date) params.set("issue_date", date);
  if (query) params.set("q", query);
  params.set("limit", "200");

  try {
    const payload = await api(`/api/ops/content/articles?${params.toString()}`);
    dashboardState.articles = payload.articles || [];
    if (payload.email) {
      setAuthUi(true, payload);
    }
    renderArticleList(dashboardState.articles);
    if (dashboardState.selectedId) {
      const selected = dashboardState.articles.find(
        (item) => item.id === dashboardState.selectedId
      );
      if (selected) fillArticleForm(selected);
    }
  } catch (error) {
    if (error.status === 401 || error.loginRequired) {
      setAuthUi(false);
      return;
    }
    showNotice(error.message, true);
  }
}

function readArticleForm(status) {
  let sources = [];
  const rawSources = $("articleSources").value.trim() || "[]";
  try {
    sources = JSON.parse(rawSources);
    if (!Array.isArray(sources)) throw new Error("sources 必须是数组");
  } catch (_) {
    throw new Error("参考来源 JSON 格式无效");
  }

  const payload = {
    issue_date: $("articleIssueDate").value,
    rank: Number($("articleRank").value) || 1,
    source: $("articleSource").value.trim() || "manual",
    author: $("articleAuthor").value.trim(),
    url: $("articleUrl").value.trim(),
    image_url: $("articleImageUrl").value.trim(),
    slug: $("articleSlug").value.trim(),
    tags: $("articleTags").value,
    title_zh: $("articleTitleZh").value.trim(),
    title_en: $("articleTitleEn").value.trim(),
    summary_zh: $("articleSummaryZh").value.trim(),
    summary_en: $("articleSummaryEn").value.trim(),
    body_zh: $("articleBodyZh").value.trim(),
    body_en: $("articleBodyEn").value.trim(),
    background_zh: $("articleBackgroundZh").value.trim(),
    background_en: $("articleBackgroundEn").value.trim(),
    discussion_zh: $("articleDiscussionZh").value.trim(),
    discussion_en: $("articleDiscussionEn").value.trim(),
    sources,
    status,
  };
  const id = $("articleId").value.trim();
  if (id) payload.id = id;
  return payload;
}

async function saveArticle(status) {
  let payload;
  try {
    payload = readArticleForm(status);
  } catch (error) {
    showNotice(error.message, true);
    return;
  }

  const isUpdate = Boolean(payload.id);
  try {
    const result = await api(
      isUpdate
        ? `/api/ops/content/articles/${encodeURIComponent(payload.id)}`
        : "/api/ops/content/articles",
      {
        method: isUpdate ? "PUT" : "POST",
        body: JSON.stringify(payload),
      }
    );
    fillArticleForm(result.article);
    showNotice(status === "published" ? "已保存并发布" : "草稿已保存");
    await loadArticles();
  } catch (error) {
    if (error.status === 401 || error.loginRequired) {
      setAuthUi(false);
      return;
    }
    showNotice(error.message, true);
  }
}

async function publishToggle(status) {
  const id = $("articleId").value.trim();
  if (!id) {
    await saveArticle(status);
    return;
  }
  try {
    const result = await api(
      `/api/ops/content/articles/${encodeURIComponent(id)}/publish`,
      {
        method: "POST",
        body: JSON.stringify({ status }),
      }
    );
    fillArticleForm(result.article);
    showNotice(status === "published" ? "已发布" : "已下架为草稿");
    await loadArticles();
  } catch (error) {
    if (error.status === 401 || error.loginRequired) {
      setAuthUi(false);
      return;
    }
    showNotice(error.message, true);
  }
}

async function deleteArticle() {
  const id = $("articleId").value.trim();
  if (!id) return;
  if (!window.confirm("确定删除这篇文章？此操作不可恢复。")) return;
  try {
    await api(`/api/ops/content/articles/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    showNotice("文章已删除");
    resetArticleForm();
    await loadArticles();
  } catch (error) {
    if (error.status === 401 || error.loginRequired) {
      setAuthUi(false);
      return;
    }
    showNotice(error.message, true);
  }
}

async function importStatic() {
  const button = $("importStaticButton");
  if (!window.confirm("将从线上静态 /data/issues 导入历史文章到 D1（按 id upsert）。继续？")) {
    return;
  }
  button.disabled = true;
  button.textContent = "导入中…";
  try {
    const result = await api("/api/ops/content/import-static", {
      method: "POST",
      body: JSON.stringify({ max_issues: 120 }),
    });
    showNotice(`导入完成：${result.imported || 0} 篇，跳过 ${result.skipped || 0}`);
    await loadArticles();
  } catch (error) {
    if (error.status === 401 || error.loginRequired) {
      setAuthUi(false);
      return;
    }
    showNotice(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "导入静态历史";
  }
}

async function handleLogin(event) {
  event.preventDefault();
  const button = $("loginButton");
  const errorBox = $("loginError");
  button.disabled = true;
  button.textContent = "正在登录…";
  errorBox.hidden = true;
  try {
    await api("/api/ops/login", {
      method: "POST",
      body: JSON.stringify({ password: $("loginPassword").value }),
    });
    $("loginPassword").value = "";
    setAuthUi(true);
    switchPanel(dashboardState.panel || "content");
  } catch (error) {
    errorBox.textContent = error.message || "登录失败";
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "登录";
  }
}

async function handleLogout() {
  try {
    await api("/api/ops/logout", { method: "POST", body: "{}" });
  } catch (_) {
    /* Ignore logout network errors and still clear local UI. */
  }
  setAuthUi(false);
}

async function bootstrap() {
  setAuthUi(false);
  resetArticleForm();
  try {
    const session = await api("/api/ops/session");
    if (!session?.authenticated && !session?.email) {
      throw Object.assign(new Error("未登录"), {
        status: 401,
        loginRequired: true,
      });
    }
    setAuthUi(true, session);
    switchPanel("content");
  } catch (error) {
    setAuthUi(false);
    if (error.status && error.status !== 401) {
      $("loginError").textContent = error.message;
      $("loginError").hidden = false;
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  setAuthUi(false);
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => switchPanel(button.dataset.panel));
  });
  document.querySelectorAll("[data-range]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-range]").forEach((item) => {
        item.classList.toggle("active", item === button);
      });
      loadStats(Number(button.dataset.range));
    });
  });
  $("adsForm")?.addEventListener("submit", saveAds);
  $("loginForm")?.addEventListener("submit", handleLogin);
  $("logoutButton")?.addEventListener("click", handleLogout);
  $("newArticleButton")?.addEventListener("click", resetArticleForm);
  $("refreshContentButton")?.addEventListener("click", loadArticles);
  $("importStaticButton")?.addEventListener("click", importStatic);
  $("contentStatusFilter")?.addEventListener("change", loadArticles);
  $("contentDateFilter")?.addEventListener("change", loadArticles);
  $("contentQuery")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      loadArticles();
    }
  });
  $("saveDraftButton")?.addEventListener("click", () => saveArticle("draft"));
  $("articleForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveArticle("published");
  });
  $("unpublishArticleButton")?.addEventListener("click", () =>
    publishToggle("draft")
  );
  $("deleteArticleButton")?.addEventListener("click", deleteArticle);
  bootstrap();
});
