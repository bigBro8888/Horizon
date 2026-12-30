# Now AI News 交接手册

面向下一个接手开发 / 运维的人：读完本文应能本地跑起来、改代码、发到线上。

| 项目 | 值 |
|------|-----|
| 品牌 | Now AI News / 今日科技前沿 |
| 线上站点 | https://nowainews.com |
| 运营后台 | https://nowainews.com/ops/ |
| 代码仓库（部署用） | https://github.com/bigBro8888/Horizon |
| 生产分支 | `main` |
| Cloudflare Pages 项目 | `horizon` |
| 时区 | Asia/Shanghai |

上游开源项目是 [Thysrael/Horizon](https://github.com/Thysrael/Horizon)。本仓库的部署远端请用 **`bigbro`**（`bigBro8888/Horizon`），不要推到上游 `origin`。

---

## 1. 架构一句话

```text
运营在 /ops 录入并发布文章 → 写入 Cloudflare D1
→ 首页读 /api/content/feed（优先）并合并历史 /data/feed.json
→ 访客看静态壳 + D1 内容；/ops 与 /api/* 走 Pages Functions + D1
```

- **不需要自建服务器**（腾讯云 Windows 方案见 `deploy/DEPLOY.md`，当前线上未采用）。
- **日常内容不再走大模型定时任务**；GitHub Actions `daily-summary.yml` 已去掉 cron，仅保留手动 `workflow_dispatch` 作紧急回退。
- 新稿权威数据在 **D1 `articles` 表**；`public/data/feed.json` 与静态文章页是历史兜底。

---

## 2. 仓库与目录

```text
src/                  Python：抓取、AI 改写、导出、本地 FastAPI（备用）
src/web/static/       前端源码（改完需同步到 public/ 或跑导出）
src/web/static_export.py   生成 public/（含 feed.json、文章 HTML、ads.txt）
functions/            Cloudflare Pages Functions（track / ads / ops / content）
migrations/           D1 SQL（0001 流量广告，0002 内容）
data/issues/          历史期次 JSON（导入源 / AI 回退产物）
data/media/           配图
data/config.github.json  Actions 用配置（手动回退时用）
public/               Cloudflare 实际发布目录（不要当唯一源码）
.github/workflows/daily-summary.yml  手动 AI 回退（无定时）
deploy/               部署与交接文档
```

常用远端：

```bash
git remote -v
# bigbro  → https://github.com/bigBro8888/Horizon.git   ← 部署推送
# origin  → 上游 Thysrael/Horizon（一般不要 push）
```

推送示例：

```bash
git push bigbro main
```

本机若走本地代理失败，可临时：

```powershell
$env:HTTP_PROXY=''; $env:HTTPS_PROXY=''; $env:ALL_PROXY=''
git -c http.proxy= -c https.proxy= push bigbro main
```

---

## 3. 本地开发（快速上手）

### 3.1 环境

- Python ≥ 3.11
- [uv](https://github.com/astral-sh/uv)
- Node.js（测 Pages Functions 时需要）

```powershell
cd <项目根目录>
uv sync
copy .env.example .env
# 编辑 .env：本地 FastAPI 后台还需 ADMIN_PASSWORD；线上内容推送不依赖 DashScope
```

### 3.2 本地预览网站（两种）

**A. 静态站（接近线上壳）**

```powershell
uv run python -m src.web.static_export
# 用任意静态服务器打开 public/；内容 API 需 Cloudflare / wrangler pages dev
```

**B. FastAPI 动态站（开发后台 / 本地 API）**

```powershell
uv run horizon-web
# 或 .\start-web.ps1
```

说明：线上 Cloudflare **不用** `/admin` FastAPI 后台；线上运营后台是 `/ops`（内容 + 流量 + 广告）。

### 3.3 内容发布（生产路径）

1. 打开 https://nowainews.com/ops/ 登录
2. 「内容管理」→ 新建 / 编辑 → 保存草稿或保存并发布
3. 可选：「导入静态历史」把现有 `public/data/issues` 写入 D1

### 3.4 手动 AI 回退（非日常）

```powershell
copy data\config.github.json data\config.json
# 需 DASHSCOPE_API_KEY
uv run horizon --hours 24
uv run python -m src.web.static_export
```

或 GitHub → Actions → Generate Daily News → Run workflow。

### 3.5 前端改动约定

改 `src/web/static/*` 后：

1. 同步到 `public/static/`（导出命令也会复制）。
2. 首页是 `public/index.html`，由 `static_export` 从 `src/web/static/index.html` 写出。
3. `admin-dashboard.*` 同步到 `public/ops/index.html` + `public/static/`。
4. 资源版本号（`?v=`）有变更时记得一起改。

### 3.6 测试

```powershell
node tests/test_pages_functions.mjs
uv run pytest
```

---

## 4. 线上部署（Cloudflare Pages）— 当前生产路径

详细步骤见 [`CLOUDFLARE_PAGES.md`](./CLOUDFLARE_PAGES.md)。

### 4.1 GitHub

仓库：`bigBro8888/Horizon`，分支 `main`。

**Actions Secrets**（仅手动 AI 回退需要）：

| Secret | 用途 |
|--------|------|
| `DASHSCOPE_API_KEY` | 通义千问，仅 workflow_dispatch 回退时用 |
| `LWN_KEY` | 可选 |

工作流：`.github/workflows/daily-summary.yml` — **无定时 cron**，仅 `workflow_dispatch`。

### 4.2 Cloudflare Pages

| 项 | 值 |
|----|-----|
| Project | `horizon` |
| Git 仓库 | `bigBro8888/Horizon` |
| Production branch | `main` |
| Build command | 空或 `exit 0` |
| Build output directory | `public` |
| 自定义域 | `nowainews.com` |

### 4.3 D1 + Secrets

| 项 | 值 |
|----|-----|
| D1 库名 | `nowai-admin` |
| Binding | `NOWAI_DB` → `nowai-admin` |
| 迁移 SQL | `migrations/0001_admin.sql`、`migrations/0002_content.sql` |
| Secret | `ANALYTICS_SALT` |
| Secret | `ADMIN_PASSWORD` |
| Secret | `CONTENT_API_KEY`（本地 GPT / 脚本推送 `POST /api/push`） |

新环境或升级内容功能后：在 D1 Console 执行 `0002_content.sql`，或：

```bash
npx wrangler d1 migrations apply nowai-admin --remote
```

绑定或 Secret 变更后：**重新部署一次** Pages 才生效。

后台：https://nowainews.com/ops/  
内容 API：`/api/ops/content/*`（需登录）  
机器推送：`POST /api/push`、`POST /api/push/batch`（Bearer `CONTENT_API_KEY`，见 [`CONTENT_PUSH_API.md`](./CONTENT_PUSH_API.md)）  
公开 feed：`/api/content/feed`、`/api/content/article?slug=`

不要给 `/ops*`、`/api/ops*` 再挂 Cloudflare Access。

### 4.4 广告

- 前台：`site-runtime.js` 读 `/api/ads`
- 后台 `/ops` → 广告管理
- `ads.txt` 由 `static_export` 写出

---

## 5. 关键路径速查

| 路径 | 说明 |
|------|------|
| `/` | 首页（优先 `/api/content/feed`，合并静态 `feed.json`） |
| `/article/<slug>/` | 历史静态中文文章 |
| `/en/article/<slug>/` | 历史静态英文文章 |
| `/ops/` | 运营后台（内容 / 流量 / 广告） |
| `/api/content/feed` | 已发布文章列表 |
| `/api/content/article` | 单篇全文 |
| `/api/track` | 匿名 PV/UV |
| `/api/ads` | 公开广告配置 |
| `/api/ops/*` | 后台 API |
| `/admin/` | 跳转到 `/ops/` |

---

## 6. 日常运维

### 今天新闻没出现在首页

1. `/ops` → 内容管理：确认文章状态为「已发布」、期次日期正确。
2. 打开 `/api/content/feed` 看是否包含该篇。
3. 浏览器强刷；feed API 有约 30s 短缓存。
4. 若只改了静态 `issues` 未导入 D1：在后台点「导入静态历史」或重新发布。

### 改站点标题 / 样式 / SEO

改 `src/web/static/` → 同步 `public/` → push `bigbro main`。

### 改后台 Functions / 内容 API

改 `functions/` → push → 等 Pages 部署。

### 紧急用 AI 再生成一期

Actions → Generate Daily News → Run workflow，或本地 `horizon` + `static_export` 后 push；再在 `/ops` 导入静态或继续只用静态兜底。

---

## 7. 安全与机密（交接必做）

**不要提交到 Git：**

- `.env`、真实 `wrangler.toml`（含 database_id）、API Key、Cookie、私钥

**生产建议：**

1. Cloudflare Secret 设置独立的 `ADMIN_PASSWORD`。
2. `ANALYTICS_SALT` 固定保存好。
3. `DASHSCOPE_API_KEY` 仅放 GitHub Secrets（日常可不续费，仅回退用）。
4. 确认 Zero Trust 未误伤整站或 `/ops`。

---

## 8. 新环境从零搭一遍（检查表）

1. [ ] Fork/使用 `bigBro8888/Horizon`，本地 `git remote add bigbro ...`
2. [ ] Cloudflare Pages：连仓库，`public` 输出，绑域名
3. [ ] 创建 D1 `nowai-admin`，执行 `0001_admin.sql` + `0002_content.sql`
4. [ ] Pages Binding：`NOWAI_DB`
5. [ ] Secrets：`ANALYTICS_SALT`、`ADMIN_PASSWORD`，再部署
6. [ ] `/ops` 登录 → 内容管理试发一篇 → 首页可见
7. [ ] （可选）导入静态历史
8. [ ] 检查 https://nowainews.com/ads.txt
9. [ ] 确认 Actions 无定时 cron；停用旧 Access

---

## 9. 相关文档索引

| 文档 | 内容 |
|------|------|
| [`CLOUDFLARE_PAGES.md`](./CLOUDFLARE_PAGES.md) | Pages / D1 / 后台 / 广告 / 内容细则 |
| [`CONTENT_PUSH_API.md`](./CONTENT_PUSH_API.md) | 本地 GPT / 脚本推送内容 API |
| [`DEPLOY.md`](./DEPLOY.md) | Windows 服务器 + FastAPI（备用，非当前生产） |
| 根目录 `README_zh.md` | 上游 Horizon 通用说明（品牌与部署以本文为准） |
| `.env.example` | 环境变量模板 |
| `wrangler.toml.example` | D1 binding 示例 |

---

## 10. 已知坑（踩过）

1. **首页优先 D1**：只更新静态 `issues` 却不导入/发布，新稿不会进 CMS feed。
2. **Cloudflare Access 挡后台**：应关掉 Access，用 `/ops` 密码。
3. **CSS `display` 覆盖 `[hidden]`**：需 `[hidden]{display:none!important}`。
4. **未跑 `0002_content.sql`**：内容 API 会 503。
5. **本机 git 代理 7890**：推送失败时清代理。
6. **推错远端**：生产只推 `bigbro`。

---

## 11. 联系与账号归属（请接手人自行补全）

| 项 | 填写 |
|----|------|
| GitHub 仓库管理员 | |
| Cloudflare 账号邮箱 | |
| 域名注册商 / DNS | 当前指向 Cloudflare |
| 通义 / DashScope 控制台 | （可选，仅 AI 回退） |
| Google AdSense | |
| 百度联盟（若启用） | |

文档版本：与仓库 `main` 同步维护。大改架构时请先改本文再改代码。
