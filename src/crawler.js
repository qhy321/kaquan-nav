/**
 * 比价爬虫引擎
 * - 输入关键词，遍历所有开启比价且在线的站点
 * - 拼接对方前台搜索 URL -> GET/POST -> 预设选择器/接口提取商品标题/价格/库存
 * - 同关键词缓存 4 分钟（3-5 分钟区间内），并发限制 10，单站超时 5 秒
 * - 关键词无匹配时自动去掉「会员/月卡/直充…」等后缀重试（如 山姆会员 -> 山姆）
 * - 区分「站点未响应」与「站点无匹配商品」；仅未响应标记 crawl_status=fail
 */
const cheerio = require('cheerio');
const rules = require('./rules');
const db = require('./db');

const CACHE_TTL_MS = 4 * 60 * 1000;   // 同关键词缓存 4 分钟（3~5 分钟区间）
const STALE_TTL_MS = 30 * 60 * 1000;  // 过期 30 分钟内先返回旧结果 + 后台静默刷新（SWR）
const CONCURRENCY = 14;               // 并发请求上限
const TIMEOUT_MS = 5000;              // 单站超时 5 秒
const MAX_ITEMS_PER_SITE = 10;        // 每站最多取前 N 条

const cache = new Map();      // kw -> { ts, data }
const inflight = new Map();   // kw -> Promise（同关键词并发请求合并）

function normalizeUrl(domain) {
  let u = String(domain || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u.replace(/\/+$/, '');
}

/** 品类同义词组：命中任一词时，把同组别名也纳入降级词（提升餐饮/话费等非影视货盘的命中率） */
const SYN_GROUPS = [
  ['腾讯视频', '腾讯'],
  ['爱奇艺', '奇艺'],
  ['优酷', 'youku'],
  ['芒果TV', '芒果'],
  ['哔哩哔哩', 'B站', 'bilibili'],
  ['网易云音乐', '网易云', '黑胶'],
  ['QQ音乐', 'qq音乐'],
  ['麦当劳', '麦麦', 'mcd'],
  ['肯德基', 'KFC', '肯德基'],
  ['星巴克', '星爸爸', 'starbucks'],
  ['瑞幸', 'luckin'],
  ['咖啡', 'coffee'],
  ['美团', '美团外卖', '美团红包'],
  ['饿了么', 'eleme'],
  ['话费', '话费充值', '手机充值'],
  ['京东E卡', '京东卡', 'E卡'],
  ['流量充值', '流量', '话费'],
];

/** 关键词降级：主关键词无匹配时，逐级去规格后缀 + 品类同义词扩展 */
function keywordVariants(kw) {
  const out = [kw];
  const push = s => { s = String(s || '').trim(); if (s && s.length >= 2 && !out.includes(s)) out.push(s); };
  // 1) 去规格后缀
  const SUF = /(会员卡|会员|月卡|季卡|年卡|周卡|日卡|直充|代充|兑换码|卡密|礼品卡|购物卡|优惠券|代金券|e卡)$/i;
  let cur = kw;
  for (let i = 0; i < 2; i++) {
    const next = cur.replace(SUF, '').trim();
    if (next && next !== cur && next.length >= 2 && !out.includes(next)) { out.push(next); cur = next; }
    else break;
  }
  // 2) 品类同义词扩展：命中组内任一词则加入同组别名（最多补 4 个，控制请求量）
  const base = out.join(' ').toLowerCase();
  let added = 0;
  for (const g of SYN_GROUPS) {
    if (added >= 4) break;
    if (g.some(s => base.includes(s.toLowerCase()))) {
      for (const s of g) { if (added >= 4) break; push(s); added++; }
    }
  }
  return out;
}

/** 单次请求，返回 { ok, status, text, setCookies } */
async function fetchOnce(url, { method, headers, body }, signal, cookie) {
  const h = { ...headers };
  if (cookie) h['Cookie'] = cookie;
  const res = await fetch(url, { method, signal, redirect: 'follow', headers: h, body });
  return { ok: res.ok, status: res.status, text: await res.text(), setCookies: res.headers.getSetCookie ? res.headers.getSetCookie() : [] };
}

/**
 * 带超时的请求（仅公开前台入口，不携带任何凭据）。
 * 自动处理部分发卡站的 JS 跳转门禁：首次访问返回 redirectjs_sign 跳转脚本，
 * 需携带会话 Cookie 访问门禁 URL 后再重试原请求。
 */
async function fetchPage(url, { method = 'GET', contentType, body, extraHeaders } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Accept': 'text/html,application/json,*/*',
      ...(extraHeaders || {})
    };
    let bodyStr = body;
    if (bodyStr) {
      const MIME = { form: 'application/x-www-form-urlencoded', json: 'application/json' };
      headers['Content-Type'] = MIME[contentType] || contentType || 'application/x-www-form-urlencoded';
    }
    let r = await fetchOnce(url, { method, headers, body: bodyStr }, ctrl.signal, '');
    // ---- JS 门禁闯关：识别跳转脚本，带 Cookie 走一遍门禁再重试 ----
    const m = /redirectjs_sign=([A-Za-z0-9]+)(?:\\u0026|&|&amp;)redirectjs_time=(\d+)/.exec(r.text || '');
    if (m && r.text.length < 1000) {
      const origin = new URL(url).origin;
      const cookies = r.setCookies.slice();
      try {
        const g = await fetchOnce(`${origin}/?redirectjs_sign=${m[1]}&redirectjs_time=${m[2]}`,
          { method: 'GET', headers }, ctrl.signal, cookies.join('; '));
        cookies.push(...g.setCookies);
      } catch { /* 门禁失败不影响后续重试 */ }
      r = await fetchOnce(url, { method, headers, body: bodyStr }, ctrl.signal, cookies.join('; '));
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!r.text || r.text.length < 20) throw new Error('返回内容为空');
    return r.text;
  } finally {
    clearTimeout(timer);
  }
}

