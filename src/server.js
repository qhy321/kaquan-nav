/**
 * 卡券货源导航站 - 后端服务
 * 定位：仅收录第三方发卡站点，只做站点导航 + 一键比价。
 * 本站不卖货、无下单、无支付、不接触卡密交易，所有交易跳转第三方网站。
 *
 * 启动：npm start   （默认端口 3000，可用环境变量 PORT 覆盖）
 * 后台：/admin.html  默认账号 admin / admin123（用 ADMIN_USER / ADMIN_PASSWORD 环境变量覆盖）
 */
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
// 先确保本地数据库是最新版本（从 GitHub 拉回），再让 db.js 打开它
require('./persist').bootstrap();
const db = require('./db');
const crawler = require('./crawler');
const favicon = require('./favicon');

const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT || 3000;
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
// 前台站点唯一地址（不再允许通过环境变量切换多站点）
const SITE_URL = 'https://www.4g6.cn';
const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');
const CONTACT_EMAIL = (process.env.CONTACT_EMAIL || '').trim();
const CONTACT_QR = (process.env.CONTACT_QR || '').trim();
const X_HANDLE = (process.env.X_HANDLE || '').trim();
const sanitize = require('./sanitize');
const pages = require('./pages')({ db, SITE_URL, contactEmail: CONTACT_EMAIL, contactQr: CONTACT_QR, xHandle: X_HANDLE });

app.use(express.json({ limit: '256kb' }));

