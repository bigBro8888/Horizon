# Cloudflare Pages 免费部署说明

> 完整交接（本地开发、推送远端、排障、检查表）见 **[HANDOFF.md](./HANDOFF.md)**。

这个项目在 Cloudflare 免费部署时使用静态站 + Pages Functions 方案：

```text
/ops 内容管理发布文章 → 写入 D1
→ 首页读 /api/content/feed（合并历史静态 feed.json）
→ Cloudflare Pages 部署 public 壳 + Functions
```

不需要购买服务器。日常内容由 `/ops` 推送；GitHub Actions 大模型定时任务已停用（仅保留手动回退）。

## 1. GitHub Secrets（仅 AI 手动回退需要）

进入 GitHub 仓库：

```text
Settings → Secrets and variables → Actions → New repository secret
```

日常内容发布**不需要** DashScope。若要用 Actions 手动回退 AI 抓取，再添加：

```text
DASHSCOPE_API_KEY=你的阿里云通义 API Key
```

可选：

```text
LWN_KEY=你的 LWN key（如果启用 LWN RSS）
```

## 2. Cloudflare Pages 创建项目

选择：

```text
Workers & Pages → Pages → Import an existing Git repository
```

选择仓库：

```text
bigBro8888/Horizon
```

构建配置：

```text
Project name: horizon
Production branch: main
Framework preset: None / 其他 / 无框架
Build command: 留空
Build output directory: public
Root directory: 留空
```

如果 Cloudflare 不允许 Build command 留空，填：

```bash
exit 0
```

## 3. 内容更新方式

**日常：** 登录 https://nowainews.com/ops/ → 内容管理 → 发布文章（写入 D1，首页马上可见）。

**紧急 AI 回退（可选）：** GitHub Actions 工作流 `.github/workflows/daily-summary.yml` 已去掉定时 cron，仅支持手动：

```text
GitHub → Actions → Generate Daily News → Run workflow
```

手动跑完后会提交静态产物并由 Pages 重新部署；建议再在 `/ops` 用「导入静态历史」同步进 D1。

## 4. Google AdSense

已接入发布商 ID：

```text
ca-pub-4598371924010228
```

已生成：

```text
public/ads.txt
```

部署后检查：

```text
https://你的域名/ads.txt
```

应返回：

```text
google.com, pub-4598371924010228, DIRECT, f08c47fec0942fa0
```

## 5. 重要说明

- Cloudflare Pages 展示静态壳 + Pages Functions。
- **日常新闻由 `/ops` 内容管理写入 D1**，不再依赖定时大模型任务。
- GitHub Actions `daily-summary.yml` 仅保留手动 `workflow_dispatch` 作紧急 AI 回退；API Key 放 GitHub Secrets。
- `/ops` 负责：内容发布、流量统计、广告设置。

## 6. 创建 D1 后台数据库

进入 Cloudflare：

```text
Workers & Pages → D1 SQL database → Create database
```

数据库名称填写：

```text
nowai-admin
```

创建后进入数据库的 Console，把仓库中的以下文件完整复制执行：

```text
migrations/0001_admin.sql
migrations/0002_content.sql
```

已有环境升级内容功能时，只需再执行 `0002_content.sql`。

然后进入 Pages 项目：

```text
Workers & Pages → horizon → Settings → Bindings → Add binding
```

选择 `D1 database`，填写：

```text
Variable name: NOWAI_DB
D1 database: nowai-admin
```

生产环境和 Preview 环境都建议绑定。绑定后必须重新部署一次。

还需要在 Pages 项目的 Variables and Secrets 中添加加密变量：

```text
ANALYTICS_SALT=一段至少32位的随机字符串
ADMIN_PASSWORD=你的后台访问密码
CONTENT_API_KEY=给本地GPT或脚本推送内容的长随机串
```

- `ANALYTICS_SALT` 只用于匿名访客去重，不能写进 Git 仓库。
- `ADMIN_PASSWORD` 用于 `/ops` 密码登录；不设置时默认使用代码中的备用密码。建议正式环境务必改成自己的 Secret。
- `CONTENT_API_KEY` 用于 `POST /api/push`（本地 GPT 推稿）；详见 [`CONTENT_PUSH_API.md`](./CONTENT_PUSH_API.md)。

如果希望使用 Wrangler 管理绑定：

1. 复制 `wrangler.toml.example` 为 `wrangler.toml`。
2. 把 `database_id` 替换为 D1 页面显示的真实 Database ID。
3. 执行 `npx wrangler d1 migrations apply nowai-admin --remote`。

不要直接提交仍带占位 Database ID 的 `wrangler.toml`。

## 7. 后台登录（访问密码）

打开：

```text
https://nowainews.com/ops/
```

会先看到密码登录页。输入正确密码后，浏览器会保存 12 小时的 HttpOnly 会话 Cookie，随后才能管理内容、读取流量和修改广告设置。

### 内容管理

- 「内容管理」可新建 / 编辑 / 删除文章，支持草稿与发布。
- 发布后首页通过 `/api/content/feed` 立即可见（约 30 秒缓存）。
- 「导入静态历史」会拉取线上 `/data/issues/*.json` 写入 D1（按文章 id upsert）。
- 配图填写 URL（外链或已有 `media/...` 路径），本轮不做图床上传。
- 公开接口：`GET /api/content/feed`、`GET /api/content/article?slug=`。

可选：在 Pages → Settings → Variables and Secrets 添加：

```text
ADMIN_PASSWORD=你的后台访问密码
```

未配置时使用默认备用密码；生产环境建议改成 Secret，并重新部署一次。

重要：如果你之前给 `nowainews.com/admin*`、`nowainews.com/api/admin*` 配过 Cloudflare Access，请立刻停用或删除那个 Access 应用。Access 会在密码页之前拦截请求（常见表现是 302 / 空白页 / 不出现本站密码框）。新后台路径是 `/ops` 和 `/api/ops/*`，不要再给它们加 Access。

注意：不要把整个 `nowainews.com/*` 都放进 Access，否则普通访客也会被要求登录。

## 8. 流量统计说明

- 首页和文章页会向 `/api/track` 发送一次访问记录。
- 后台提供今日、近 7 天和近 30 天的 PV、UV、热门页面与来源域名。
- 不保存原始 IP，只保存带秘密盐值的不可逆哈希；访客明细保留 90 天。
- 搜索引擎和常见爬虫不会计入统计。
- 这是站内轻量统计，与 Cloudflare Analytics、Google AdSense 报表相互独立。

## 9. 广告管理说明

后台可以管理：

- 广告总开关。
- AdSense 发布商 ID。
- 首页信息流广告单元 ID。
- 文章正文广告单元 ID。
- 文章末尾广告单元 ID。

广告单元 ID 只填写数字，不要粘贴整段 `<script>` 或 `<ins>` 代码。配置修改后立即生效，不需要重新构建网站。

若修改发布商 ID，还必须同步修改：

```text
src/web/static_export.py 中生成 ads.txt 的发布商记录
```

然后重新执行静态导出并部署。AdSense 收益、点击和审核状态仍在 Google AdSense 控制台查看。