/** 用预设规则解析单个站点 */
function parseWithRule(rule, html) {
  const $ = cheerio.load(html);
  const items = [];
  $(rule.item).each((_, el) => {
    if (items.length >= MAX_ITEMS_PER_SITE) return false;
    const node = $(el);
    const title = node.find(rule.title).first().text().trim();
    const price = node.find(rule.price).first().text().trim();
    let stock = node.find(rule.stock).first().text().trim();
    let href = '';
    const a = node.is('a') ? node : node.find(rule.link).first();
    if (a.length) {
      href = a.attr('href') || '';
      try { href = new URL(href, 'about:blank').href.replace('about:blank', ''); } catch { /* keep */ }
    }
    if (title && price) {
      const num = parseFloat(price.replace(/[^\d.]/g, ''));
      items.push({ title: title.slice(0, 80), price: price.slice(0, 40), priceNum: isNaN(num) ? 0 : num, stock: stock || '未知', url: href });
    }
  });
  return items;
}

/** 抓取并解析单个站点，写日志、更新站点抓取状态 */
async function crawlSite(site, keyword) {
  const t0 = Date.now();
  const rule = rules[site.system];
  const finish = async (ok, msg, items = [], responded = ok) => {
    const cost = Date.now() - t0;
    try { db.prepare('UPDATE sites SET crawl_status=? WHERE id=?').run(responded ? 'ok' : 'fail', site.id); } catch (e) {}
    try {
      if (!site._logSkip) db.prepare('INSERT INTO crawl_logs (keyword, site_id, site_name, ok, msg, item_count, cost_ms) VALUES (?,?,?,?,?,?,?)')
        .run(keyword, site.id, site.name, ok ? 1 : 0, msg, items.length, cost);
    } catch (e) {}
    return { site_id: site.id, site_name: site.name, system: site.system, ok, responded: !!responded, msg, cost_ms: cost, items };
  };

  if (!rule) return finish(false, `未配置 [${site.system}] 的解析规则`, [], false);
  const base = normalizeUrl(site.domain);
  if (!base) return finish(false, '站点域名无效', [], false);

  const variants = keywordVariants(keyword);

  // ---- API 型规则：请求前台页面自身使用的公开 JSON 接口 ----
  if (rule.type === 'api') {
    let emptyAll = true;
    for (const kw of variants) {
      let text;
      try {
        text = await fetchPage(rule.searchUrl(base, kw), {
          method: rule.method || 'POST',
          contentType: rule.contentType,
          body: rule.body(kw),
          extraHeaders: typeof rule.headers === 'function' ? rule.headers(kw) : rule.headers
        });
      } catch (e) {
        return finish(false, e.name === 'AbortError' ? `请求超时(>${TIMEOUT_MS / 1000}s)` : `请求失败: ${e.message}`, [], false);
      }
      let items;
      try {
        items = rule.parse(JSON.parse(text), base).slice(0, MAX_ITEMS_PER_SITE);
      } catch (e) {
        return finish(false, `解析失败: ${e.message}`, [], false);
      }
      if (items.length) return finish(true, `抓取成功 ${items.length} 条`, items, true);
      emptyAll = false; // 接口正常响应，只是该关键词无匹配
    }
    return finish(false, '接口无匹配商品', [], true);
  }

  // ---- HTML 型规则：GET 前台搜索页 + 选择器提取 ----
  for (const kw of variants) {
    let html;
    try {
      html = await fetchPage(rule.searchUrl(base, kw));
    } catch (e) {
      return finish(false, e.name === 'AbortError' ? `请求超时(>${TIMEOUT_MS / 1000}s)` : `请求失败: ${e.message}`, [], false);
    }
    try {
      const items = parseWithRule(rule, html);
      if (items.length) return finish(true, `抓取成功 ${items.length} 条`, items, true);
    } catch (e) {
      return finish(false, `解析失败: ${e.message}`, [], false);
    }
  }
  return finish(false, '未匹配到商品（可能规则需要更新）', [], true);
}

