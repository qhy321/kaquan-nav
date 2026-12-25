# 卡券货源导航站 · www.4g6.cn

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.5-339933?logo=node.js)
![Vue 3](https://img.shields.io/badge/Vue-3-42b883?logo=vue.js)
![License](https://img.shields.io/badge/License-MIT-blue)
![Homepage](https://img.shields.io/badge/site-www.4g6.cn-2b7fff)
![Stars](https://img.shields.io/github/stars/qhy321/kaquan-nav?style=social)

> **站点定位：仅收录第三方发卡站点，只做「站点导航 + 一键比价」工具。**
> 本站不卖货、无下单、无支付、不接触卡密交易，所有交易均跳转第三方网站完成。

| 入口 | 地址 |
|---|---|
| **唯一前台站点** | https://www.4g6.cn/ |
| **管理后台** | https://www.4g6.cn/admin.html |
| **GitHub 仓库** | https://github.com/qhy321/kaquan-nav |

---

## ✨ 为什么用它

- **收录全**：已收录 **135+ 个**第三方虚拟卡券 / 数字权益货源站点，按发卡系统（卡易信 / 卡商云 / 卡速售 / 卡卡云 / 优权益）分类筛选，一目了然。
- **一键比价**：输入一个关键词（如「影视会员」「月卡」），自动遍历所有开启比价的站点，聚合展示**商品标题、价格、库存**，并标明抓取耗时与缓存状态。
- **零构建、易部署**：前台 SEO 页面由服务端直出（SSR），管理后台与部分交互页用本地 Vue 3 无需 Webpack / Vite 编译；后端 Node.js 单文件入口，内置 `node:sqlite`，无原生编译依赖，一台小机器即可跑起来。
- **自带运营后台**：站点管理、投稿审核、举报处理、公告、广告横幅、友链、SEO 收录、访问统计、抓取日志，开箱即用。
- **SEO 友好**：SSR 静态落地页 + `robots.txt` + 动态 `sitemap.xml` + 百度/IndexNow 主动推送。
- **合规清晰**：只读公开搜索页、不登录、不 POST、无下单入口，全站多处免责声明，违规站点一键加黑名单。

---

## 📸 界面演示

### 前台首页 · 桌面端

收录站点卡片墙、热门权益图标导航、搜索框、公告栏、推荐站点与分页，浅蓝简约卡片风。

![首页桌面端](docs/screenshots/01-home-desktop.jpg)

### 前台首页 · 移动端

移动端优先布局，卡片自适应单列/双列，触控友好。

![首页移动端](docs/screenshots/02-home-mobile.jpg)

### 全部站点与筛选

按发卡系统一键筛选，支持站点名称 / 简介 / 域名搜索，标注「置顶推荐 / 赞助站点 / 支持比价」。

![全部站点](docs/screenshots/03-sites-directory.jpg)

### 站点详情页

展示站点简介、所属系统、免责说明与外部跳转入口，记录点击量。

![站点详情](docs/screenshots/04-site-detail.jpg)

### ⚡ 一键比价结果

输入关键词即可横向对比多个站点的实时报价，可直达第三方商品页，无任何本站下单入口。

![一键比价](docs/screenshots/05-compare-result.jpg)

### 站长提交收录 / 举报反馈

站长可自助提交站点（自动识别发卡系统、上传 Logo、防重复提交），访客可举报失效或违规站点。

![提交收录](docs/screenshots/06-submit-site.jpg)

![举报反馈](docs/screenshots/07-report-feedback.jpg)

### SEO 落地页

`/price-check` 批量查价说明页与 `/directory` 友链目录页，便于搜索引擎收录。

![批量查价落地页](docs/screenshots/08-price-check-seo.jpg)

![友链目录页](docs/screenshots/09-directory-seo.jpg)

---

### 管理后台 · 演示实例截图

> 以下后台图使用**干净种子数据的本地演示实例**截取，不含线上业务数据；线上后台请自行设置强密码。

![后台登录](docs/screenshots/10-admin-login.jpg)

后台总览：收录站点数、参与比价数、今日访问、待审提交等一屏掌握。

![后台总览](docs/screenshots/11-admin-dashboard.jpg)

站点管理：新增 / 编辑 / 删除、自动识别发卡系统、开关比价抓取、置顶 / 赞助 / 上下架 / 一键加黑名单与恢复。

![后台站点管理](docs/screenshots/12-admin-sites.jpg)

比价爬虫：近 24 小时抓取统计与失败日志排查。

![后台比价爬虫](docs/screenshots/13-admin-crawler.jpg)

公告管理与首页广告横幅：可灵活配置标签、文案、跳转链接、排序与启停。

![后台公告管理](docs/screenshots/14-admin-announcements.jpg)

![后台广告横幅](docs/screenshots/15-admin-banners.jpg)

---

## 🧩 功能全景

### 前台功能

| 功能 | 说明 |
|---|---|
| 首页 / 推荐位 | 公告栏、顶部文字广告、热门权益、推荐站点、卡片瀑布流与分页 |
| 全部站点 | 按系统筛选、关键词搜索、站点卡片展示 |
| 站点详情 | 站点介绍、标签、免责提示、外部跳转与点击统计 |
| 一键比价 | 关键词查询多站点报价，含标题 / 价格 / 库存 / 耗时 / 缓存提示 |
| 提交收录 | 自动识别发卡系统、Logo 上传、富文本介绍清洗、30 天防重复提交 |
| 举报反馈 | 失效 / 违规站点举报与意见反馈 |
| SEO 页面 | `/price-check`、`/directory`、`/about`、`/privacy`、`/disclaimer`、`/robots.txt`、`/sitemap.xml` |

### 后台模块（`/admin.html`）

| 模块 | 功能 |
|---|---|
| 📊 总览 | 站点数、比价站点数、访问量、待审数量 |
| 👀 访问统计 | PV / UV、热门页面与来源统计，支持重置 |
| 🌐 站点管理 | 增删改、识别系统、参与比价开关、置顶 / 赞助 / 上下架、黑名单与恢复 |
| 📝 提交审核 | 审核站长收录申请，通过自动入库；驳回须填写理由 |
| 🚩 举报 / 反馈 | 查看并处理举报与用户反馈 |
| 📢 公告管理 | 前台公告栏增删改、启停 |
| 🖼️ 广告横幅 | 首页顶部文字广告位：标签、文案、跳转、排序、启停 |
| 🔗 友链管理 | 友链增删改、自动抓取 TDK、审核状态 |
| 🔍 SEO 收录 | 百度主动推送、IndexNow 推送、推送队列与诊断 |
| 🐛 比价爬虫 | 近 24 小时抓取统计、日志（可只看失败）、缓存/并发/超时参数 |

---

## 🚀 便捷安装

### 方式一：Linux 一键安装（推荐，约 2 分钟）

自动安装 Node.js 22、克隆源码、安装依赖、生成随机后台密码、创建 systemd 服务并启动，可选自动配置 Nginx 反代。

```bash
# 最简安装（端口 3000，后台密码随机生成）
curl -fsSL https://raw.githubusercontent.com/qhy321/kaquan-nav/main/install.sh | sudo bash

# 指定目录 + 端口 + 绑定域名（自动生成 Nginx 反代）
curl -fsSL https://raw.githubusercontent.com/qhy321/kaquan-nav/main/install.sh \
  | sudo bash -s -- --dir /opt/kaquan-nav --port 3000 --domain www.4g6.cn

# 自定义后台账号密码
sudo bash install.sh --admin-user myadmin --admin-password 'StrongPass!2026'
```

安装结束后脚本会打印访问地址、后台账号密码与常用运维命令。

> **幂等可重复执行**：再次运行只会拉取最新代码并重启服务，不会覆盖已有后台密码。
> 申请 HTTPS：`sudo certbot --nginx -d www.4g6.cn`。

### 方式二：Docker Compose 一键启动

```bash
git clone https://github.com/qhy321/kaquan-nav.git
cd kaquan-nav
cp .env.example .env      # 按需修改 ADMIN_PASSWORD 等
docker compose up -d --build
```

访问 `http://localhost:3000`，运行数据在 `./data` 目录持久化。
查看日志：`docker compose logs -f`；升级：`git pull && docker compose up -d --build`。

### 方式三：Render 云端免费部署

1. 点右上角 **Fork** 本仓库到自己的 GitHub 账号；
2. 打开 https://dashboard.render.com → **New → Blueprint**，指向你的 Fork（仓库内已带 `render.yaml`）；
3. 在 Render 环境变量中设置 `ADMIN_USER`、`ADMIN_PASSWORD`（务必改成强密码）；
4. 绑定自定义域名 `www.4g6.cn` 并开启 HTTPS。

### 方式四：Windows 本地一键启动

双击 `start-windows.bat` 即可自动检查 Node.js 版本、安装依赖并打开浏览器。

### 手动运行

```bash
# 环境要求：Node.js >= 22.5（使用内置 node:sqlite）
npm ci
npm start
# 前台 http://localhost:3000   后台 http://localhost:3000/admin.html
# 默认账号 admin / admin123，生产环境请务必通过 ADMIN_USER / ADMIN_PASSWORD 覆盖
```

---

## ⚙️ 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `3000` | 服务监听端口 |
| `ADMIN_USER` | `admin` | 后台登录账号 |
| `ADMIN_PASSWORD` | `admin123` | 后台登录密码，**生产必须修改** |
| `DATABASE_URL` | 空 | 设置后切换为 PostgreSQL（经 `pgstore.js` 同步）；不填使用本地 SQLite |
| `BAIDU_PUSH_TOKEN` | 空 | 百度站长平台 API 推送 token，留空则不推送 |
| `INDEXNOW_KEY` | 空 | IndexNow 推送密钥（可选） |
| `GITHUB_PUSH_TOKEN` | 空 | 可选：把 SQLite 自动同步回仓库以实现跨部署持久化；**公开仓库请勿启用，避免业务数据外泄** |

> 前台站点地址已在 `src/server.js` 中固定为 `https://www.4g6.cn`，不再支持通过环境变量切换；本地调试时页面 canonical / SEO 链接仍指向正式站点。

---

## 🔍 一键比价原理

![系统架构](docs/architecture.svg)

![比价流程](docs/price-flow.svg)

1. **仅 GET 请求第三方站点公开前台搜索页**，不登录账号、不提交任何表单、不携带 Cookie / 凭据。
2. 输入关键词后，遍历所有「开启比价 + 在线」的站点，按发卡系统模板拼接对方搜索 URL，请求 HTML 后用预设选择器提取 **商品标题 / 价格 / 库存**。
3. 三套解析规则在 `src/rules.js`（卡易信 / 卡商云 / 卡速售），目标站改版只需调整对应选择器。
4. 保护机制：**同关键词缓存 4 分钟**、**并发上限 3**、**单站超时 8 秒**、抓取失败自动标记该站点且不阻塞整体查询；抓取记录写库，后台可查。
5. 比价结果页顶部固定提示：*价格抓取自第三方公开网页，仅供参考，实际价格以目标网站为准*；只有「前往」跳转按钮，**无任何下单入口**。

---

## 📁 目录结构

```text
kaquan-nav/
├── install.sh             # Linux 一键安装脚本
├── start-windows.bat      # Windows 一键启动脚本
├── Dockerfile             # Docker 镜像
├── docker-compose.yml     # Docker Compose 编排
├── package.json
├── render.yaml            # Render Blueprint 部署配置
├── docs/                  # 演示截图与架构图
│   ├── architecture.svg
│   ├── price-flow.svg
│   └── screenshots/       # 15 张前后台演示图
├── src/
│   ├── server.js          # Express 服务：前台 API + 后台 API + SEO/robots/sitemap
│   ├── db.js              # 数据库初始化与种子数据
│   ├── pages.js           # 前台 SSR 页面（SEO）
│   ├── ui.js              # 页面外壳与头部元信息
│   ├── crawler.js         # 比价引擎：缓存 / 并发 / 超时 / 失败标记
│   ├── rules.js           # 3 套解析规则
│   ├── persist.js         # 可选：SQLite 与 GitHub 仓库同步
│   ├── pgstore.js         # 可选：PostgreSQL 同步适配器
│   ├── pg-worker.js       # PostgreSQL 工作进程
│   └── *.client.js        # 前端交互脚本
├── public/
│   ├── index.html         # 前台 SPA
│   ├── admin.html         # 后台管理 SPA
│   ├── style.css          # 全站样式
│   └── vendor/            # 本地 Vue 3 依赖
└── data/                  # 运行时数据库与图标缓存（已 .gitignore，不进仓库）
```

---

## 🛡️ 合规与免责

- ✅ 无下单、无支付、无卡密发货，全站仅「前往第三方」跳转按钮；
- ✅ 每个站点详情页、比价页、页脚均带免责提示，明确区分本站与第三方；
- ✅ 黑名单机制：违规 / 跑路站点一键加黑，自动关闭收录展示与比价抓取；
- ✅ 爬虫只读公开前台页面，遵守 robots.txt 与访问频率限制；
- ✅ 运行时数据库 `data/` 已加入 `.gitignore`，不进入公开仓库。

本站仅提供信息导航与价格参考，不参与任何交易，不对第三方站点的内容、价格、资金安全承担责任。

---

## ❓ 常见问题

**Q：启动报 `node:sqlite` 找不到？**
A：Node.js 版本需 ≥ 22.5，一键脚本会自动安装 22.14；手动安装请升级 Node。

**Q：后台登录不上？**
A：默认 `admin / admin123`，生产环境由 `ADMIN_USER` / `ADMIN_PASSWORD` 覆盖；忘记密码可在配置文件 / 环境变量中重置后重启服务。

**Q：比价结果为空或某些站点抓取失败？**
A：检查后台「站点管理」是否开启了「参与比价抓取」；目标站改版需在 `src/rules.js` 更新选择器；后台「比价爬虫」页可看具体失败原因。

**Q：Render 免费档重启后数据丢了？**
A：免费档无持久磁盘。可选 PostgreSQL（设置 `DATABASE_URL`），或启用 `GITHUB_PUSH_TOKEN` 把数据库同步回仓库——但**公开仓库会暴露业务数据**，建议私有仓库或改用数据库。

**Q：如何更新到最新版？**
A：一键安装环境执行 `sudo bash install.sh`；Docker 环境执行 `git pull && docker compose up -d --build`。

---

## 📄 许可

MIT License · © 2026 千幻云（www.4g6.cn）
