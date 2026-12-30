# 本地 GPT / 自动化推送内容 API

日常不再调用阿里千问。本地用 GPT（或任何脚本）通过 HTTP API 把新闻推到线上即可。

| 项 | 值 |
|----|-----|
| Base URL | `https://nowainews.com` |
| 鉴权 | `Authorization: Bearer <CONTENT_API_KEY>` 或 `X-API-Key: <CONTENT_API_KEY>` |
| Secret 名 | Cloudflare Pages → `CONTENT_API_KEY` |

## 1. 配置 API Key（只需一次）

在 Cloudflare：

```text
Workers & Pages → horizon → Settings → Variables and Secrets
→ Add → Encrypt → CONTENT_API_KEY = 一串足够长的随机密码
```

或用 Wrangler：

```bash
npx wrangler pages secret put CONTENT_API_KEY --project-name=horizon
```

设置后**重新部署一次** Pages。  
同时确认 D1 已执行 `migrations/0002_content.sql`（有 `articles` 表）。

---

## 2. 推送单篇（推荐给 GPT 每天调用）

```http
POST /api/push
Authorization: Bearer YOUR_CONTENT_API_KEY
Content-Type: application/json
```

### 最小可用 JSON

```json
{
  "issue_date": "2026-03-30",
  "title_zh": "示例：某模型发布新版本",
  "title_en": "Example: Model ships a new release",
  "summary_zh": "一句话摘要",
  "body_zh": "正文，支持纯文本或简单 Markdown。",
  "url": "https://example.com/original",
  "tags": ["AI", "release"],
  "status": "published"
}
```

不写 `status` 时**默认 published**，首页马上可见。

### 完整字段

| 字段 | 必填 | 说明 |
|------|------|------|
| `issue_date` | 是 | `YYYY-MM-DD`，期次日期 |
| `title_zh` / `title_en` | 至少一个 | 标题 |
| `summary_zh` / `summary_en` | 否 | 摘要 |
| `body_zh` / `body_en` | 否 | 正文；空则用摘要 |
| `background_*` / `discussion_*` | 否 | 背景 / 讨论 |
| `url` | 否 | 原文链接 |
| `image_url` | 否 | 配图 URL 或 `media/xxx.jpg` |
| `tags` | 否 | 字符串数组，或逗号分隔字符串 |
| `sources` | 否 | `[{"url":"...","title":"..."}]` |
| `source` | 否 | 来源名，默认 `manual` |
| `author` | 否 | 作者 |
| `rank` | 否 | 排序，默认 1 |
| `score` | 否 | 0–10 |
| `slug` | 否 | 空则自动生成 |
| `external_id` | 建议 | 你方唯一 ID；会变成 `gpt:<external_id>`，重复推送会**更新**而非新建 |
| `id` | 否 | 直接指定文章主键 |
| `status` | 否 | `published`（默认）或 `draft` |

### 成功响应

```json
{
  "ok": true,
  "created": true,
  "article": {
    "id": "gpt:daily-2026-03-30-01",
    "slug": "2026-03-30-01-...",
    "path": "/article/...",
    "status": "published",
    "title": { "zh": "...", "en": "..." }
  }
}
```

`created: false` 表示按 `id` / `external_id` / `slug` 命中已有文章并更新。

### curl 示例

```bash
curl -X POST "https://nowainews.com/api/push" \
  -H "Authorization: Bearer YOUR_CONTENT_API_KEY" \
  -H "Content-Type: application/json" \
  -d "{
    \"external_id\": \"daily-2026-03-30-01\",
    \"issue_date\": \"2026-03-30\",
    \"title_zh\": \"本地 GPT 推送测试\",
    \"title_en\": \"Local GPT push test\",
    \"summary_zh\": \"这是摘要\",
    \"body_zh\": \"这是正文\",
    \"tags\": [\"test\"],
    \"status\": \"published\"
  }"
```

### Python 示例（本地 GPT / 脚本）

```python
import os
import requests
from datetime import date

API = "https://nowainews.com/api/push"
KEY = os.environ["CONTENT_API_KEY"]  # 本地环境变量，不要写进代码仓库

payload = {
    "external_id": f"daily-{date.today().isoformat()}-01",
    "issue_date": date.today().isoformat(),
    "title_zh": "今日要闻标题",
    "title_en": "Today's headline",
    "summary_zh": "摘要",
    "body_zh": "正文……",
    "url": "https://example.com/story",
    "tags": ["AI"],
    "status": "published",
}

r = requests.post(
    API,
    headers={"Authorization": f"Bearer {KEY}"},
    json=payload,
    timeout=60,
)
r.raise_for_status()
print(r.json())
```