/** 简单并发池 */
async function runPool(tasks, limit) {
  const out = new Array(tasks.length);
  let idx = 0;
  const worker = async () => {
    while (idx < tasks.length) {
      const i = idx++;
      out[i] = await tasks[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return out;
}

/** 真正执行一次全站抓取（不读写缓存） */
async function compute(keyword, opts) {
  const sites = db.prepare(
    "SELECT id, name, domain, system FROM sites WHERE crawl_enabled=1 AND status='online'"
  ).all();
  if (opts && opts.logSkip) for (const s of sites) s._logSkip = true;
  const results = await runPool(sites.map(s => () => crawlSite(s, keyword)), CONCURRENCY);

  const ok = results.filter(r => r.ok).length;
  const fail = results.filter(r => !r.ok && !r.responded).length;
  const empty = results.filter(r => !r.ok && r.responded).length;

  return {
    cached: false,
    keyword,
    results,
    summary: { total: results.length, ok, empty, fail }
  };
}

function storeCache(keyword, data) {
  cache.set(keyword, { ts: Date.now(), data });
  // 清理过期缓存，避免内存膨胀
  const now = Date.now();
  for (const [k, v] of cache) if (now - v.ts > STALE_TTL_MS) cache.delete(k);
}

/** 同关键词并发合并：同一关键词同时有多个请求时只抓一次 */
function launch(keyword) {
  let p = inflight.get(keyword);
  if (!p) {
    const job = compute(keyword)
      .then(d => { storeCache(keyword, d); return d; });
    p = job;
    inflight.set(keyword, p);
    job.catch(() => {}).finally(() => {
      if (inflight.get(keyword) === p) inflight.delete(keyword);
    });
  }
  return p;
}

/** 后台静默刷新（stale-while-revalidate），失败不影响当前请求 */
function refreshInBackground(keyword) {
  if (inflight.has(keyword)) return;
  try { launch(keyword).catch(() => {}); } catch (_) {}
}

/**
 * 主入口：关键词比价
 * 返回 { cached, keyword, results, summary: { total, ok, empty, fail } }
 * 缓存策略：
 *  - 4 分钟内：直接命中
 *  - 4~30 分钟：先返回旧结果（秒开），同时后台静默刷新（SWR）
 *  - 超过 30 分钟 / 未命中：现抓（同关键词并发请求会合并成一次）
 */
async function compare(keyword) {
  keyword = String(keyword || '').trim().slice(0, 50);
  if (!keyword) return { cached: false, keyword: '', results: [], summary: { total: 0, ok: 0, empty: 0, fail: 0 } };

  const hit = cache.get(keyword);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
    return { ...hit.data, cached: true };
  }
  if (hit && Date.now() - hit.ts < STALE_TTL_MS) {
    refreshInBackground(keyword);
    return { ...hit.data, cached: true, stale: true };
  }
  return launch(keyword);
}

/** 预热热门关键词：启动后串行抓一遍（间隔 gapMs，避免瞬间冲击货源站），已有新鲜缓存的跳过 */
async function prewarm(keywords, gapMs = 800) {
  const list = Array.isArray(keywords) ? keywords : [];
  let warmed = 0;
  for (const raw of list) {
    const keyword = String(raw || '').trim().slice(0, 50);
    if (!keyword) continue;
    const hit = cache.get(keyword);
    if (hit && Date.now() - hit.ts < CACHE_TTL_MS) continue;
    try { await launch(keyword); warmed++; } catch (_) {}
    if (gapMs > 0) await new Promise(r => setTimeout(r, gapMs));
  }
  return warmed;
}

module.exports = { compare, prewarm, fetchPage, CACHE_TTL_MS, keywordVariants };