// ==================== 友链目录（服务端渲染：收录机器人/搜索引擎可直接看到回链） ====================
function escHtml(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// URL 规范化：没写协议头的自动补 https://，避免浏览器当成相对路径拼到本站域名后
function normUrl(u) {
  const s = String(u || '').trim();
  if (!s) return s;
  return /^https?:\/\//i.test(s) ? s : 'https://' + s.replace(/^\/+/, '');
}
// 启动后自动补全：仅填了名称/网址、缺标题或简介的友链，去对方首页抓取 TDK（best-effort，不阻塞启动）
async function enrichLinks() {
  try {
    const rows = db.prepare("SELECT id,url FROM links WHERE (title IS NULL OR title='' OR description IS NULL OR description='')").all();
    for (const r of rows) {
      const got = await crawlLinkPage(normUrl(r.url), '');
      if (got && (got.title || got.description)) {
        db.prepare('UPDATE links SET title=?,keywords=?,description=? WHERE id=?')
          .run(got.title || r.url, got.keywords || '', got.description || '', r.id);
      }
    }
  } catch (_) {}
}
function approvedLinks() {
  return db.prepare("SELECT * FROM links WHERE enabled=1 AND status='approved' ORDER BY id DESC")
    .all().map(l => ({ ...l, url: normUrl(l.url) }));
}
// 首页"友情链接"分区（紧凑小链接样式，服务端渲染对收录机器人可见）
function homeLinksSection(links) {
  if (!links.length) return '';
  const items = links.map(l => {
    const d = linkDomain(l.url) || '';
    return `<a class="flink-item" href="${escHtml(l.url)}" target="_blank" rel="nofollow noopener" title="${escHtml(l.description || l.name)}">` +
      `<img src="/api/favicon?domain=${encodeURIComponent(d)}" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'" alt="" />` +
      `<span>${escHtml(l.name)}</span></a>`;
  }).join('');
  // 注意：样式不能内联在此处（注入点在 #app 内，Vue 挂载时会删除 <style> 标签），统一放 style.css
  return `<div class="section">
        <div class="section-head">
          <div class="section-title">🔗 友情链接</div>
          <a class="section-more" href="/directory">更多友链 →</a>
        </div>
        <div class="flinks">${items}</div>
      </div>`;
}

// ==================== SEO：服务端渲染（对百度等搜索引擎收录友好） ====================
function siteHomeUrl(s) {
  const d = String(s.domain || '').trim();
  return /^https?:\/\//i.test(d) ? d : 'https://' + d.replace(/^\/+/, '');
}
function stripTags(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
function truncate(s, n) { s = stripTags(s); return s.length > n ? s.slice(0, n) + '…' : s; }
function onlineSites() {
  return db.prepare("SELECT id,name,domain,intro,description,system,featured,sort,crawl_enabled FROM sites WHERE status='online' ORDER BY featured DESC, sort ASC, id ASC").all();
}
// 首页底部服务端渲染的站点索引（位于 #app 之外，Vue 挂载不会清除；同时方便爬虫顺着内链抓取详情页）
function homeSeoBlock() {
  const sites = onlineSites();
  if (!sites.length) return '';
  const items = sites.map(s =>
    `<a class="seo-site" href="/site/${s.id}"><b>${escHtml(s.name)}</b><span>${escHtml(s.domain || '')}</span><em>${escHtml(truncate(s.intro || s.description || '', 46))}</em></a>`
  ).join('');
  return `<section class="seo-home"><div class="container"><div class="seo-home-head"><h2>热门卡券货源站点</h2><a href="/sites">查看全部站点（${sites.length}）→</a></div><div class="seo-sites">${items}</div></div></section>`;
}

// ==================== 前台 SSR 页面（干净 URL） ====================
app.get('/', pages.home);
app.get('/sites', pages.sites);
app.get('/site/:id(\\d+)', pages.siteDetail);
app.get('/price-check', pages.priceCheck);
app.get('/price-check/:name', pages.priceCheck);
app.get('/submit', pages.submitPage);
app.get('/report', pages.reportPage);
app.get('/advertise', pages.advertise);
app.get('/about', pages.about);
app.get('/privacy', pages.privacyPage);
app.get('/disclaimer', pages.disclaimerPage);
app.get('/go/:id(\\d+)', pages.go);

// 目录页大卡片（仿首页"推荐站点"样式）
function dirCards(links) {
  return links.map(l => {
    const d = linkDomain(l.url) || '';
    const intro = escHtml(l.description || l.title || l.url);
    return `<a class="dcard" href="${escHtml(l.url)}" target="_blank" rel="nofollow noopener">` +
      `<div class="dcard-head"><img src="/api/favicon?domain=${encodeURIComponent(d)}" alt="" loading="lazy" onerror="this.style.display='none'">` +
      `<span class="dcard-name">${escHtml(l.name)}</span><i class="dcard-tag">友链</i></div>` +
      `<div class="dcard-intro">${intro}</div></a>`;
  }).join('\n');
}

// 独立友链目录页：全部友链 + 自助申请（服务端渲染）
app.get('/directory', (req, res) => {
  const links = approvedLinks();
  const cards = dirCards(links);
  res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>友链目录 - 卡券货源导航 | 自动秒收录友情链接大全</title>
<meta name="description" content="卡券货源导航友情链接目录：收录优质站点，做上本站链接来访一次自动首位展示，支持自助申请友链。">
<link rel="canonical" href="${SITE_URL}/directory">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='20' fill='%232b7fff'/><text x='50' y='68' font-size='52' text-anchor='middle' fill='white'>卡</text></svg>">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;background:#f4f7fb;color:#1f2d3d;min-height:100vh;display:flex;flex-direction:column}
.topbar{background:linear-gradient(90deg,#2b7fff,#1e6ae1);color:#fff;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.topbar b{font-size:17px}
.topbar a{color:#fff;text-decoration:none;font-size:14px;opacity:.9}
.topbar a:hover{opacity:1;text-decoration:underline}
.notice{background:#fff;border:1px solid #e5ecf5;border-radius:10px;margin:16px auto 0;max-width:1100px;width:calc(100% - 32px);padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.notice .n-tip{font-size:14px;color:#e6772e;font-weight:600}
.notice .n-btn{background:#2b7fff;color:#fff;border:none;border-radius:8px;padding:8px 16px;font-size:14px;cursor:pointer;text-decoration:none}
.wrap{max-width:1100px;margin:16px auto;width:calc(100% - 32px);flex:1}
.sec-title{font-size:15px;font-weight:700;margin:14px 0 10px;color:#33445c}
.dir-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.dcard{background:#fff;border:1px solid #e5ecf5;border-radius:12px;padding:14px;text-decoration:none;color:inherit;transition:.15s;box-shadow:0 1px 3px rgba(30,60,120,.05)}
.dcard:hover{border-color:#2b7fff;transform:translateY(-2px);box-shadow:0 6px 16px rgba(43,127,255,.12)}
.dcard-head{display:flex;align-items:center;gap:9px}
.dcard-head img{width:38px;height:38px;border-radius:9px;object-fit:contain;background:#f4f7fb;border:1px solid #eef2f8;padding:3px}
.dcard-name{font-size:15px;font-weight:700;color:#223;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcard-tag{font-style:normal;background:#eaf3ff;color:#2b7fff;font-size:11px;border-radius:6px;padding:2px 7px;margin-left:auto;flex-shrink:0}
.dcard-intro{font-size:12px;color:#8a99ad;margin-top:9px;line-height:1.6;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.apply{background:#fff;border:1px solid #e5ecf5;border-radius:12px;padding:18px;margin-top:26px}
.apply h3{font-size:16px;margin-bottom:12px;color:#223}
.apply .row{display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;align-items:center}
.apply label{font-size:13px;color:#5b6b82;width:64px;flex-shrink:0}
.apply input,.apply textarea{flex:1;min-width:200px;border:1px solid #dce4ee;border-radius:8px;padding:9px 12px;font-size:14px;outline:none}
.apply input:focus,.apply textarea:focus{border-color:#2b7fff}
.apply textarea{height:64px;resize:vertical}
.apply button{background:#2b7fff;color:#fff;border:none;border-radius:8px;padding:9px 20px;font-size:14px;cursor:pointer}
.apply button:disabled{opacity:.6}
.apply .btn2{background:#f0f4fa;color:#2b7fff}
.tip{font-size:13px;margin:6px 0 10px;padding:8px 12px;border-radius:8px;display:none}
.tip.ok{display:block;background:#eefaf1;color:#1d9e55;border:1px solid #bfe8cf}
.tip.warn{display:block;background:#fff8ec;color:#c07a1d;border:1px solid #f0dcb4}
.home-footer{margin-top:26px;background:#fff;border-top:1px solid #eef2f8;padding:0 16px 18px;text-align:center}
.home-footer .footer-inner{padding-top:20px}
.home-footer .footer-links{display:flex;justify-content:center;flex-wrap:wrap;gap:8px 16px;margin-bottom:12px}
.home-footer .footer-links a{color:#5b6b82;font-size:13px;text-decoration:none}
.home-footer .footer-brand p{font-size:13px;color:#8593a8;margin:0}
.home-footer .footer-disclaimer{margin:14px auto 0;max-width:1100px;padding-top:12px;border-top:1px dashed #e6edf6;font-size:11.5px;color:#94a3b8;line-height:1.7}
</style>
</head>
<body>
<div class="topbar">
  <b>🔗 卡券货源导航 · 友链目录</b>
  <a href="/">← 返回首页</a>
</div>
<div class="notice">
  <span class="n-tip">任何收录网站，做上本站链接来访一次自动首位展示（有望第一，永不沉底）</span>
  <a class="n-btn" href="#apply">申请收录</a>
</div>
<div class="wrap">
  <div class="sec-title">🕘 最新加入（${links.length} 个站点）</div>
  <div class="dir-grid">${cards || '<span style="color:#8a99ad;font-size:14px">暂无友链，快来抢占第一位</span>'}</div>

  <div class="apply" id="apply">
    <h3>✏️ 自助申请友链</h3>
    <div class="row">
      <label>网址</label><input id="f-url" placeholder="https://你的网站网址">
      <button id="btn-tdk" class="btn2" onclick="fetchTdk()">获取TDK</button>
    </div>
    <div id="tdk-tip" class="tip"></div>
    <div class="row"><label>网站名称</label><input id="f-name" maxlength="50" placeholder="网站名称"></div>
    <div class="row"><label>关键词</label><input id="f-kw" maxlength="200" placeholder="选填，英文逗号分隔"></div>
    <div class="row"><label>网站简介</label><textarea id="f-desc" maxlength="300" placeholder="选填，一句话介绍你的网站"></textarea></div>
    <div class="row" style="justify-content:flex-start">
      <button id="btn-go" onclick="applyLink()">立即提交</button>
      <a href="/" style="font-size:13px;color:#5b6b82;line-height:38px">收录规则：站点须合法合规，检测到回链自动过审</a>
    </div>
    <div id="go-tip" class="tip"></div>
  </div>
</div>
<footer class="home-footer">
  <div class="footer-inner">
    <div class="footer-links">
      <a href="/sites">全部站点</a><a href="/price-check">批量查价</a><a href="/submit">提交收录</a><a href="/advertise">广告合作</a><a href="/privacy">隐私政策</a>
    </div>
    <div class="footer-brand"><p>© ${new Date().getFullYear()} 卡券货源导航</p></div>
  </div>
  <p class="footer-disclaimer">免责声明：本站提供第三方站点索引和参考报价，广告由广告主提供。交易前请核实对方资质、价格和售后条款。</p>
</footer>
<script>
function tip(el, ok, text){ var t = document.getElementById(el); t.className = 'tip ' + (ok ? 'ok' : 'warn'); t.textContent = text; }
function domain(u){ try { return new URL(u).hostname; } catch(e){ return ''; } }
async function fetchTdk(){
  var url = document.getElementById('f-url').value.trim();
  if(!url){ tip('tdk-tip', false, '请先填写网址'); return; }
  var btn = document.getElementById('btn-tdk'); btn.disabled = true; btn.textContent = '获取中…';
  try {
    var r = await fetch('/api/links/fetch-tdk?url=' + encodeURIComponent(url));
    var j = await r.json();
    if(!r.ok){ tip('tdk-tip', false, j.error || '获取失败'); }
    else {
      document.getElementById('f-name').value = document.getElementById('f-name').value || (j.title || '').slice(0, 50);
      document.getElementById('f-kw').value = document.getElementById('f-kw').value || (j.keywords || '');
      document.getElementById('f-desc').value = document.getElementById('f-desc').value || (j.description || '');
      tip('tdk-tip', true, '已自动获取网站 TDK 信息，请核对后提交');
    }
  } catch(e){ tip('tdk-tip', false, '获取失败，请检查网址是否可访问'); }
  btn.disabled = false; btn.textContent = '获取TDK';
}
async function applyLink(){
  var b = { url: document.getElementById('f-url').value.trim(), name: document.getElementById('f-name').value.trim(),
            keywords: document.getElementById('f-kw').value.trim(), description: document.getElementById('f-desc').value.trim() };
  if(!b.url || !b.name){ tip('go-tip', false, '请填写网址和网站名称'); return; }
  var btn = document.getElementById('btn-go'); btn.disabled = true; btn.textContent = '提交中…';
  try {
    var r = await fetch('/api/links/apply', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(b) });
    var j = await r.json();
    if(!r.ok){ tip('go-tip', false, j.error || '提交失败'); }
    else { tip('go-tip', true, j.message); if(j.status === 'approved') setTimeout(function(){ location.reload(); }, 1500); }
  } catch(e){ tip('go-tip', false, '提交失败，请稍后重试'); }
  btn.disabled = false; btn.textContent = '立即提交';
}
</script>
</body>
</html>`);
});

app.use(express.static(path.join(__dirname, '..', 'public')));
// 浏览器默认请求 /favicon.ico：页面已用 data-URI 图标，这里直接 204 避免 404 报错
app.get('/favicon.ico', (req, res) => res.status(204).end());

// 百度站长平台验证：配置环境变量 BAIDU_VERIFY_CODE 后，同时提供 HTML 标签验证（首页 meta）与验证文件
app.get(/^\/baidu_verify_([A-Za-z0-9_-]+)\.html$/, (req, res) => {
  const code = (process.env.BAIDU_VERIFY_CODE || '').trim();
  if (code && req.params[0] === code) return res.type('html').send(code);
  res.status(404).end();
});

// IndexNow（必应/Yandex 等共享的主动推送接口）：配置 INDEXNOW_KEY 后生效
const INDEXNOW_KEY = (process.env.INDEXNOW_KEY || '').trim();
if (INDEXNOW_KEY) {
  app.get(`/${INDEXNOW_KEY}.txt`, (req, res) => res.type('text/plain').send(INDEXNOW_KEY));
}
function indexNowCall(urls) {
  if (!INDEXNOW_KEY || !Array.isArray(urls) || !urls.length) return Promise.resolve({ ok: false, status: 0 });
  const body = JSON.stringify({ host: SITE_HOST, key: INDEXNOW_KEY, keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`, urlList: urls });
  const post = (endpoint) => fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body
  }).then(r => ({ ok: r.status === 200 || r.status === 202, status: r.status })).catch(() => null);
  // 共享端点失败（网络/5xx/429）时回退必应 IndexNow 端点
  return post('https://api.indexnow.org/indexnow').then(r => {
    if (r && r.ok) return r;
    return post('https://www.bing.com/indexnow').then(r2 => {
      if (r2 && r2.ok) return r2;
      return (r && r.status) ? r : (r2 || { ok: false, status: 0 });
    });
  });
}

// ==================== 百度主动推送（普通收录 API，自动按配额推送）====================
const BAIDU_PUSH_TOKEN = (process.env.BAIDU_PUSH_TOKEN || '').trim();
let baiduFlushing = false, baiduTimer = null, baiduLast = null, baiduPauseUntil = 0;

function baiduNow() { return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' '); }
db.exec("CREATE TABLE IF NOT EXISTS seo_push (url TEXT PRIMARY KEY, status TEXT DEFAULT 'pending', tries INTEGER DEFAULT 0, pushed_at TEXT DEFAULT '', note TEXT DEFAULT '')");
try { db.exec("CREATE INDEX IF NOT EXISTS idx_seo_push_status ON seo_push(status)"); } catch (_) {}

function baiduCall(urls) {
  if (!BAIDU_PUSH_TOKEN || !urls.length) return Promise.resolve(null);
  const api = `http://data.zz.baidu.com/urls?site=${SITE_URL}&token=${BAIDU_PUSH_TOKEN}`;
  return fetch(api, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: urls.join('\n') })
    .then(r => r.text())
    .then(txt => { try { return JSON.parse(txt); } catch (_) { return { error: 0, message: String(txt).slice(0, 200) }; } })
    .catch(e => ({ error: -1, message: String((e && e.message) || e).slice(0, 200) }));
}

function enqueueBaidu(urls, force) {
  if (!Array.isArray(urls)) return 0;
  let n = 0;
  let ins, rst;
  try { ins = db.prepare("INSERT OR IGNORE INTO seo_push (url) VALUES (?)"); rst = db.prepare("UPDATE seo_push SET status='pending', pushed_at='', note='' WHERE url=?"); } catch (_) { return 0; }
  for (const u of urls) {
    const s = String(u || '');
    if (!/^https?:\/\//.test(s)) continue;
    try { const r = ins.run(s); if (r.changes) n++; else if (force) { rst.run(s); n++; } } catch (_) {}
  }
  if (n) scheduleBaiduFlush(8000);
  return n;
}

function scheduleBaiduFlush(ms) {
  if (!BAIDU_PUSH_TOKEN || baiduFlushing || baiduTimer) return;
  const wait = Math.max(ms || 0, baiduPauseUntil - Date.now());
  baiduTimer = setTimeout(() => { baiduTimer = null; baiduFlush('auto'); }, wait);
  if (baiduTimer.unref) baiduTimer.unref();
}

async function baiduFlush(reason) {
  if (!BAIDU_PUSH_TOKEN || baiduFlushing) return null;
  baiduFlushing = true;
  let totalOk = 0, result = null;
  try {
    const pend = () => db.prepare("SELECT url FROM seo_push WHERE status='pending' ORDER BY tries ASC, rowid ASC LIMIT 80").all().map(r => r.url);
    let batch = pend();
    if (!batch.length) return null;
    const markDone = db.prepare("UPDATE seo_push SET status='done', tries=tries+1, pushed_at=?, note='' WHERE url=?");
    const markSkip = db.prepare("UPDATE seo_push SET status='skip', tries=tries+1, pushed_at=?, note=? WHERE url=?");
    const markFail = db.prepare("UPDATE seo_push SET tries=tries+1, note=? WHERE url=?");
    const apply = (res) => {
      if (!res || res.error) return 0;
      const bad = new Set([...(res.not_same_site || []), ...(res.not_valid || [])]);
      let okSet;
      if (Array.isArray(res.success)) okSet = new Set(res.success);
      else {
        // 百度接口 success 是成功条数（数字），被拒链接在 not_same_site / not_valid 列出
        const n = Math.max(0, Number(res.success) || 0);
        okSet = new Set(batch.filter(u => !bad.has(u)).slice(0, n));
      }
      let c = 0;
      for (const u of batch) {
        if (okSet.has(u)) { markDone.run(baiduNow(), u); c++; }
        else if (bad.has(u)) { markSkip.run(baiduNow(), '格式或域名不合法', u); }
      }
      return c;
    };
    const first = await baiduCall([batch[0]]);
    result = first;
    if (!first) { baiduPauseUntil = Date.now() + 30 * 60 * 1000; return null; }
    if (first.error) {
      const msg = String(first.message || '');
      if (first.error === 400 && /quota/i.test(msg)) baiduPauseUntil = Date.now() + 6 * 3600 * 1000;
      else if (/token/i.test(msg) || first.error === 401 || first.error === 403) baiduPauseUntil = Date.now() + 12 * 3600 * 1000;
      else baiduPauseUntil = Date.now() + 2 * 3600 * 1000;
      baiduLast = { at: baiduNow(), reason, ok: 0, remain: first.remain, message: msg || ('error ' + first.error) };
      try { markFail.run(msg.slice(0, 120), batch[0]); } catch (_) {}
      return first;
    }
    totalOk += apply(first);
    const remain = Number.isFinite(+first.remain) ? +first.remain : 0;
    if (remain > 0) {
      batch = pend().slice(0, Math.min(remain, 60));
      if (batch.length) { const r2 = await baiduCall(batch); totalOk += apply(r2); result = r2; }
    }
    const left = db.prepare("SELECT COUNT(*) c FROM seo_push WHERE status='pending'").get().c;
    baiduLast = { at: baiduNow(), reason, ok: totalOk, remain: result && result.remain, left, message: totalOk ? 'ok' : (result && result.message) || 'no-quota' };
    if (left > 0) baiduPauseUntil = Date.now() + 6 * 3600 * 1000;
    console.log(`[百度推送] ${baiduNow()} ${reason} 成功 ${totalOk} 条，剩余配额 ${result && result.remain}，待推 ${left}`);
    return result;
  } catch (e) {
    baiduLast = { at: baiduNow(), reason, ok: totalOk, message: String((e && e.message) || e).slice(0, 200) };
    baiduPauseUntil = Date.now() + 30 * 60 * 1000;
    return { error: -1, message: baiduLast.message };
  } finally {
    baiduFlushing = false;
    const left = db.prepare("SELECT COUNT(*) c FROM seo_push WHERE status='pending'").get().c;
    if (left > 0 && Date.now() >= baiduPauseUntil) scheduleBaiduFlush(30000);
  }
}

// 百度主动推送（手动触发）
app.post('/api/seo/baidu-push', express.json(), (req, res) => {
  const urls = Array.isArray(req.body.urls) ? req.body.urls : [];
  if (!urls.length) return res.status(400).json({ ok: false, msg: 'urls 为空' });
  baiduCall(urls).then(t => {
    if (!t) return res.status(400).json({ ok: false, msg: '未配置 BAIDU_PUSH_TOKEN 或推送失败' });
    res.json({ ok: true, baidu: t });
  }).catch(e => res.status(502).json({ ok: false, msg: String(e) }));
});

// ---------------- 简易后台登录鉴权（内存 token，重启失效，重新登录即可） ----------------
const tokens = new Map(); // token -> expireAt
const TOKEN_TTL = 12 * 60 * 60 * 1000;

function adminAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const exp = tokens.get(token);
  if (!exp || Date.now() > exp) { tokens.delete(token); return res.status(401).json({ error: '登录已失效，请重新登录' }); }
  next();
}

app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USER && password === ADMIN_PASSWORD) {
    const token = crypto.randomBytes(24).toString('hex');
    tokens.set(token, Date.now() + TOKEN_TTL);
    return res.json({ ok: true, token });
  }
  res.status(401).json({ error: '账号或密码错误' });
});

// 百度自动推送：状态 / 全部入队 / 立即推送（后台）
app.get('/api/admin/seo/baidu', adminAuth, (req, res) => {
  try {
    const c = s => db.prepare('SELECT COUNT(*) c FROM seo_push WHERE ' + s).get().c;
    res.json({
      configured: !!BAIDU_PUSH_TOKEN, site: SITE_URL,
      total: c('1=1'), done: c("status='done'"), pending: c("status='pending'"), skip: c("status='skip'"),
      last: baiduLast,
      pauseUntil: baiduPauseUntil > Date.now() ? new Date(baiduPauseUntil).toISOString() : '',
      recent: db.prepare("SELECT url,status,pushed_at FROM seo_push WHERE status='done' ORDER BY pushed_at DESC, rowid DESC LIMIT 15").all()
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/seo/baidu/sync', adminAuth, (req, res) => {
  const n = enqueueBaidu(sitemapUrls().map(u => u.loc), true);
  res.json({ ok: true, enqueued: n });
});
app.post('/api/admin/seo/baidu/flush', adminAuth, (req, res) => {
  baiduPauseUntil = 0;
  baiduFlush('manual').then(r => res.json({ ok: true, result: r, last: baiduLast })).catch(e => res.status(500).json({ error: e.message }));
});

// ==================== IndexNow 自动推送（必应 / Yandex / Naver / Seznam 等共享协议）====================
let inxFlushing = false, inxTimer = null, inxLast = null, inxPauseUntil = 0;
db.exec("CREATE TABLE IF NOT EXISTS seo_indexnow (url TEXT PRIMARY KEY, status TEXT DEFAULT 'pending', tries INTEGER DEFAULT 0, pushed_at TEXT DEFAULT '', note TEXT DEFAULT '')");
try { db.exec("CREATE INDEX IF NOT EXISTS idx_seo_indexnow_status ON seo_indexnow(status)"); } catch (_) {}

function enqueueIndexNow(urls, force) {
  if (!INDEXNOW_KEY || !Array.isArray(urls)) return 0;
  let n = 0, ins, cur, rst;
  try {
    ins = db.prepare("INSERT OR IGNORE INTO seo_indexnow (url) VALUES (?)");
    cur = db.prepare("SELECT status FROM seo_indexnow WHERE url=?");
    rst = db.prepare("UPDATE seo_indexnow SET status='pending', tries=0, pushed_at='', note='' WHERE url=?");
  } catch (_) { return 0; }
  for (const u of urls) {
    const t = String(u || '').trim();
    if (!/^https?:\/\//.test(t)) continue;
    try {
      const r = ins.run(t);
      if (r.changes) { n++; continue; }
      if (force) {
        const c = cur.get(t);
        if (c && c.status !== 'pending') { rst.run(t); n++; }
      }
    } catch (_) {}
  }
  if (n) scheduleIndexNowFlush(6000);
  return n;
}

function scheduleIndexNowFlush(ms) {
  if (!INDEXNOW_KEY || inxFlushing || inxTimer) return;
  const wait = Math.max(ms || 0, inxPauseUntil - Date.now());
  inxTimer = setTimeout(() => { inxTimer = null; indexNowFlush('auto'); }, wait);
  if (inxTimer.unref) inxTimer.unref();
}

async function indexNowFlush(reason) {
  if (!INDEXNOW_KEY || inxFlushing) return null;
  inxFlushing = true;
  let totalOk = 0, res = null;
  try {
    const pend = db.prepare("SELECT url FROM seo_indexnow WHERE status='pending' ORDER BY rowid ASC LIMIT 500").all().map(r => r.url);
    if (!pend.length) return null;
    const markDone = db.prepare("UPDATE seo_indexnow SET status='done', tries=tries+1, pushed_at=?, note='' WHERE url=?");
    const markSkip = db.prepare("UPDATE seo_indexnow SET status='skip', tries=tries+1, pushed_at=?, note=? WHERE url=?");
    const markFail = db.prepare("UPDATE seo_indexnow SET tries=tries+1, note=? WHERE url=?");
    res = await indexNowCall(pend);
    const st = res ? res.status : 0;
    if (res && res.ok) {
      for (const u of pend) { markDone.run(baiduNow(), u); totalOk++; }
      inxPauseUntil = 0;
      inxLast = { at: baiduNow(), reason, ok: totalOk, status: st, message: 'ok' };
    } else if (st === 400 || st === 403 || st === 422) {
      const msg = st === 400 ? '请求格式有误' : st === 403 ? 'Key 校验失败（Key 文件不可访问或内容不一致）' : 'URL 不属于本站域名';
      for (const u of pend) markSkip.run(baiduNow(), msg, u);
      inxPauseUntil = Date.now() + 12 * 3600 * 1000;
      inxLast = { at: baiduNow(), reason, ok: 0, status: st, message: msg };
    } else if (st === 429) {
      inxPauseUntil = Date.now() + 2 * 3600 * 1000;
      inxLast = { at: baiduNow(), reason, ok: 0, status: st, message: '请求过于频繁，2 小时后再试' };
    } else {
      inxPauseUntil = Date.now() + 30 * 60 * 1000;
      const msg = st ? ('IndexNow HTTP ' + st) : '网络请求失败';
      try { markFail.run(msg, pend[0]); } catch (_) {}
      inxLast = { at: baiduNow(), reason, ok: 0, status: st, message: msg };
    }
    const left = db.prepare("SELECT COUNT(*) c FROM seo_indexnow WHERE status='pending'").get().c;
    if (inxLast) inxLast.left = left;
    console.log(`[IndexNow] ${baiduNow()} ${reason} 成功 ${totalOk} 条，HTTP ${st}，待推 ${left}`);
    return res;
  } catch (e) {
    inxLast = { at: baiduNow(), reason, ok: totalOk, status: 0, message: String((e && e.message) || e).slice(0, 200) };
    inxPauseUntil = Date.now() + 30 * 60 * 1000;
    return { ok: false, status: 0 };
  } finally {
    inxFlushing = false;
    const left = db.prepare("SELECT COUNT(*) c FROM seo_indexnow WHERE status='pending'").get().c;
    if (left > 0 && Date.now() >= inxPauseUntil) scheduleIndexNowFlush(30000);
  }
}

// IndexNow 自动推送：状态 / 全部入队 / 立即推送（后台）
function indexNowCount(where) { return db.prepare('SELECT COUNT(*) c FROM seo_indexnow WHERE ' + where).get().c; }
app.get('/api/admin/seo/indexnow', adminAuth, (req, res) => {
  try {
    res.json({
      configured: !!INDEXNOW_KEY, site: SITE_URL, keyUrl: INDEXNOW_KEY ? `${SITE_URL}/${INDEXNOW_KEY}.txt` : '',
      total: indexNowCount('1=1'), done: indexNowCount("status='done'"), pending: indexNowCount("status='pending'"), skip: indexNowCount("status='skip'"),
      last: inxLast,
      pauseUntil: inxPauseUntil > Date.now() ? new Date(inxPauseUntil).toISOString() : '',
      recent: db.prepare("SELECT url,status,pushed_at FROM seo_indexnow WHERE status='done' ORDER BY pushed_at DESC, rowid DESC LIMIT 15").all()
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/seo/indexnow/sync', adminAuth, (req, res) => {
  const n = enqueueIndexNow(sitemapUrls().map(u => u.loc), true);
  res.json({ ok: true, enqueued: n });
});
app.post('/api/admin/seo/indexnow/flush', adminAuth, (req, res) => {
  inxPauseUntil = 0;
  indexNowFlush('manual').then(r => res.json({ ok: true, result: r, last: inxLast })).catch(e => res.status(500).json({ error: e.message }));
});

// 多引擎收录状态总览（含各站长平台验证配置检测）
app.get('/api/admin/seo/overview', adminAuth, (req, res) => {
  try {
    let baiduFile = false;
    try { baiduFile = fs.readdirSync(path.join(__dirname, '..', 'public')).some(f => /^baidu_verify_.*\.html$/.test(f)); } catch (_) {}
    const baiduVerify = !!(process.env.BAIDU_VERIFY_CODE || baiduFile);
    res.json({
      indexnow: { configured: !!INDEXNOW_KEY, keyUrl: INDEXNOW_KEY ? `${SITE_URL}/${INDEXNOW_KEY}.txt` : '' },
      baidu: { pushConfigured: !!BAIDU_PUSH_TOKEN, verify: baiduVerify },
      verify: {
        baidu: baiduVerify,
        google: !!process.env.GOOGLE_SITE_VERIFICATION,
        bing: !!process.env.BING_SITE_VERIFICATION,
        yandex: !!process.env.YANDEX_VERIFICATION,
        so360: !!process.env.SO360_VERIFICATION,
        sogou: !!process.env.SOGOU_VERIFICATION,
        shenma: !!process.env.SHENMA_VERIFICATION,
        toutiao: !!process.env.TOUTIAO_VERIFICATION
      },
      sitemap: { url: `${SITE_URL}/sitemap.xml`, count: sitemapUrls().length }
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ==================== 访问统计 / 点击量 ====================

// 实时在线：内存 Map（visitor -> {t 最后活跃, ip, dim 来源}），5 分钟内有心跳即算在线
const presence = new Map();
const ONLINE_WINDOW_MS = 5 * 60 * 1000;
setInterval(() => {
  const cutoff = Date.now() - ONLINE_WINDOW_MS;
  for (const [k, v] of presence) if (v.t < cutoff) presence.delete(k);
}, 60 * 1000).unref();

// Render 服务器时区是 UTC，统一加 8 小时换算成北京时间
function today() { return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10); }
function nowBJ() { return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' '); }

// 上报访问（前端每次进入页面调用），并归因来源
app.post('/api/track', (req, res) => {
  const body = req.body || {};
  const visitor = String(body.visitor || '').slice(0, 64);
  // 来源归因：优先专属反链 from=link_<id>，其次浏览器 referer 域名，否则直访
  let dim = 'direct', name = '';
  const from = String(body.from || '').trim().toLowerCase();
  const ref = String(body.ref || '').trim().toLowerCase().replace(/^www\./, '');
  if (/^link_\d+$/.test(from)) {
    const lid = parseInt(from.split('_')[1], 10);
    const lnk = db.prepare('SELECT id,name FROM links WHERE id=?').get(lid);
    if (lnk) { dim = 'link:' + lid; name = lnk.name; }
    else if (ref) dim = 'ref:' + ref;
  } else if (ref) {
    dim = 'ref:' + ref;
  }
  if (/^[a-f0-9-]{8,64}$/i.test(visitor)) {
    const d = today();
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || '';
    presence.set(visitor, { t: Date.now(), ip, dim });
    const nowStr = nowBJ();
    // 先查是否存在再插入（兼容 SQLite/PG，避免 SQLite 专用 changes()）
    // 多条写语句合并成一个事务（SQLite 下 1 次提交代替 5~6 次），显著降低写入开销与 WAL 增长
    const inTx = !db.__pgMode;
    if (inTx) { try { db.exec('BEGIN IMMEDIATE'); } catch (_) {} }
    try {
      const existed = db.prepare('SELECT 1 AS c FROM stats_visitors WHERE day=? AND visitor=?').get(d, visitor);
      const isNew = !existed;
      db.prepare('INSERT OR IGNORE INTO stats_visitors (day, visitor) VALUES (?,?)').run(d, visitor);
      db.prepare('UPDATE stats_visitors SET ip=?, last_at=? WHERE day=? AND visitor=?').run(ip, nowStr, d, visitor);
      db.prepare(`INSERT INTO stats_daily (day, pv, uv) VALUES (?,1,?)
                  ON CONFLICT(day) DO UPDATE SET pv = stats_daily.pv + 1, uv = stats_daily.uv + ?`)
        .run(d, isNew ? 1 : 0, isNew ? 1 : 0);
      db.prepare('UPDATE stats_total SET pv = pv + 1, uv = uv + ? WHERE id = 1').run(isNew ? 1 : 0);
      // 来源归因写入：先 UPDATE（存在则累加）后 INSERT（不存在则建，catch 兜底并发冲突）
      if (dim) {
        db.prepare('UPDATE stats_referrers SET pv = pv + 1, uv = uv + ?, name = ?, last_at = ? WHERE dim = ?')
          .run(isNew ? 1 : 0, name, nowStr, dim);
        try {
          db.prepare('INSERT INTO stats_referrers (dim, name, pv, uv, last_at) VALUES (?,?,?,?,?)')
            .run(dim, name, 1, isNew ? 1 : 0, nowStr);
        } catch (_) { /* 并发插入主键冲突，忽略 */ }
      }
      if (inTx) { try { db.exec('COMMIT'); } catch (_) {} }
    } catch (_) {
      if (inTx) { try { db.exec('ROLLBACK'); } catch (_) {} }
    }
  }
  res.json({ ok: true });
});

// 统计数据（首页展示 + 后台来源面板）。加 3 秒微缓存：前端每 30 秒轮询 + 多访客并发，
// 每次都打 PG 会占用同步查询通道，短缓存显著降低阻塞。
let statsCache = null, statsCacheAt = 0;
app.get('/api/stats', (req, res) => {
  if (statsCache && Date.now() - statsCacheAt < 3000) return res.json(statsCache);
  const d = today();
  const day = db.prepare('SELECT pv, uv FROM stats_daily WHERE day=?').get(d) || { pv: 0, uv: 0 };
  const total = db.prepare('SELECT pv, uv FROM stats_total WHERE id=1').get() || { pv: 0, uv: 0 };
  const referrers = db.prepare('SELECT dim, name, pv, uv, last_at FROM stats_referrers ORDER BY pv DESC LIMIT 30').all();
  statsCache = {
    online: presence.size,
    today_pv: day.pv, today_uv: day.uv,
    total_pv: total.pv, total_uv: total.uv,
    referrers
  };
  statsCacheAt = Date.now();
  res.json(statsCache);
});

// 后台：最近访客明细（含 IP 与在线状态）
app.get('/api/admin/visitors', adminAuth, (req, res) => {
  const d = today();
  const rows = db.prepare('SELECT visitor, ip, last_at FROM stats_visitors WHERE day=? ORDER BY last_at DESC LIMIT 50').all(d);
  res.json({ visitors: rows.map(r => ({ ...r, online: presence.has(r.visitor) })) });
});

// 后台：清零全部统计数据（清除测试/爬虫等虚假数据，不可恢复）
app.post('/api/admin/stats/reset', adminAuth, (req, res) => {
  db.prepare('DELETE FROM stats_daily').run();
  db.prepare('DELETE FROM stats_visitors').run();
  db.prepare('DELETE FROM stats_referrers').run();
  db.prepare('UPDATE stats_total SET pv = 0, uv = 0 WHERE id = 1').run();
  presence.clear();
  statsCache = null;
  res.json({ ok: true });
});

// 站点点击量 +1（点击"前往/直达"时由前端调用）
app.post('/api/sites/:id/click', (req, res) => {
  db.prepare('UPDATE sites SET clicks = clicks + 1 WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// ==================== 前台公开 API ====================

// 首页聚合数据
app.get('/api/home', (req, res) => {
  const announcements = db.prepare('SELECT * FROM announcements WHERE enabled=1 ORDER BY id DESC LIMIT 5').all();
  const banners = db.prepare('SELECT * FROM banners WHERE enabled=1 ORDER BY sort ASC, id ASC').all();
  const recommended = db.prepare(
    "SELECT id,name,domain,intro,system,category,logo_color,featured,sponsored,clicks FROM sites WHERE status='online' AND recommended=1 ORDER BY featured DESC, sponsored DESC, sort ASC, id ASC LIMIT 10"
  ).all();
  const sponsored = db.prepare(
    "SELECT id,name,domain,intro,system,category,logo_color,clicks FROM sites WHERE status='online' AND sponsored=1 ORDER BY sort ASC, id ASC LIMIT 6"
  ).all();
  const featured = db.prepare(
    "SELECT id,name,domain,intro,system,category,logo_color,crawl_enabled,clicks FROM sites WHERE status='online' ORDER BY featured DESC, sort ASC, id ASC LIMIT 24"
  ).all();
  const total = db.prepare("SELECT COUNT(*) AS c FROM sites WHERE status='online'").get().c;
  res.json({ announcements, banners, recommended, sponsored, featured, total });
});

// 全部站点（筛选 + 搜索 + 排序 + 分页）
app.get('/api/sites', (req, res) => {
  const q = String(req.query.q || '').trim();
  const category = String(req.query.category || '').trim();
  const system = String(req.query.system || '').trim();
  const sort = String(req.query.sort || '').trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const size = Math.min(100, Math.max(1, parseInt(req.query.size, 10) || 24));
  const where = ["status='online'"];
  const args = [];
  if (q) { where.push('(name LIKE ? OR intro LIKE ? OR domain LIKE ? OR description LIKE ?)'); const k = `%${q}%`; args.push(k, k, k, k); }
  if (category) { where.push('category = ?'); args.push(category); }
  if (system) { where.push('system = ?'); args.push(system); }
  const w = where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) AS c FROM sites WHERE ${w}`).get(...args).c;
  let order = 'featured DESC, sort ASC, id ASC';
  if (sort === 'popular') order = 'clicks DESC, sort ASC, id ASC';
  else if (sort === 'latest') order = 'id DESC';
  const list = db.prepare(
    `SELECT id,name,domain,intro,system,category,logo_color,featured,sponsored,crawl_enabled,clicks FROM sites WHERE ${w}
     ORDER BY ${order} LIMIT ? OFFSET ?`
  ).all(...args, size, (page - 1) * size);
  res.json({ total, page, size, list });
});

// 站点详情
app.get('/api/sites/:id', (req, res) => {
  const site = db.prepare("SELECT * FROM sites WHERE id=? AND status='online'").get(req.params.id);
  if (!site) return res.status(404).json({ error: '站点不存在或已下架' });
  res.json(site);
});

// 一键比价（触发爬虫）
app.get('/api/compare', async (req, res) => {
  const kw = String(req.query.kw || '').trim();
  if (!kw) return res.status(400).json({ error: '请输入商品关键词' });
  try {
    res.json(await crawler.compare(kw));
  } catch (e) {
    res.status(500).json({ error: '比价服务暂时不可用，请稍后再试' });
  }
});

// 自动识别发卡系统：抓取站点首页 HTML，按模板指纹判断
const DETECT_TIMEOUT_MS = 8000;
app.post('/api/detect-system', async (req, res) => {
  let domain = String((req.body || {}).domain || '').trim();
  if (!domain) return res.status(400).json({ error: '请先填写网站域名' });
  if (!/^https?:\/\//i.test(domain)) domain = 'https://' + domain;
  try {
    const u = new URL(domain);
    // 复用爬虫的 fetchPage：自动处理部分站点的 JS 跳转门禁
    const html = await crawler.fetchPage(u.origin + '/', { headers: { 'Accept': 'text/html' } });
    const low = html.toLowerCase();
    let system = '', confident = false;
    if (low.includes('/assets/pc/') || low.includes('inside/getgoods') || low.includes('buygoods')) {
      system = '卡易信'; confident = true;
    } else if (low.includes('front/diy') || low.includes('template/front/default')) {
      // 同一模板族（签名密钥一致，爬虫接口通用）：default 是 diy 引擎换皮模板。
      // HTML 带 kasushou 字样的是卡速售，否则卡商云
      system = low.includes('kasushou') ? '卡速售' : '卡商云'; confident = true;
    } else if (low.includes('卡卡云') || low.includes('kkayun') || low.includes('pbn.html')) {
      // 卡卡云：页脚"卡卡云商城"字样 / 官方域名字样 / 前台搜索页路由 /pg/{id}.html
      system = '卡卡云'; confident = true;
    } else if (low.includes('youquanyi') || low.includes('/homestyle/') || low.includes('productdetail')) {
      // 优权益：官方域名字样 / homestyle 模板目录 / 商品详情路由 productdetail.html?good=
      system = '优权益'; confident = true;
    } else if (/assets\/(pc|front)|\/inside\//.test(low)) {
      system = '卡易信';
    }
    if (!system) return res.json({ system: '', message: '未能自动识别该站点的发卡系统，请手动选择' });
    res.json({ system, confident, message: `已自动识别为「${system}」` });
  } catch (e) {
    res.json({ system: '', message: '无法访问该域名（超时或不可达），请手动选择发卡系统' });
  }
});

// ==================== 站点图标（favicon）自动获取 ====================
// 前端展示真实站点图标；缺失时回退到字母头像。带本地缓存，避免重复抓取第三方。
const FAV_CT = { '.ico': 'image/x-icon', '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
app.get('/api/favicon', async (req, res) => {
  const domain = favicon.safeDomain(String(req.query.domain || ''));
  if (!domain) return res.status(400).json({ error: '缺少 domain' });
  try {
    const file = await favicon.getFavicon(domain);
    if (!file || !fs.existsSync(file)) {
      // 负缓存已挡住重复抓取；这里再让浏览器 10 分钟内别反复问 404
      res.setHeader('Cache-Control', 'public, max-age=600');
      return res.status(404).json({ error: 'no favicon' });
    }
    const buf = fs.readFileSync(file);
    const ext = path.extname(file).toLowerCase();
    res.setHeader('Content-Type', FAV_CT[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    return res.end(buf);
  } catch {
    return res.status(404).json({ error: 'no favicon' });
  }
});

// ==================== 提交收录（防重复 / 预览 / 图标上传 / 提交） ====================
function clientIp(req) {
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return (xf || req.ip || (req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '').slice(0, 64);
}
function cleanHost(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol)) return '';
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch { return ''; }
}
function submissionBlocked(req, token, email) {
  const ip = clientIp(req);
  const row = db.prepare(`SELECT id FROM submissions
    WHERE created_at > datetime('now','-30 days')
      AND ((? <> '' AND client_token = ?) OR (? <> '' AND lower(email) = lower(?)) OR (? <> '' AND ip = ?))
    ORDER BY id DESC LIMIT 1`).get(token || '', token || '', email || '', email || '', ip, ip);
  return row ? '你在 30 天内已经提交过站点，请耐心等待审核结果；如需修改或加急，可通过意见反馈联系站方。' : '';
}
app.post('/api/submit/check', (req, res) => {
  const b = req.body || {};
  const token = String(b.local || '').slice(0, 64);
  const out = {};
  const blocked = submissionBlocked(req, token, String(b.email || ''));
  if (blocked) out.blocked = blocked;
  const name = String(b.name || '').trim();
  if (name) {
    const s = db.prepare('SELECT id FROM sites WHERE name=? LIMIT 1').get(name);
    const sub = db.prepare("SELECT id FROM submissions WHERE name=? AND status IN ('pending','approved') LIMIT 1").get(name);
    if (s || sub) out.name_dup = '该网站名称已存在或正在审核中，请确认是否已提交';
  }
  const host = cleanHost(b.url || b.domain || '');
  if (host) {
    const like = '%' + host + '%';
    const s = db.prepare("SELECT id FROM sites WHERE lower(domain) LIKE ? LIMIT 1").get(like);
    const sub = db.prepare("SELECT id FROM submissions WHERE lower(domain) LIKE ? AND status IN ('pending','approved') LIMIT 1").get(like);
    if (s || sub) out.url_dup = '该网站链接已收录或正在审核中，请勿重复提交';
  }
  res.json(out);
});
app.post('/api/submit/preview', (req, res) => {
  const html = String((req.body || {}).html || '');
  if (html.length > 60000) return res.status(413).json({ error: '介绍内容过长' });
  res.json({ html: sanitize.sanitizeHtml(html) });
});
app.post('/api/submit/upload-logo', (req, res) => {
  const data = String((req.body || {}).data || '');
  const m = /^data:image\/(png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,([A-Za-z0-9+/=\s]+)$/i.exec(data);
  if (!m) return res.status(400).json({ error: '仅支持 JPG、PNG、WebP、GIF 或 ICO 图片' });
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > 2 * 1024 * 1024) return res.status(400).json({ error: '图片大小不能超过 2 MB' });
  const extMap = { png: 'png', jpeg: 'jpg', jpg: 'jpg', webp: 'webp', gif: 'gif', 'x-icon': 'ico', 'vnd.microsoft.icon': 'ico' };
  const ext = extMap[m[1].toLowerCase()] || 'png';
  const dir = path.join(__dirname, '..', 'public', 'uploads', 'logos');
  fs.mkdirSync(dir, { recursive: true });
  const fname = 'logo_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(dir, fname), buf);
  res.json({ ok: true, url: '/uploads/logos/' + fname });
});
app.post('/api/submissions', (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim().slice(0, 100);
  const domain = cleanHost(b.url || b.domain || '');
  const email = String(b.email || b.contact || '').trim().slice(0, 100);
  const token = String(b.local || b.token || '').slice(0, 64);
  const logo = String(b.logo || '').trim().slice(0, 200);
  const rawDesc = String(b.description || b.intro || '').trim();
  const descHtml = sanitize.sanitizeHtml(rawDesc);
  const intro = String(b.intro || '').trim().slice(0, 120) || sanitize.plainExcerpt(descHtml, 70);
  const category = ['卡券货源', '卡券建站'].includes(b.category) ? b.category : '卡券货源';
  const system = String(b.system || '卡易信').slice(0, 20) || '卡易信';
  const friend_link = String(b.friend_link || '').slice(0, 200);
  if (!name || !domain || !email) return res.status(400).json({ error: '站点名称、网站链接、联系邮箱为必填项' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: '联系邮箱格式不正确' });
  if (!descHtml) return res.status(400).json({ error: '请填写网站介绍' });
  if (logo && !/^\/uploads\/logos\/[A-Za-z0-9._-]+$/.test(logo)) return res.status(400).json({ error: '网站图标地址无效，请重新上传' });
  const blocked = submissionBlocked(req, token, email);
  if (blocked) return res.status(429).json({ blocked, error: blocked });
  const nameDup = db.prepare('SELECT id FROM sites WHERE name=? LIMIT 1').get(name)
    || db.prepare("SELECT id FROM submissions WHERE name=? AND status IN ('pending','approved') LIMIT 1").get(name);
  if (nameDup) return res.status(400).json({ error: '该网站名称已存在或正在审核中，请勿重复提交' });
  const urlDup = db.prepare("SELECT id FROM submissions WHERE lower(domain)=? AND status IN ('pending','approved') LIMIT 1").get(domain);
  if (urlDup) return res.status(400).json({ error: '该网站链接已提交过或正在审核中，请勿重复提交' });
  db.prepare(`INSERT INTO submissions (name,domain,intro,description,email,logo,system,category,friend_link,contact,client_token,ip)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(name, domain, intro, descHtml, email, logo, system, category, friend_link, email, token, clientIp(req));
  res.json({ ok: true, message: '提交成功，等待管理员审核（一般 1-3 个工作日）' });
});

// 举报 / 意见反馈
app.post('/api/reports', (req, res) => {
  const { site_name = '', url = '', reason = '', contact = '' } = req.body || {};
  if (!reason.trim()) return res.status(400).json({ error: '请填写举报/反馈内容' });
  db.prepare('INSERT INTO reports (site_name,url,reason,contact) VALUES (?,?,?,?)')
    .run(site_name.slice(0, 100), url.slice(0, 300), reason.slice(0, 1000), contact.slice(0, 100));
  res.json({ ok: true, message: '已收到您的反馈，感谢监督' });
});

// ==================== 友链（前台自助申请 + 回链检测自动过审） ====================

// 从 URL 提取安全域名
function linkDomain(raw) {
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname.toLowerCase();
  } catch { return ''; }
}

// 抓取对方首页：TDK 解析 + 是否包含本站回链
async function crawlLinkPage(url, myHost) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const resp = await fetch(url, {
      signal: ctrl.signal, redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36', 'Accept': 'text/html' }
    });
    if (!resp.ok) return null;
    const html = (await resp.text()).slice(0, 500000);
    const pick = re => { const m = re.exec(html); return m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 300) : ''; };
    const title = pick(/<title[^>]*>([^<]*)<\/title>/i);
    const keywords = pick(/<meta[^>]+name\s*=\s*["']keywords["'][^>]*content\s*=\s*["']([^"']*)["']/i)
      || pick(/<meta[^>]+content\s*=\s*["']([^"']*)["'][^>]*name\s*=\s*["']keywords["']/i);
    const description = pick(/<meta[^>]+name\s*=\s*["']description["'][^>]*content\s*=\s*["']([^"']*)["']/i)
      || pick(/<meta[^>]+content\s*=\s*["']([^"']*)["'][^>]*name\s*=\s*["']description["']/i);
    const domain = myHost.split(':')[0];
    const backlink = domain ? html.toLowerCase().includes(domain.toLowerCase()) : false;
    return { title, keywords, description, backlink };
  } catch {
    return null;
  } finally { clearTimeout(t); }
}

// 获取 TDK（表单「获取TDK」按钮）
app.get('/api/links/fetch-tdk', async (req, res) => {
  const domain = linkDomain(String(req.query.url || ''));
  if (!domain) return res.status(400).json({ error: '请填写正确的网址' });
  const got = await crawlLinkPage(`https://${domain}/`, req.headers.host || '');
  if (!got) return res.status(502).json({ error: '无法访问该网站，请确认网址可正常打开' });
  res.json({ domain, ...got });
});

// 提交友链申请：检测回链，命中自动过审，否则进入待审
app.post('/api/links/apply', async (req, res) => {
  const b = req.body || {};
  const domain = linkDomain(b.url || '');
  if (!domain) return res.status(400).json({ error: '请填写正确的网址' });
  if (/(\.gov|\.edu)/i.test(domain)) return res.status(400).json({ error: '该域名后缀不支持申请' });

  const exist = db.prepare('SELECT id, status FROM links WHERE url LIKE ?').get(`%${domain}%`);
  if (exist && exist.status === 'approved') return res.status(400).json({ error: '该站点已在友链列表中，无需重复提交' });

  const name = String(b.name || '').trim().slice(0, 50);
  if (!name) return res.status(400).json({ error: '请填写网站名称' });
  const keywords = String(b.keywords || '').trim().slice(0, 200);
  const description = String(b.description || '').trim().slice(0, 300);

  const got = await crawlLinkPage(`https://${domain}/`, req.headers.host || '');
  const backlink = !!(got && got.backlink);
  const title = (got && got.title) || '';
  const tdkKw = (got && got.keywords) || '';
  const tdkDesc = (got && got.description) || '';

  const status = backlink ? 'approved' : 'pending';
  const row = {
    name, url: `https://${domain}`, enabled: 1, status,
    title: title || name, keywords: keywords || tdkKw, description: description || tdkDesc
  };
  if (exist) {
    db.prepare('UPDATE links SET name=?,url=?,enabled=?,status=?,title=?,keywords=?,description=? WHERE id=?')
      .run(row.name, row.url, row.enabled, row.status, row.title, row.keywords, row.description, exist.id);
  } else {
    db.prepare('INSERT INTO links (name,url,enabled,status,title,keywords,description) VALUES (?,?,?,?,?,?,?)')
      .run(row.name, row.url, row.enabled, row.status, row.title, row.keywords, row.description);
  }
  favicon.getFavicon(domain).catch(() => {});
  if (status === 'approved') { enqueueBaidu([`${SITE_URL}/directory`], true); enqueueIndexNow([`${SITE_URL}/directory`], true); }
  res.json({
    ok: true, backlink, status,
    message: backlink
      ? '已检测到本站回链，友链审核自动通过，即刻展示！'
      : got
        ? '未检测到本站回链，申请已提交，站长审核通过后展示（建议先在本站可访问的位置加上本站链接）'
        : '网站暂时无法访问，申请已提交待站长人工审核'
  });
});

// 友链公开展示（仅审核通过且启用）
app.get('/api/links', (req, res) => {
  res.json(db.prepare("SELECT * FROM links WHERE enabled=1 AND status='approved' ORDER BY id DESC").all());
});

// ==================== 后台管理 API ====================

// 站点管理
app.get('/api/admin/sites', adminAuth, (req, res) => {
  res.json(db.prepare('SELECT * FROM sites ORDER BY sort ASC, id ASC').all());
});

app.post('/api/admin/sites', adminAuth, (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.domain) return res.status(400).json({ error: '名称与域名必填' });
  const r = db.prepare(`INSERT INTO sites (name,domain,intro,description,system,category,friend_link,logo,status,featured,sponsored,recommended,crawl_enabled,logo_color,sort,clicks)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    b.name, b.domain, b.intro || '', b.description || '', b.system || '卡易信', b.category || '卡券货源', b.friend_link || '', b.logo || '',
    b.status || 'online', +b.featured || 0, +b.sponsored || 0, b.recommended === undefined ? 1 : (+b.recommended || 0), +b.crawl_enabled || 0,
    b.logo_color || '#2b7fff', +b.sort || 0, 800 + Math.floor(Math.random() * 3200));
  favicon.getFavicon(String(b.domain)).catch(() => {}); // 预热图标缓存
  const newUrls = [`${SITE_URL}/site/${r.lastInsertRowid}`, `${SITE_URL}/sites`, `${SITE_URL}/`];
  enqueueBaidu(newUrls, true); enqueueIndexNow(newUrls, true);
  res.json({ ok: true, id: r.lastInsertRowid });
});

app.put('/api/admin/sites/:id', adminAuth, (req, res) => {
  const b = req.body || {};
  const fields = ['name','domain','intro','description','system','category','friend_link','logo','status','featured','sponsored','recommended','crawl_enabled','logo_color','sort'];
  const site = db.prepare('SELECT * FROM sites WHERE id=?').get(req.params.id);
  if (!site) return res.status(404).json({ error: '站点不存在' });
  const merged = { ...site, ...b };
  db.prepare(`UPDATE sites SET name=?,domain=?,intro=?,description=?,system=?,category=?,friend_link=?,logo=?,status=?,
    featured=?,sponsored=?,recommended=?,crawl_enabled=?,logo_color=?,sort=? WHERE id=?`).run(
    merged.name, merged.domain, merged.intro, merged.description, merged.system, merged.category || '卡券货源', merged.friend_link, merged.logo || '',
    merged.status, +merged.featured || 0, +merged.sponsored || 0, merged.recommended == null ? 1 : (+merged.recommended || 0), +merged.crawl_enabled || 0,
    merged.logo_color, +merged.sort || 0, req.params.id);
  if (merged.status === 'online') { enqueueBaidu([`${SITE_URL}/site/${req.params.id}`], true); enqueueIndexNow([`${SITE_URL}/site/${req.params.id}`, `${SITE_URL}/sites`], true); }
  res.json({ ok: true });
});

app.delete('/api/admin/sites/:id', adminAuth, (req, res) => {
  db.prepare('DELETE FROM sites WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// 黑名单：一键下架 + 关闭比价
app.post('/api/admin/sites/:id/blacklist', adminAuth, (req, res) => {
  db.prepare("UPDATE sites SET status='black', crawl_enabled=0, sponsored=0, featured=0, recommended=0 WHERE id=?").run(req.params.id);
  res.json({ ok: true, message: '已加入黑名单：自动关闭收录与比价抓取' });
});

app.post('/api/admin/sites/:id/restore', adminAuth, (req, res) => {
  db.prepare("UPDATE sites SET status='online' WHERE id=?").run(req.params.id);
  res.json({ ok: true, message: '已恢复上架（比价开关保持关闭，请手动开启）' });
});

// 提交审核
app.get('/api/admin/submissions', adminAuth, (req, res) => {
  res.json(db.prepare("SELECT * FROM submissions ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, id DESC").all());
});

app.post('/api/admin/submissions/:id/review', adminAuth, (req, res) => {
  const { action, reason = '' } = req.body || {}; // action: approve | reject
  const sub = db.prepare('SELECT * FROM submissions WHERE id=?').get(req.params.id);
  if (!sub) return res.status(404).json({ error: '申请不存在' });
  if (action === 'approve') {
    db.prepare("UPDATE submissions SET status='approved', reason='' WHERE id=?").run(sub.id);
    const desc = String(sub.description || '').trim() ? sanitize.sanitizeHtml(sub.description) : String(sub.intro || '');
    const dup = db.prepare('SELECT id FROM sites WHERE lower(domain)=lower(?) OR name=? LIMIT 1').get(sub.domain, sub.name);
    const pushUrls = [`${SITE_URL}/`, `${SITE_URL}/sites`];
    if (!dup) {
      const sr = db.prepare(`INSERT INTO sites (name,domain,intro,description,system,category,friend_link,logo,logo_color,clicks)
        VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(sub.name, sub.domain, sub.intro || sanitize.plainExcerpt(desc, 70), desc, sub.system || '卡易信', sub.category || '卡券货源', sub.friend_link || '', sub.logo || '', '#2b7fff', 800 + Math.floor(Math.random() * 3200));
      if (!sub.logo) favicon.getFavicon(String(sub.domain)).catch(() => {}); // 预热图标缓存
      if (sr && sr.changes) pushUrls.push(`${SITE_URL}/site/${sr.lastInsertRowid}`);
    }
    enqueueBaidu(pushUrls, true); enqueueIndexNow(pushUrls, true); // 新站点入首页与详情页，自动推送百度/必应/IndexNow
    return res.json({ ok: true, message: dup ? '已通过（站点库已存在同域名/同名站点，未重复添加）' : '已通过并加入站点库' });
  }
  if (action === 'reject') {
    if (!reason.trim()) return res.status(400).json({ error: '请填写驳回理由' });
    db.prepare("UPDATE submissions SET status='rejected', reason=? WHERE id=?").run(reason.trim(), sub.id);
    return res.json({ ok: true, message: '已驳回' });
  }
  res.status(400).json({ error: '无效操作' });
});

// 爬虫日志
app.get('/api/admin/crawler/logs', adminAuth, (req, res) => {
  const failOnly = req.query.fail === '1' ? 'WHERE ok=0' : '';
  const logs = db.prepare(`SELECT * FROM crawl_logs ${failOnly} ORDER BY id DESC LIMIT 100`).all();
  const stat = db.prepare(`SELECT COUNT(*) AS total, SUM(ok=0) AS fail FROM crawl_logs WHERE created_at > datetime('now','-1 day','localtime')`).get();
  res.json({ logs, stat: { total: stat.total || 0, fail: stat.fail || 0 }, cacheTtlMinutes: Math.round(crawler.CACHE_TTL_MS / 60000) });
});

// 公告管理
app.get('/api/admin/announcements', adminAuth, (req, res) => {
  res.json(db.prepare('SELECT * FROM announcements ORDER BY id DESC').all());
});
app.post('/api/admin/announcements', adminAuth, (req, res) => {
  const { title, content = '', enabled = 1 } = req.body || {};
  if (!title) return res.status(400).json({ error: '标题必填' });
  const r = db.prepare('INSERT INTO announcements (title,content,enabled) VALUES (?,?,?)').run(title, content, +enabled);
  res.json({ ok: true, id: r.lastInsertRowid });
});
app.put('/api/admin/announcements/:id', adminAuth, (req, res) => {
  const { title, content = '', enabled = 1 } = req.body || {};
  db.prepare('UPDATE announcements SET title=?,content=?,enabled=? WHERE id=?').run(title, content, +enabled, req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/announcements/:id', adminAuth, (req, res) => {
  db.prepare('DELETE FROM announcements WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// 广告横幅管理
app.get('/api/admin/banners', adminAuth, (req, res) => {
  res.json(db.prepare('SELECT * FROM banners ORDER BY sort ASC, id ASC').all());
});
app.post('/api/admin/banners', adminAuth, (req, res) => {
  const { text, tag = '推荐', link = '#', enabled = 1, sort = 0, old_price = '', price = '', cut = '', description = '', action = '去看看' } = req.body || {};
  if (!text) return res.status(400).json({ error: '广告文字必填' });
  const r = db.prepare('INSERT INTO banners (text,tag,link,enabled,sort,old_price,price,cut,description,action) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(text, tag, link, +enabled, +sort, old_price, price, cut, description, action || '去看看');
  res.json({ ok: true, id: r.lastInsertRowid });
});
app.put('/api/admin/banners/:id', adminAuth, (req, res) => {
  const { text, tag = '推荐', link = '#', enabled = 1, sort = 0, old_price = '', price = '', cut = '', description = '', action = '去看看' } = req.body || {};
  db.prepare('UPDATE banners SET text=?,tag=?,link=?,enabled=?,sort=?,old_price=?,price=?,cut=?,description=?,action=? WHERE id=?')
    .run(text, tag, link, +enabled, +sort, old_price, price, cut, description, action || '去看看', req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/banners/:id', adminAuth, (req, res) => {
  db.prepare('DELETE FROM banners WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// 友链管理
app.get('/api/admin/links', adminAuth, (req, res) => {
  res.json(db.prepare("SELECT * FROM links ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END, id DESC").all());
});
app.post('/api/admin/links', adminAuth, async (req, res) => {
  const { name, url, enabled = 1, status = 'approved' } = req.body || {};
  if (!name || !url) return res.status(400).json({ error: '名称与链接必填' });
  const fullUrl = normUrl(url);
  // 自动补全 TDK：没填标题/简介时抓对方首页
  let title = (req.body.title || '').trim();
  let keywords = (req.body.keywords || '').trim();
  let description = (req.body.description || '').trim();
  if (!title || !description) {
    const got = await crawlLinkPage(fullUrl, req.headers.host || '');
    if (got) {
      if (!title) title = got.title;
      if (!keywords) keywords = got.keywords;
      if (!description) description = got.description;
    }
  }
  const r = db.prepare("INSERT INTO links (name,url,enabled,status,title,keywords,description) VALUES (?,?,?,?,?,?,?)")
    .run(name, fullUrl, +enabled, status === 'pending' ? 'pending' : 'approved', title || name, keywords, description);
  favicon.getFavicon(linkDomain(fullUrl)).catch(() => {});
  res.json({ ok: true, id: r.lastInsertRowid, tdk: { title, keywords, description } });
});
app.put('/api/admin/links/:id', adminAuth, async (req, res) => {
  const { name, url, enabled = 1, status = 'approved' } = req.body || {};
  const fullUrl = normUrl(url);
  // 编辑时若清空了标题/简介，也自动补全
  let title = (req.body.title || '').trim();
  let keywords = (req.body.keywords || '').trim();
  let description = (req.body.description || '').trim();
  if ((!title || !description) && fullUrl) {
    const got = await crawlLinkPage(fullUrl, req.headers.host || '');
    if (got) {
      if (!title) title = got.title;
      if (!keywords) keywords = got.keywords;
      if (!description) description = got.description;
    }
  }
  db.prepare('UPDATE links SET name=?,url=?,enabled=?,status=?,title=?,keywords=?,description=? WHERE id=?')
    .run(name, fullUrl, +enabled, status === 'pending' ? 'pending' : 'approved', title || name, keywords, description, req.params.id);
  res.json({ ok: true });
});
// 一键补全 TDK：抓对方首页更新标题/关键词/简介
app.post('/api/admin/links/:id/fetch-tdk', adminAuth, async (req, res) => {
  const row = db.prepare('SELECT * FROM links WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: '友链不存在' });
  const got = await crawlLinkPage(row.url, req.headers.host || '');
  if (!got || (!got.title && !got.description)) return res.status(502).json({ error: '无法访问该网站，抓取失败' });
  db.prepare('UPDATE links SET title=?,keywords=?,description=? WHERE id=?')
    .run(got.title || row.name, got.keywords || row.keywords, got.description || row.description, row.id);
  res.json({ ok: true, ...got });
});
// 一键通过 / 驳回待审友链
app.post('/api/admin/links/:id/review', adminAuth, (req, res) => {
  const status = req.body && req.body.status === 'pending' ? 'pending' : 'approved';
  db.prepare('UPDATE links SET status=? WHERE id=?').run(status, req.params.id);
  if (status === 'approved') {
    const row = db.prepare('SELECT url FROM links WHERE id=?').get(req.params.id);
    if (row && row.url) { enqueueBaidu([`${SITE_URL}/directory`], true); enqueueIndexNow([`${SITE_URL}/directory`], true); }
  }
  res.json({ ok: true });
});
app.delete('/api/admin/links/:id', adminAuth, (req, res) => {
  db.prepare('DELETE FROM links WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// 举报/反馈列表
app.get('/api/admin/reports', adminAuth, (req, res) => {
  res.json(db.prepare('SELECT * FROM reports ORDER BY id DESC LIMIT 200').all());
});
app.post('/api/admin/reports/:id/resolve', adminAuth, (req, res) => {
  db.prepare("UPDATE reports SET status='resolved' WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

// ==================== SEO ====================

app.get('/robots.txt', (req, res) => {
  const ai = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'PerplexityBot', 'Applebot-Extended', 'Amazonbot'];
  const block = 'Allow: /\nDisallow: /admin.html\nDisallow: /api/\nDisallow: /go/\nDisallow: /report\nDisallow: /price-check/query\n';
  res.type('text/plain').send(
    'User-agent: *\n' + block + '\n' +
    ai.map(u => 'User-agent: ' + u + '\n' + block).join('\n') + '\n' +
    'Sitemap: ' + SITE_URL + '/sitemap.xml\n');
});

function sitemapUrls() {
  // 静态功能页内容稳定，用固定基线日期，避免"天天更新但内容没变"被判低质
  const BASE_DATE = '2026-12-22';
  const sites = db.prepare("SELECT id, created_at FROM sites WHERE status='online' ORDER BY id").all();
  // 首页/列表/友链目录的内容随站点数据变化，用最近一次站点收录时间作为 lastmod
  let latest = BASE_DATE;
  try {
    const m = db.prepare("SELECT MAX(created_at) m FROM sites WHERE status='online'").get();
    if (m && m.m) latest = String(m.m).slice(0, 10);
  } catch (_) {}
  return [
    { loc: `${SITE_URL}/`, changefreq: 'daily', priority: '1.0', lastmod: latest },
    { loc: `${SITE_URL}/sites`, changefreq: 'daily', priority: '0.9', lastmod: latest },
    { loc: `${SITE_URL}/price-check`, changefreq: 'weekly', priority: '0.8', lastmod: BASE_DATE },
    { loc: `${SITE_URL}/submit`, changefreq: 'monthly', priority: '0.5', lastmod: BASE_DATE },
    { loc: `${SITE_URL}/advertise`, changefreq: 'monthly', priority: '0.4', lastmod: BASE_DATE },
    { loc: `${SITE_URL}/privacy`, changefreq: 'monthly', priority: '0.3', lastmod: BASE_DATE },
    { loc: `${SITE_URL}/disclaimer`, changefreq: 'monthly', priority: '0.3', lastmod: BASE_DATE },
    { loc: `${SITE_URL}/about`, changefreq: 'monthly', priority: '0.4', lastmod: BASE_DATE },
    ...['腾讯视频','爱奇艺','优酷','芒果TV','哔哩哔哩','QQ音乐','网易云音乐','喜马拉雅','百度网盘','京东E卡','瑞幸咖啡','星巴克','肯德基','麦当劳','美团','盒马','山姆','淘宝闪购'].map(n => ({ loc: `${SITE_URL}/price-check/${encodeURIComponent(n)}`, changefreq: 'weekly', priority: '0.6', lastmod: BASE_DATE })),
    { loc: `${SITE_URL}/directory`, changefreq: 'weekly', priority: '0.6', lastmod: latest },
    ...sites.map(s => ({ loc: `${SITE_URL}/site/${s.id}`, changefreq: 'weekly', priority: '0.7', lastmod: String(s.created_at || '').slice(0, 10) || BASE_DATE }))
  ];
}
app.get('/sitemap.xml', (req, res) => {
  const urls = sitemapUrls();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>`;
  res.type('application/xml').send(xml);
});

// ==================== Sitemap Ping：通知各搜索引擎来抓取 sitemap ====================
// 让百度/必应/谷歌/Yandex/Seznam 主动发现站点更新，补齐"主动推送"之外的收录通道
const SITEMAP_PING_TARGETS = [
  'https://www.baidu.com/sitemap?site=',
  'https://www.bing.com/ping?sitemap=',
  'https://www.google.com/ping?sitemap=',
  'https://yandex.com/ping?sitemap=',
  'https://search.seznam.cz/ping?sitemap='
];
let sitemapPingLast = null;
function pingSitemaps() {
  const url = encodeURIComponent(SITE_URL + '/sitemap.xml');
  const results = [];
  return Promise.all(SITEMAP_PING_TARGETS.map(base =>
    fetch(base + url, { method: 'GET', signal: AbortSignal.timeout(8000) })
      .then(r => results.push({ engine: base.split('/')[2], ok: r.ok }))
      .catch(e => results.push({ engine: base.split('/')[2], ok: false, err: String(e && e.message || e).slice(0, 80) }))
  )).then(() => {
    sitemapPingLast = { at: baiduNow(), results };
    console.log('[sitemap ping] ' + JSON.stringify(results));
    return results;
  });
}
app.post('/api/admin/seo/ping', adminAuth, (req, res) => {
  pingSitemaps().then(r => res.json({ ok: true, results: r })).catch(e => res.status(500).json({ error: e.message }));
});

// 兜底：HTML 页面 404 提示
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: '接口不存在' });
  return pages.notFound(req, res);
});

// 数据库自动同步回 GitHub（跨部署持久化；需 GITHUB_PUSH_TOKEN 环境变量）
const persist = require('./persist');

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ 卡券货源导航站已启动: http://localhost:${PORT}`);
  console.log(`   后台管理: http://localhost:${PORT}/admin.html  (账号 ${ADMIN_USER})`);
  // 启动后自动补全友链 TDK（不阻塞）
  setTimeout(() => enrichLinks().then(() => console.log('✅ 友链 TDK 自动补全完成')).catch(() => {}), 1500);
  // 性能：预热首页热门品牌关键词的比价缓存，之后每 20 分钟刷新一轮（用户点热门查价秒开）
  const HOT_KEYWORDS = ['腾讯视频会员', '爱奇艺会员', '优酷会员', '芒果TV会员', '哔哩哔哩会员', 'QQ音乐会员', '网易云音乐会员', '喜马拉雅会员', '百度网盘会员', '京东E卡', '瑞幸咖啡', '星巴克', '肯德基', '麦当劳', '美团外卖', '盒马', '山姆', '淘宝闪购'];
  const runWarm = () => crawler.prewarm(HOT_KEYWORDS, 800)
    .then(n => { if (n) console.log(`比价缓存预热完成（${n} 个关键词）`); })
    .catch(() => {});
  setTimeout(runWarm, 10000);
  setInterval(runWarm, 20 * 60 * 1000).unref();
  // 性能：定时清理抓取日志，只保留最近 3000 条，避免表无限膨胀拖慢查询
  const pruneCrawlLogs = () => {
    try { db.prepare('DELETE FROM crawl_logs WHERE id NOT IN (SELECT id FROM crawl_logs ORDER BY id DESC LIMIT 3000)').run(); } catch (_) {}
  };
  pruneCrawlLogs();
  setInterval(pruneCrawlLogs, 6 * 3600 * 1000).unref();
  // 百度自动推送：启动后把全部页面加入队列，按每日配额自动分期推送；内容更新时自动插队
  try {
    const n = enqueueBaidu(sitemapUrls().map(u => u.loc), false);
    if (n) console.log('百度自动推送：新入队 ' + n + ' 个页面');
    scheduleBaiduFlush(15000);
  } catch (e) { console.log('百度自动推送初始化失败：' + e.message); }
  setInterval(() => { baiduPauseUntil = 0; scheduleBaiduFlush(1500); }, 6 * 3600 * 1000).unref();
  // IndexNow 自动推送：启动补推未完成队列（首次会把全部页面推给必应/Yandex/Naver/Seznam 等），新内容即时推送
  try {
    const n2 = enqueueIndexNow(sitemapUrls().map(u => u.loc), false);
    if (n2) console.log('IndexNow 自动推送：新入队 ' + n2 + ' 个页面');
    scheduleIndexNowFlush(20000);
  } catch (e) { console.log('IndexNow 自动推送初始化失败：' + e.message); }
  setInterval(() => { inxPauseUntil = 0; scheduleIndexNowFlush(1500); }, 3600 * 1000).unref();
  // 每天重新提交一次内容会变化的页面（首页/列表/友链目录）给 IndexNow
  setInterval(() => {
    try {
      const daily = [`${SITE_URL}/`, `${SITE_URL}/sites`, `${SITE_URL}/directory`];
      const n3 = enqueueIndexNow(daily, true);
      if (n3) console.log('IndexNow 每日增量：入队 ' + n3 + ' 个页面');
    } catch (_) {}
  }, 24 * 3600 * 1000).unref();
  // Sitemap Ping：启动后延迟通知各搜索引擎，之后每 7 天通知一次（勿频繁，避免被视为 spam）
  setTimeout(() => pingSitemaps().catch(() => {}), 30000);
  setInterval(() => pingSitemaps().catch(() => {}), 7 * 24 * 3600 * 1000).unref();
  // 启用数据库持久化同步
  persist.start();
});