---

## 3. 批量推送（一天多篇）

```http
POST /api/push/batch
Authorization: Bearer YOUR_CONTENT_API_KEY
Content-Type: application/json
```

```json
{
  "articles": [
    {
      "external_id": "daily-2026-03-30-01",
      "issue_date": "2026-03-30",
      "title_zh": "第一条",
      "body_zh": "……",
      "rank": 1
    },
    {
      "external_id": "daily-2026-03-30-02",
      "issue_date": "2026-03-30",
      "title_zh": "第二条",
      "body_zh": "……",
      "rank": 2
    }
  ]
}
```

单次最多 **50** 篇；每篇默认 `published`。

---

## 4. 探活

```http
GET /api/push
```

返回服务说明（无需 Key）。

公开读接口（访客首页用，无需 Key）：

- `GET /api/content/feed`
- `GET /api/content/article?slug=...`

---

## 5. 给本地 GPT 的系统提示（可直接贴）

```text
你负责把整理好的科技新闻推送到 Now AI News。
调用：
POST https://nowainews.com/api/push
Header: Authorization: Bearer <CONTENT_API_KEY>
Header: Content-Type: application/json

每天对每条新闻发一次请求。JSON 字段至少包含：
issue_date（今天 YYYY-MM-DD）、title_zh、summary_zh、body_zh。
建议带 external_id（稳定唯一，例如 daily-日期-序号），方便重复推送时更新。
status 用 published。
成功时响应 ok=true。失败时根据 error 字段修正后重试。
不要把 API Key 写进文章内容。
```

---

## 6. 云端调用（悠悠不依赖本机、不在聊天发密钥）

推荐走 **GitHub Actions 桥接**：密钥只存在 GitHub Secrets，工作流只转发新闻 JSON，不改网站代码。

### 一次性配置（仓库管理员）

1. GitHub → `bigBro8888/Horizon` → Settings → Secrets → Actions  
   - `CONTENT_API_KEY`：与 Cloudflare Pages 同名 Secret **相同值**  
   - 可选 `NOWAI_PUSH_URL`：默认 `https://nowainews.com`
2. 工作流文件：`.github/workflows/publish-content.yml`

### 方式 A：`workflow_dispatch`（Actions 网页或 `gh`）

```bash
gh workflow run "Publish Content via API" \
  --repo bigBro8888/Horizon \
  -f mode=single \
  -f payload_json='{"external_id":"daily-2026-03-30-01","issue_date":"2026-03-30","title_zh":"标题","title_en":"Title","summary_zh":"摘要","body_zh":"正文","status":"published"}'
```

批量：

```bash
gh workflow run "Publish Content via API" \
  --repo bigBro8888/Horizon \
  -f mode=batch \
  -f payload_json='{"articles":[{"external_id":"a1","issue_date":"2026-03-30","title_zh":"一","body_zh":"..."},{"external_id":"a2","issue_date":"2026-03-30","title_zh":"二","body_zh":"..."}]}'
```

### 方式 B：`repository_dispatch`（给悠悠 / 自动化，只传 JSON）

悠悠持有 **仅含 `actions:write` 的 GitHub PAT**（存在其工具配置里，不要发到聊天）：

```bash
curl -X POST https://api.github.com/repos/bigBro8888/Horizon/dispatches \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer <GITHUB_PAT>" \
  -d '{
    "event_type": "publish-content",
    "client_payload": {
      "mode": "single",
      "payload": {
        "external_id": "daily-2026-03-30-01",
        "issue_date": "2026-03-30",
        "title_zh": "标题",
        "title_en": "Title",
        "summary_zh": "摘要",
        "body_zh": "正文",
        "status": "published"
      }
    }
  }'
```

要点：

- 聊天 / payload 里 **只出现新闻 JSON**，不出现 `CONTENT_API_KEY`
- Actions 用仓库 Secret 调 `https://nowainews.com/api/push`
- 网站代码不会因此被修改或重新部署

## 7. 常见错误

| HTTP | 含义 |
|------|------|
| 401 | Key 错误或没带 |
| 400 | 缺 `issue_date` / 标题等 |
| 409 | slug 冲突 |
| 503 | 未配置 `CONTENT_API_KEY`，或 D1 / `articles` 表未就绪 |

后台网页仍可用：https://nowainews.com/ops/ （密码登录，人工改稿）。  
同一套 D1 数据；API 与网页后台互通。
