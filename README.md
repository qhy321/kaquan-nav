# 卡券货源导航站（www.4g6.cn）

> **网站定位：仅收录第三方发卡站点，只做「站点导航 + 一键比价」工具。**
> 本站不卖货、无下单、无支付、不接触卡密交易，所有交易均跳转第三方网站。

- **前台站点（唯一）**：https://www.4g6.cn/
- **管理后台**：https://www.4g6.cn/admin.html

## 技术栈

| 层 | 技术 | 说明 |
|---|---|---|
| 后端 | Node.js + Express | 原生 `node:sqlite` / 可选 PostgreSQL，无原生编译依赖 |
| 爬虫 | 原生 fetch + cheerio | 只抓第三方前台公开搜索页，3 套解析规则 |
| 前端 | Vue 3（CDN 引入） | 单页应用，浅蓝简约卡片风，移动端优先，**无需构建** |
| 后台 | Vue 3 管理页 | `/admin.html`，Token 登录 |

## 目录结构

```
kaquan-nav/
├── package.json
├── render.yaml        # Render Blueprint 部署配置
├── src/
│   ├── server.js      # Express 服务：前台 API + 后台 API + SEO/robots/sitemap
│   ├── db.js          # 数据库初始化与种子数据
│   ├── pages.js       # 前台 SSR 页面（SEO）
│   ├── ui.js          # 页面外壳与头部元信息
│   ├── crawler.js     # 比价引擎：缓存 4 分钟 / 并发 3 / 超时 8s / 失败标记
│   ├── rules.js       # 3 套解析规则（卡易信/卡商云/卡速售）
│   ├── persist.js     # 可选：SQLite 文件与 GitHub 仓库同步（需 GITHUB_PUSH_TOKEN）
│   └── pgstore.js     # 可选：PostgreSQL 同步适配器（需 DATABASE_URL）
├── public/
│   ├── index.html     # 前台 SPA（首页/全部站点/详情/比价/提交/友链/举报）
│   ├── admin.html     # 后台管理 SPA
│   └── style.css      # 全站样式
└── data/              # 运行时数据库与图标缓存（已忽略，不上传）
```

## 本地运行

**环境要求：Node.js ≥ 22.5（使用内置 sqlite 模块）**

```bash
npm install
npm start
# 本地 http://localhost:3000
```

生产环境可用环境变量覆盖：`PORT`、`ADMIN_USER`、`ADMIN_PASSWORD`、`BAIDU_PUSH_TOKEN`、`INDEXNOW_KEY`、`DATABASE_URL`、`GITHUB_PUSH_TOKEN`。

> 前台站点地址已在 `src/server.js` 中固定为 `https://www.4g6.cn`，不再通过环境变量切换；本地调试时页面 canonical/SEO 链接仍指向正式站点。

## 部署到 Render

1. 推送本仓库到 GitHub；
2. 在 dashboard.render.com 选择 **New → Blueprint**，指向本仓库；
3. 在 Render 后台设置 `ADMIN_USER`、`ADMIN_PASSWORD`（以及可选的 `BAIDU_PUSH_TOKEN`、`GITHUB_PUSH_TOKEN`）；
4. 绑定自定义域名 `www.4g6.cn` 并配置 HTTPS。

## 后台功能说明

| 模块 | 功能 |
|---|---|
| 站点管理 | 新增/编辑/删除；设置发卡系统；开关【参与比价抓取】；置顶、赞助位；上架/下架；一键加黑名单；支持恢复 |
| 提交审核 | 审核站长提交的收录申请，通过自动入站点库；驳回必须填写理由 |
| 比价爬虫 | 近 24 小时抓取统计、抓取日志（可只看失败）、缓存时长/并发/超时参数展示 |
| 公告管理 | 前台公告栏增删改，可停用 |
| 广告横幅 | 首页顶部文字广告位：标签、文字、跳转链接、排序、启停 |
| 友链管理 | 友链页增删改 |
| 举报/反馈 | 查看举报与意见反馈，标记已处理 |

## 比价爬虫说明（合规约束）

1. **仅 GET 请求第三方站点公开前台搜索页**，不登录账号、不提交任何表单、不携带 Cookie/凭据。
2. 输入关键词后，遍历所有「开启比价 + 在线」的站点，按发卡系统模板拼接对方搜索 URL，请求 HTML 后用预设选择器提取 **商品标题 / 价格 / 库存**。
3. 三套解析规则在 `src/rules.js`，目标站改版只需修改对应选择器。
4. 保护机制：同一关键词缓存 4 分钟；并发上限 3；单站超时 8 秒；抓取失败自动标记该站点，不阻塞整体查询；抓取记录写入日志表，后台可查。
5. 比价结果页顶部固定提示：*价格抓取自第三方公开网页，仅供参考，实际价格以目标网站为准*；只有「前往」跳转按钮，**无任何下单入口**。

## SEO

- `/robots.txt`：允许抓取前台，禁止后台与 API，并声明 Sitemap；
- `/sitemap.xml`：动态生成，包含首页、全部站点页与站点详情页。

## 合规硬性约束（已在代码中落实）

- ✅ 无下单、无支付、无卡密发货，全站仅「前往第三方」跳转按钮；
- ✅ 每个站点详情页、比价页、页脚均带免责提示，明确区分本站与第三方；
- ✅ 黑名单机制：违规/跑路站点一键加黑，自动关闭收录展示与比价抓取；
- ✅ 爬虫只读公开前台页面。
