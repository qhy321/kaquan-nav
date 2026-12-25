/**
 * 前台页面（服务端渲染）
 * 功能与细节参照同行「卡券集市」：干净 URL、首屏 SSR、站点目录（排序/分类/分页/局部刷新）、
 * 站点详情（访问确认弹窗 + 5 秒倒计时）、批量查价（包含/排除/排序/分页）、
 * 提交收录（图标上传/富文本清洗预览/自动获取）、广告合作（预订广告位弹窗）、隐私政策、免责声明。
 */
const fs = require('fs');
const path = require('path');
const { createUi, BRANDS, CATEGORIES, DEFAULT_KEYWORDS } = require('./ui');
const { sanitizeHtml, isHtml, plainExcerpt } = require('./sanitize');
const COMPARE_JS = fs.readFileSync(path.join(__dirname, 'compare.client.js'), 'utf8');
const SUBMIT_JS = fs.readFileSync(path.join(__dirname, 'submit.client.js'), 'utf8');

module.exports = function createPages({ db, SITE_URL, contactEmail, contactQr, xHandle }) {
  const ui = createUi({ SITE_URL, contactEmail, contactQr, xHandle });
  const { esc, strip, trunc, fmt, jsonLd, hostOf, siteHomeUrl, logoHtml, brandIcon, ICONS, shell } = ui;
  const SITE_HOST = ui.SITE_HOST;

  // ---------- 数据查询 ----------
  function normSort(s) {
    s = String(s || '').trim();
    return ['recommend', 'popular', 'latest'].includes(s) ? s : 'recommend';
  }
  function categoryFromQuery(query) {
    // 站点分类筛选已下线（导航只保留全部站点），旧分类 URL 统一按全部站点展示
    return '';
  }
  function keywordFromQuery(query) {
    return String((query && (query.keyword || query.q)) || '').trim();
  }
  function categoryCounts() {
    const rows = db.prepare("SELECT category, COUNT(*) AS c FROM sites WHERE status='online' GROUP BY category").all();
    const map = {};
    let total = 0;
    for (const r of rows) {
      const k = r.category || '卡券货源';
      map[k] = (map[k] || 0) + r.c;
      total += r.c;
    }
    return { map, total };
  }
  function querySites(opt) {
    const q = String(opt.q || '').trim();
    const category = String(opt.category || '').trim();
    const sort = normSort(opt.sort);
    const size = opt.size || 24;
    const where = ["status='online'"];
    const args = [];
    if (q) {
      where.push('(name LIKE ? OR domain LIKE ? OR intro LIKE ? OR description LIKE ?)');
      const kw = '%' + q + '%';
      args.push(kw, kw, kw, kw);
    }
    if (category) {
      where.push('category = ?');
      args.push(category);
    }
    const w = where.join(' AND ');
    const total = db.prepare(`SELECT COUNT(*) AS c FROM sites WHERE ${w}`).get(...args).c;
    const pages = Math.max(1, Math.ceil(total / size));
    const p = Math.min(Math.max(1, parseInt(opt.page, 10) || 1), pages);
    let order = 'featured DESC, sort ASC, id ASC';
    if (sort === 'popular') order = 'clicks DESC, sort ASC, id ASC';
    else if (sort === 'latest') order = 'id DESC';
    const list = db.prepare(`SELECT id,name,domain,intro,system,category,featured,sponsored,crawl_enabled,clicks,logo_color,logo
      FROM sites WHERE ${w} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, size, (p - 1) * size);
    return { total, pages, page: p, list };
  }
  function buildHref(path, params, hash) {
    const usp = new URLSearchParams();
    if (params.q) usp.set('q', params.q);
    if (params.category) usp.set('category', params.category);
    if (params.sort && params.sort !== 'recommend') usp.set('sort', params.sort);
    if (params.page && +params.page > 1) usp.set('page', params.page);
    const qs = usp.toString();
    return path + (qs ? '?' + qs : '') + (hash || '');
  }

  // ---------- 站点卡片 / 目录 / 分页 ----------
  function cardHtml(s) {
    return `<a class="site-card" href="/site/${s.id}">
  ${logoHtml(s, 'logo logo-card')}
  <div class="site-copy">
    <div><strong>${esc(s.name)}</strong><span class="views" title="访问量">${ICONS.eye} ${fmt(s.clicks)}</span></div>
    <p>${esc(trunc(s.intro || '暂无简介', 60))}</p>
  </div>
</a>`;
  }
  function pagerHtml(data, path, query, hash) {
    if (data.pages <= 1) return '';
    const mk = (p, label, cls, aria) => `<a class="pg${cls ? ' ' + cls : ''}" href="${buildHref(path, { ...query, page: p }, hash)}" data-page${aria ? ' aria-label="' + aria + '"' : ''}>${label}</a>`;
    const parts = [];
    if (data.page > 1) parts.push(mk(data.page - 1, '‹', 'prev', '上一页'));
    const nums = new Set([1, data.pages, data.page - 1, data.page, data.page + 1]);
    if (data.page <= 2) { nums.add(2); nums.add(3); }
    if (data.page >= data.pages - 1) { nums.add(data.pages - 1); nums.add(data.pages - 2); }
    const arr = [...nums].filter(n => n >= 1 && n <= data.pages).sort((a, b) => a - b);
    let prev = 0;
    for (const n of arr) {
      if (prev && n - prev > 1) parts.push('<span class="pg dots" aria-hidden="true">…</span>');
      if (n === data.page) parts.push(`<a class="pg on" href="${buildHref(path, { ...query, page: n }, hash)}" data-page aria-current="page">${n}</a>`);
      else parts.push(mk(n, n));
      prev = n;
    }
    if (data.page < data.pages) parts.push(mk(data.page + 1, '›', 'next', '下一页'));
    return `<nav class="paginator" aria-label="站点分页">${parts.join('')}</nav>`;
  }
  function directoryHtml(opt) {
    const path = opt.path;
    const hash = opt.hash || '';
    const q = opt.q || '';
    const category = opt.category || '';
    const sort = normSort(opt.sort);
    const data = querySites({ q, category, sort, page: opt.page, size: 24 });
    const cc = categoryCounts();
    const base = { q, category, sort };
    const sortLink = (k, label) => `<a class="${sort === k ? 'on' : ''}" href="${buildHref(path, { ...base, sort: k }, hash)}" data-filter${sort === k ? ' aria-current="true"' : ''}>${label}</a>`;
    const catNames = CATEGORIES.concat(Object.keys(cc.map).filter(x => !CATEGORIES.includes(x)));
    const tabs = [`<a class="${!category ? 'on' : ''}" href="${buildHref(path, { ...base, category: '' }, hash)}" data-filter${!category ? ' aria-current="true"' : ''}>全部 <span>${cc.total}</span></a>`]
      .concat(catNames.map(c => `<a class="${category === c ? 'on' : ''}" href="${buildHref(path, { ...base, category: c }, hash)}" data-filter${category === c ? ' aria-current="true"' : ''}>${esc(c)} <span>${cc.map[c] || 0}</span></a>`)).join('');
    const cards = data.list.length ? data.list.map(cardHtml).join('\n') : `<div class="empty">${q ? '没有找到与「' + esc(q) + '」相关的站点' : '该分类暂无站点'}</div>`;
    return `<section id="directory" class="home-container directory" aria-label="站点导航">
  <div class="directory-head">
    <h2>${ICONS.spark} 站点导航</h2>
    <div class="sorts" aria-label="排列方式">${sortLink('recommend', '综合推荐')}${sortLink('popular', '人气最高')}${sortLink('latest', '最新收录')}</div>
  </div>
  <div class="site-grid">${cards}</div>
  ${pagerHtml(data, path, { ...base }, hash)}
</section>`;
  }

  // ---------- 首页组件 ----------
  function heroArt() {
    return `<svg class="hero-svg" viewBox="0 0 420 260" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="hg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7db4ff"/><stop offset="1" stop-color="#2b7fff"/></linearGradient>
    <linearGradient id="hg2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffd166"/><stop offset="1" stop-color="#ff9f43"/></linearGradient>
  </defs>
  <circle cx="330" cy="70" r="86" fill="#dbeafe"/>
  <circle cx="70" cy="190" r="52" fill="#e0edff"/>
  <ellipse cx="215" cy="236" rx="150" ry="14" fill="#c7d9f5" opacity=".55"/>
  <g transform="rotate(-7 210 130)">
    <rect x="86" y="72" width="256" height="142" rx="18" fill="url(#hg1)"/>
    <rect x="108" y="98" width="86" height="16" rx="8" fill="#fff" opacity=".92"/>
    <rect x="108" y="126" width="126" height="10" rx="5" fill="#fff" opacity=".55"/>
    <rect x="108" y="144" width="96" height="10" rx="5" fill="#fff" opacity=".38"/>
    <circle cx="302" cy="146" r="38" fill="#fff" opacity=".96"/>
    <text x="302" y="160" font-size="40" font-weight="800" text-anchor="middle" fill="#2b7fff">%</text>
    <circle cx="126" cy="188" r="6" fill="#ffd166"/><circle cx="146" cy="188" r="6" fill="#ff8a3d"/>
  </g>
  <g transform="rotate(6 210 130)">
    <rect x="150" y="18" width="176" height="74" rx="14" fill="#fff" stroke="#dbe7ff"/>
    <text x="168" y="48" font-size="19" font-weight="800" fill="#2b7fff">¥ 卡券货源</text>
    <text x="168" y="72" font-size="13" fill="#7b8aa6">影音会员 · 餐饮代下 · 生活缴费</text>
  </g>
  <g transform="translate(18 34)"><rect x="0" y="0" width="64" height="40" rx="10" fill="#fff" stroke="#dbe7ff"/><text x="32" y="26" font-size="15" font-weight="800" text-anchor="middle" fill="#ff9f43">直充</text></g>
  <g transform="translate(330 206)"><rect x="0" y="0" width="70" height="38" rx="10" fill="url(#hg2)"/><text x="35" y="25" font-size="15" font-weight="800" text-anchor="middle" fill="#fff">比价</text></g>
  <text x="44" y="116" font-size="24" fill="#ffb020">✦</text>
  <text x="382" y="52" font-size="20" fill="#8fb7ff">✦</text>
</svg>`;
  }
  function priceStripHtml() {
    const mk = (b, dup) => `<a class="brand-link" href="/price-check/${encodeURIComponent(b.name)}" title="${esc(b.name)}查价"${dup ? ' tabindex="-1" aria-hidden="true"' : ''}>${brandIcon(b)}<span>${esc(b.name)}</span></a>`;
    const items = BRANDS.map(b => mk(b, false)).join('');
    const dupItems = BRANDS.map(b => mk(b, true)).join('');
    return `<section class="price-strip" aria-label="热门查价">
  <a href="/price-check" class="strip-heading">${ICONS.card}<span>热门查价</span></a>
  <div class="brand-window" id="priceShortcuts" role="group" aria-label="选择卡券品牌">
    <div class="brand-track">${items}${dupItems}</div>
  </div>
  <button class="brand-toggle" id="brandToggle" type="button" aria-label="暂停滚动" aria-pressed="false">${ICONS.pause}</button>
  <a class="strip-more" href="/price-check">全部查价 ${ICONS.chev}</a>
</section>`;
  }
  function activityHtml() {
    let b = null;
    try { b = db.prepare('SELECT * FROM banners WHERE enabled=1 ORDER BY sort ASC, id ASC LIMIT 1').get(); } catch (e) {}
    if (!b) return '';
    let link = String(b.link || '#').trim() || '#';
    if (/^#\//.test(link)) link = link.slice(1);
    const external = /^https?:\/\//i.test(link);
    const parts = [];
    parts.push('<span class="ad-label">广告</span>');
    parts.push(`<span class="offer-label">⚡ ${esc(b.tag || '推荐')}</span>`);
    parts.push(`<strong>${esc(b.text || '')}</strong>`);
    if (b.old_price) parts.push(`<s>${esc(b.old_price)}</s>`);
    if (b.price) parts.push(`<b><small>¥</small>${esc(b.price)}</b>`);
    if (b.cut) parts.push(`<span class="offer-cut">${esc(b.cut)}</span>`);
    if (b.description) parts.push(`<span class="offer-description">${esc(b.description)}</span>`);
    parts.push(`<span class="offer-action">${esc(b.action || '去看看')} ${ICONS.chev}</span>`);
    return `<a class="activity" href="${esc(link)}"${external ? ' target="_blank" rel="sponsored nofollow noopener"' : ''}>${parts.join('\n    ')}</a>`;
  }
  function promotionsHtml() {
    let rows = [];
    try { rows = db.prepare("SELECT id,name,domain,intro,logo,logo_color FROM sites WHERE status='online' AND sponsored=1 ORDER BY sort ASC, id ASC LIMIT 10").all(); } catch (e) {}
    if (!rows.length) return '';
    const cards = rows.map((s, i) => `<a class="sponsor" data-slot="${i + 1}" href="/site/${s.id}" title="${esc(s.name)} · ${esc(trunc(s.intro || '', 40))}">
  <div class="sponsor-body">
    <span class="sponsor-mark">${logoHtml(s, 'logo-sponsor')}</span>
    <strong>${esc(s.name)}</strong>
    <small>${esc(trunc(s.intro || '卡券货源站点', 40))}</small>
  </div>
  <span class="ad-label">广告</span>
</a>`);
    const activity = activityHtml();
    return `<section class="promotions" aria-label="广告">
  <div class="sponsors">${cards.join('\n')}</div>
  ${activity}
</section>`;
  }
  function noticeHtml() {
    const ann = db.prepare("SELECT title,content FROM announcements WHERE enabled=1 ORDER BY id DESC LIMIT 1").get();
    if (!ann) return '';
    return `<div class="notice-bar"><span class="n-tag">📢 公告</span><span class="n-txt">${esc(ann.title)}</span><a href="/about#disclaimer">查看详情 →</a></div>`;
  }
  function homeLinksHtml() {
    let rows = [];
    try { rows = db.prepare("SELECT id,name,url,description FROM links WHERE enabled=1 AND status='approved' ORDER BY id DESC").all(); } catch (e) {}
    if (!rows.length) return '';
    const items = rows.map(l => {
      let host = '';
      const u = /^https?:\/\//i.test(l.url) ? l.url : 'https://' + l.url;
      try { host = new URL(u).hostname; } catch (e) {}
      return '<a class="flink" href="' + esc(l.url) + '" target="_blank" rel="nofollow noopener" title="' + esc(l.description || l.name || '') + '"><span class="bico bico-xs"><b>' + esc(String(l.name || '?').slice(0, 1)) + '</b><img src="/api/favicon?domain=' + encodeURIComponent(host) + '" alt="" loading="lazy" onerror="this.remove()"></span>' + esc(l.name) + '</a>';
    }).join('');
    return '<div class="home-container"><div class="flinks"><span class="flinks-t">🔗 友情链接</span>' + items + '<a class="flinks-more" href="/directory">申请友链 →</a></div></div>';
  }

  // ---------- 页面：首页 ----------
  function home(req, res) {
    const q = keywordFromQuery(req.query);
    const category = categoryFromQuery(req.query);
    const sort = normSort(req.query.sort);
    const page = parseInt(req.query.page, 10) || 1;
    const cc = categoryCounts();
    const total = cc.total;
    const dir = querySites({ q, category, sort, page, size: 24 });
    const kw = '卡券货源,卡券批发,卡券直充,虚拟卡券,权益货源,发卡站导航,卡券货源导航,卡易信,卡商云,卡速售,卡卡云,优权益';
    const title = `卡券货源导航 - 一手虚拟卡券、数字权益货源平台推荐导航`;
    const desc = `汇聚全网正规卡券货源平台，提供虚拟卡券、影视会员卡券、餐饮卡券等，支持卡券货源直充、批量查价与实时报价对比。已收录${total}个卡券货源、权益货源与发卡建站站点，仅做导航比价，不卖货、不接触卡密，交易均跳转第三方网站。`;
    const homeLd = jsonLd({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite', name: '卡券货源导航', url: SITE_URL + '/',
          potentialAction: { '@type': 'SearchAction', target: SITE_URL + '/sites?q={search_term_string}', 'query-input': 'required name=search_term_string' }
        },
        {
          '@type': 'ItemList', name: '卡券货源站点推荐',
          itemListElement: dir.list.slice(0, 10).map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name, url: SITE_URL + '/site/' + s.id }))
        }
      ]
    });
    const body = `<section class="hero">
  <div class="home-container hero-inner">
    <div class="hero-art" aria-hidden="true">${heroArt()}</div>
    <div class="hero-copy">
      <h1>卡券货源<span>一站直达<svg class="wave" viewBox="0 0 220 14" aria-hidden="true"><path d="M3 12Q95 -5 207 4L218 8Q108 5 3 14Z" fill="#ffb020"/></svg></span></h1>
      <p>已收录 <strong>${total}</strong> 个站点<span>，帮你找货源、比价格、选服务。</span></p>
      <form class="hero-search directory-search" action="/sites" method="get" role="search">
        <i class="search-ic">${ICONS.search}</i>
        <input type="search" name="q" placeholder="搜索站点、网址或关键词" maxlength="60" autocomplete="off" aria-label="搜索站点">
        <button type="submit">搜索</button>
      </form>
    </div>
  </div>
</section>
<div class="home-container home-content">
  ${priceStripHtml()}
  ${promotionsHtml()}
</div>
${directoryHtml({ path: '/', hash: '#directory', q, category, sort, page })}
${homeLinksHtml()}`;
    const hasParams = q || req.query.category || req.query.keyword || page > 1 || (req.query.sort && req.query.sort !== 'recommend');
    res.type('html').send(shell({ title, desc, keywords: kw, canonical: SITE_URL + '/', robots: hasParams ? 'noindex,follow' : '', jsonLd: homeLd, body, active: 'home' }));
  }

  // ---------- 页面：全部站点 ----------
  function sites(req, res) {
    const q = keywordFromQuery(req.query);
    const category = categoryFromQuery(req.query);
    const sort = normSort(req.query.sort);
    const page = parseInt(req.query.page, 10) || 1;
    const cc = categoryCounts();
    const canonical = SITE_URL + buildHref('/sites', { q, category, sort, page: 1 });
    const title = `${q ? '搜索：' + q + ' - ' : (category ? category + ' - ' : '')}全部站点（${cc.total}个）- 卡券货源导航`;
    const desc = q
      ? `在卡券货源导航搜索「${q}」：共收录${cc.total}个卡券货源与发卡建站站点，支持按分类筛选、批量查价与实时比价。`
      : `按分类浏览卡券货源、建站服务和会员权益，共${cc.total}个站点。支持综合推荐、人气最高、最新收录排序与批量查价。`;
    const body = `<div class="home-container">
  <section class="all-head">
    <div>
      <h1>全部站点</h1>
      <p>浏览 ${cc.total} 个站点，按业务类型快速筛选。</p>
    </div>
    <form class="page-search directory-search" action="/sites" method="get" role="search">
      <i class="search-ic">${ICONS.search}</i>
      <input type="search" name="q" value="${esc(q)}" placeholder="搜索站点、网址或关键词" maxlength="60" autocomplete="off" aria-label="搜索站点">
      ${category ? `<input type="hidden" name="category" value="${esc(category)}">` : ''}
      <button type="submit">搜索</button>
    </form>
  </section>
</div>
${directoryHtml({ path: '/sites', hash: '#directory', q, category, sort, page })}`;
    res.type('html').send(shell({
      title, desc, canonical,
      robots: (q || req.query.category || req.query.keyword || page > 1 || (req.query.sort && req.query.sort !== 'recommend')) ? 'noindex,follow' : '',
      jsonLd: jsonLd({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: '全部卡券货源站点', url: SITE_URL + '/sites', isPartOf: { '@type': 'WebSite', name: '卡券货源导航', url: SITE_URL + '/' } }),
      body, active: 'sites'
    }));
  }

  // ---------- 页面：站点详情 ----------
  function renderDesc(text) {
    const src = String(text || '').trim();
    if (!src) return '<p>暂无详细介绍。</p>';
    const lines = src.split(/\n+/).map(x => x.trim()).filter(Boolean);
    let html = '';
    let ul = [];
    const flush = () => {
      if (ul.length) { html += '<ul class="feat">' + ul.map(x => `<li>${esc(x.replace(/^[•·]\s*/, ''))}</li>`).join('') + '</ul>'; ul = []; }
    };
    for (const line of lines) {
      if (/^[•·]/.test(line)) { ul.push(line); }
      else { flush(); html += `<p>${esc(line)}</p>`; }
    }
    flush();
    return html;
  }
  function cleanDesc(desc, intro) {
    const rows = String(desc || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
    const out = [];
    const introKey = strip(intro);
    let last = '';
    for (const line of rows) {
      const key = strip(line.replace(/^[•·]\s*/, ''));
      if (key && key === introKey) continue;
      if (key && key === last) continue;
      out.push(line);
      last = key;
    }
    return out.join('\n');
  }
  function relatedHtml(site) {
    const rows = db.prepare(`SELECT id,name,domain,intro,clicks,logo_color,logo FROM sites
      WHERE status='online' AND id<>? ORDER BY (category = ?) DESC, clicks DESC, id ASC LIMIT 8`).all(site.id, site.category || '卡券货源');
    if (!rows.length) return '';
    const cards = rows.map(r => `<a class="related-item" href="/site/${r.id}" title="${esc(r.name)}">
  <div class="related-info">
    ${logoHtml(r, 'logo logo-rel')}
    <span>
      <strong>${esc(r.name)}</strong>
      <small>${ICONS.eye} ${fmt(r.clicks)} 次浏览</small>
    </span>
    <i class="related-chev">${ICONS.chev}</i>
  </div>
  <p class="related-summary">${esc(trunc(r.intro || '暂无简介', 48))}</p>
</a>`).join('');
    const cat = site.category || '卡券货源';
    return `<section class="related-sites" aria-labelledby="relatedHeading">
  <div class="related-header">
    <h2 id="relatedHeading">${ICONS.layer} 更多${esc(cat)}</h2>
    <a href="/sites?category=${encodeURIComponent(cat)}#directory">查看全部 ${ICONS.chev}</a>
  </div>
  <div class="related-grid">${cards}</div>
</section>`;
  }
  function adArtSvg() {
    return `<svg viewBox="0 0 252 162" fill="none" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="adg1" x2=".3" y2="1"><stop stop-color="#ffe599"/><stop offset=".5" stop-color="#ffae41"/><stop offset="1" stop-color="#ff722d"/></linearGradient>
    <linearGradient id="adg2" x2=".3" y2="1"><stop stop-color="#e8f5ff"/><stop offset=".43" stop-color="#fff"/><stop offset="1" stop-color="#bacaff"/></linearGradient>
    <linearGradient id="adg3" x2=".5" y2="1"><stop stop-color="#5ca9ff"/><stop offset=".6" stop-color="#2e65fd"/><stop offset="1" stop-color="#343bda"/></linearGradient>
    <path id="adticket" d="M12 0H128Q140 0 140 12V33a10 10 0 0 0 0 20V74Q140 86 128 86H12Q0 86 0 74V53a10 10 0 0 0 0-20V12Q0 0 12 0Z"/>
  </defs>
  <ellipse cx="126" cy="87" rx="120" ry="46" transform="rotate(-18 126 87)" stroke="#bcdfff" opacity=".57"/>
  <g transform="translate(97 13) rotate(14 57 36) scale(.85)">
    <use href="#adticket" y="6" fill="#e45c26"/><use href="#adticket" fill="url(#adg1)" stroke="#ffe4ae" stroke-width="2"/>
    <path d="M26 21H77M26 34H53" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".78"/>
    <path d="m99 18 7 14 15 2-11 11 3 15-14-7-14 7 3-15-11-11 15-2Z" fill="#fff6cf"/>
  </g>
  <g transform="translate(35 48) rotate(-13 70 43) skewX(-4)">
    <use href="#adticket" y="6" fill="#8291f9"/><use href="#adticket" fill="url(#adg2)" stroke="#fff" stroke-width="2"/>
    <path d="M93 2V85" stroke="#98aeff" stroke-width="2" stroke-dasharray="5 5"/>
    <circle cx="49" cy="43" r="30" fill="url(#adg3)"/>
    <path d="m39 54 20-22" stroke="#fff" stroke-width="5.5" stroke-linecap="round"/>
    <circle cx="39" cy="33" r="5" fill="#fff"/><circle cx="59" cy="53" r="5" fill="#fff"/>
  </g>
  <path d="M65 10q2 12 13 14-11 1-13 14-2-13-13-14 11-2 13-14Zm158 69q1 9 10 10-9 2-10 11-1-9-10-11 9-1 10-10Z" fill="#fff"/>
</svg>`;
  }
  function adPlacementHtml() {
    let b = null;
    try { b = db.prepare('SELECT * FROM banners WHERE enabled=1 ORDER BY sort ASC, id ASC LIMIT 1').get(); } catch (e) {}
    if (!b) return '';
    let link = String(b.link || '').trim() || '#';
    if (/^#\//.test(link)) link = link.slice(1);
    const external = /^https?:\/\//i.test(link);
    const title = b.text || '广告', note = b.description || '';
    return `<aside class="detail-placement" aria-label="站点详情广告">
  <a class="single-ad single-ad-banner" href="${esc(link)}"${external ? ' target="_blank" rel="sponsored nofollow noopener"' : ''}>
    <span class="single-ad-art" aria-hidden="true">${adArtSvg()}</span>
    <span class="single-ad-text"><strong>${esc(title)}</strong>${note ? `<span>${esc(note)}</span>` : ''}</span>
    <span class="single-ad-cta">${esc(b.action || '了解详情')} ${ICONS.chev}</span>
    <span class="ad-label">广告</span>
  </a>
</aside>`;
  }
  function visitAdHtml() {
    let b = null;
    try { b = db.prepare('SELECT * FROM banners WHERE enabled=1 ORDER BY sort ASC, id ASC LIMIT 1 OFFSET 0').get(); } catch (e) {}
    let href = '/price-check', title = '批量查价', note = '多渠道比价选货，同款卡券按价格从低到高对比', cta = '了解详情', external = false;
    if (b) {
      let link = String(b.link || '').trim() || '#';
      if (/^#\//.test(link)) link = link.slice(1);
      if (link && link !== '#') href = link;
      title = b.text || title;
      note = b.description || note;
      cta = b.action || cta;
      external = /^https?:\/\//i.test(href);
    }
    return `<a class="single-ad single-ad-banner visit-ad" href="${esc(href)}"${external ? ' target="_blank" rel="sponsored nofollow noopener"' : ''}>
  <span class="single-ad-text"><strong>${esc(title)}</strong><span>${esc(note)}</span></span>
  <span class="single-ad-cta">${esc(cta)} ${ICONS.chev}</span>
  <span class="ad-label">广告</span>
</a>`;
  }
  function visitDialogHtml(site) {
    return `<dialog class="visit-dialog" id="visitDialog" aria-labelledby="visitTitle" aria-describedby="visitDomain visitDisclaimer" data-site-id="${site.id}">
  <div class="visit-panel">
    <header class="visit-header">
      <i class="visit-ico">${ICONS.ext}</i>
      <h2 id="visitTitle">即将访问第三方网站</h2>
      <button type="button" class="visit-dismiss" aria-label="关闭并取消跳转" data-dismiss autofocus>${ICONS.close}</button>
    </header>
    <div class="visit-body">
      <bdi class="visit-domain" id="visitDomain" dir="ltr"></bdi>
      <section class="visit-warning" id="visitDisclaimer">
        <h3>${ICONS.warn}免责声明<a href="/disclaimer" target="_blank" rel="noopener noreferrer" id="visitPolicy">查看全文 ${ICONS.chev}</a></h3>
        <p>卡券货源导航仅提供站点信息和跳转服务，不参与第三方交易，也不对其商品、服务或资金安全提供担保。<strong>付款前请核实网址、商家身份及交易条款，谨防诈骗。</strong></p>
      </section>
      <div id="visitAd">${visitAdHtml()}</div>
    </div>
    <footer class="visit-footer">
      <div class="visit-timer" id="visitTimer" role="timer"><span><strong id="visitSeconds">5</strong> 秒后在本页跳转</span></div>
      <div class="visit-actions">
        <button type="button" data-dismiss>取消</button>
        <a id="visitConfirm" target="_blank" rel="nofollow noopener noreferrer" aria-label="立即前往（在新标签页打开）">立即前往 ${ICONS.ext}</a>
      </div>
    </footer>
  </div>
</dialog>`;
  }
  function detailJs(site) {
    const url = siteHomeUrl(site);
    return `(function(){
  var detail=document.querySelector('.site-detail'),dialog=document.getElementById('visitDialog');if(!detail||!dialog)return;
  var domain=document.getElementById('visitDomain'),confirm=document.getElementById('visitConfirm'),timer=document.getElementById('visitTimer'),count=document.getElementById('visitSeconds');
  var siteId=dialog.getAttribute('data-site-id'),tracked=false;
  function validate(raw){if(!raw||!/^https?:\\/\\/[^/]/i.test(raw)||/[\\\\\\s\\x00-\\x1f\\x7f]/.test(raw))return null;try{var u=new URL(raw);if(u.username||u.password||!u.hostname)return null;return u;}catch(e){return null;}}
  var site=validate(${JSON.stringify(url)});
  var destination=null,deadline=0,timeout=null;
  function track(){if(tracked)return;tracked=true;try{navigator.sendBeacon('/api/sites/'+siteId+'/click');}catch(e){}}
  function dismiss(){clearTimeout(timeout);destination=null;if(dialog.open)dialog.close();}
  function updateTimer(){clearTimeout(timeout);if(!dialog.open||!destination)return;var remaining=deadline-Date.now();if(remaining<=0){var href=destination.href;track();dismiss();location.assign(href);return;}count.textContent=Math.ceil(remaining/1000);timeout=setTimeout(updateTimer,remaining%1000||1000);}
  function show(url){if(dialog.open)return;destination=url;deadline=Date.now()+5000;domain.textContent=url?url.host:'链接无效，已阻止跳转';if(url)confirm.href=url.href;else confirm.removeAttribute('href');confirm.hidden=!url;if(timer)timer.hidden=!url;dialog.showModal();var body=dialog.querySelector('.visit-body');if(body)body.scrollTop=0;if(url)updateTimer();}
  function bind(link,url){link.setAttribute('aria-haspopup','dialog');link.setAttribute('aria-controls',dialog.id);function open(e){e.preventDefault();show(url);}link.addEventListener('click',open);link.addEventListener('auxclick',function(e){if(e.button===1)open(e);});}
  detail.querySelectorAll('.site-detail-header a').forEach(function(link){bind(link,site);});
  detail.querySelectorAll('.site-detail-desc a[href]').forEach(function(link){var raw=link.getAttribute('href').trim();if(/^\\/(?![\\/\\\\])/.test(raw)&&link.origin===location.origin)return;var u=validate(raw);if(!u){link.removeAttribute('href');return;}if(u.origin!==location.origin)bind(link,u);});
  dialog.querySelectorAll('[data-dismiss]').forEach(function(b){b.addEventListener('click',dismiss);});
  dialog.addEventListener('click',function(e){if(e.target===dialog)dismiss();});
  dialog.addEventListener('cancel',function(e){e.preventDefault();dismiss();});
  confirm.addEventListener('click',function(){track();dismiss();});
  confirm.addEventListener('auxclick',function(e){if(e.button===1)track();});
  document.addEventListener('visibilitychange',updateTimer);window.addEventListener('focus',updateTimer);window.addEventListener('pagehide',function(){if(destination)track();dismiss();});
  var page=new URL(location.href);
  if(page.searchParams.get('visit')==='1'){page.searchParams.delete('visit');history.replaceState(history.state,'',page);show(site);}
})();`;
  }
  function siteDetail(req, res) {
    const s = db.prepare("SELECT * FROM sites WHERE id=? AND status='online'").get(req.params.id);
    if (!s) return notFound(req, res);
    const dom = String(s.domain || '').replace(/^https?:\/\//, '');
    const cat = s.category || '卡券货源';
    const richDesc = isHtml(s.description || '');
    const descText = plainExcerpt(s.description || '', 150);
    const metaDesc = trunc(descText || s.intro || (s.name + '是收录在卡券货源导航的第三方站点'), 150);
    const title = `${s.name} · ${strip(s.intro) || (cat + '与会员权益')} - 卡券货源导航`;
    const canonical = SITE_URL + '/site/' + s.id;
    const kw = [s.name, s.system || '', cat, '卡券货源', '发卡站', dom, '卡密货源'].filter(Boolean).join(',');
    const ld = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: title, url: canonical, description: metaDesc,
          isPartOf: { '@type': 'WebSite', name: '卡券货源导航', url: SITE_URL + '/' } },
        { '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: '首页', item: SITE_URL + '/' },
          { '@type': 'ListItem', position: 2, name: '全部站点', item: SITE_URL + '/sites' },
          { '@type': 'ListItem', position: 3, name: cat, item: SITE_URL + '/sites?category=' + encodeURIComponent(cat) },
          { '@type': 'ListItem', position: 4, name: s.name, item: canonical }
        ] }
      ]
    };
    const introPlain = strip(s.intro);
    const showLead = !!introPlain && !strip(plainExcerpt(s.description || '', 500)).includes(introPlain);
    const descBlock = richDesc
      ? `<div class="rich-html-content">${sanitizeHtml(s.description)}</div>`
      : renderDesc(cleanDesc(s.description || '', s.intro || ''));
    const body = `<div class="home-container site-detail-wrap">
  <nav class="site-breadcrumb" aria-label="当前位置">
    <a href="/">首页</a>${ICONS.chev}
    <a href="/sites">全部站点</a>${ICONS.chev}
    <a href="/sites?category=${encodeURIComponent(cat)}#directory">${esc(cat)}</a>${ICONS.chev}
    <span aria-current="page">${esc(s.name)}</span>
  </nav>

  <section class="site-detail" aria-labelledby="siteName" data-visit-url="${esc(siteHomeUrl(s))}">
    <header class="site-detail-header">
      ${logoHtml(s, 'site-detail-logo logo logo-lg')}
      <div class="site-identity">
        <h1 id="siteName">${esc(s.name)}</h1>
        <div class="site-meta">
          <a class="site-address" href="/go/${s.id}" title="${esc(dom)}" rel="nofollow">${ICONS.globe} <span>${esc(dom)}</span></a>
          <span class="site-clicks">${ICONS.eye} ${fmt(s.clicks)} 次浏览</span>
        </div>
      </div>
      <a class="site-go-btn" href="/go/${s.id}" rel="nofollow">访问站点 ${ICONS.ext}</a>
    </header>
    <div class="site-intro">
      <h2>${ICONS.doc}站点介绍</h2>
      ${showLead ? `<p class="site-lead">${esc(s.intro)}</p>` : ''}
      <div class="site-detail-desc rich-html-content">${descBlock}</div>
    </div>
  </section>
  ${adPlacementHtml()}
  ${relatedHtml(s)}
</div>
${visitDialogHtml(s)}`;
    res.type('html').send(shell({ title, desc: metaDesc, keywords: kw, canonical, jsonLd: jsonLd(ld), body, active: 'sites', scripts: '<script>' + detailJs(s) + '</script>' }));
  }

  // ---------- 页面：批量查价 ----------
  function priceCheck(req, res) {
    const rawName = req.params && req.params.name ? String(req.params.name).trim() : '';
    if (rawName && /^query$/i.test(rawName)) return notFound(req, res);
    const brand = rawName ? BRANDS.find(x => x.name === rawName) : null;
    const kw = brand ? brand.kw : (rawName || String(req.query.keyword || req.query.kw || '').trim());
    const canonical = rawName ? (SITE_URL + '/price-check/' + encodeURIComponent(rawName)) : (SITE_URL + '/price-check');
    const enabled = db.prepare("SELECT COUNT(*) AS c FROM sites WHERE status='online' AND crawl_enabled=1").get().c;
    const brands = BRANDS.map(b => `<a href="/price-check/${encodeURIComponent(b.name)}"${rawName === b.name ? ' class="on" aria-current="page"' : ''}>${brandIcon(b)}<span>${esc(b.name)}</span></a>`).join('\n');
    const h1 = rawName ? `${esc(rawName)}查价` : '批量查价';
    const title = rawName
      ? `${rawName}查价 - 卡券货源导航`
      : (kw ? `「${kw}」报价对比 - 批量查价 - 卡券货源导航` : '批量查价 - 卡券货源导航 | 多站点卡券报价对比');
    const desc = rawName
      ? `查询${rawName}的不同站点报价，按商品名称筛选并比较价格。卡券货源导航在${enabled}个开启比价的站点中汇总公开报价，支持排除关键词与价格排序，报价仅供参考。`
      : `卡券货源导航批量查价：在${enabled}个开启比价的站点中查找同款卡券报价，支持包含/排除关键词、按价格从低到高或从高到低排序。覆盖腾讯视频、爱奇艺、网易云音乐、瑞幸咖啡等热门卡券，报价仅供参考。`;
    const body = `<div class="home-container price-page">
  <section class="price-panel">
    <header class="price-hero">
      <div class="product-heading">
        <span class="product-icon">${ICONS.card}</span>
        <div>
          <h1>${h1}</h1>
          <p>在 <b>${enabled}</b> 个站点查找同款卡券</p>
        </div>
      </div>
      <form class="price-form" action="/price-check" method="get" id="priceSearchForm" role="search">
        <i class="pf-ic">${ICONS.search}</i>
        <input type="search" id="priceKeyword" name="keyword" value="${esc(kw)}" placeholder="搜索卡券、会员或品牌名称" maxlength="60" aria-label="商品名称" required>
        <button type="submit" id="queryBtn">查价</button>
      </form>
    </header>
    <div class="product-list">
      <div class="product-header">
        <h2>热门卡券</h2>
        <button id="expandBrands" type="button" aria-expanded="false" aria-controls="productGrid" hidden>全部品牌 <span class="brand-more-ic">${ICONS.chev}</span></button>
      </div>
      <nav class="product-grid" id="productGrid" aria-label="切换查价品牌">
${brands}
      </nav>
    </div>
  </section>

  <section class="compare-panel" id="priceResults" aria-labelledby="compareHeading">
    <div class="compare-header">
      <h2 id="compareHeading">${ICONS.chart} 报价对比</h2>
      <p role="status" id="progressText"></p>
      <button type="button" id="retryBtn" hidden>重新查价</button>
    </div>
    <progress id="priceProgress" aria-label="查价进度" hidden></progress>
    <div class="price-filters" id="priceFilters" hidden>
      <label>包含<input type="search" id="includeKeyword" placeholder="如 月卡 自动到账"></label>
      <label>排除<input type="search" id="excludeKeyword" placeholder="如 试用 代充"></label>
      <select aria-label="价格排序" id="priceSort">
        <option value="asc">价格从低到高</option>
        <option value="desc">价格从高到低</option>
      </select>
      <button type="button" id="resetFilterBtn">重置筛选</button>
    </div>
    <div class="quote-empty" id="priceEmpty">
      ${ICONS.search}
      <strong id="emptyTitle">选择热门卡券，或输入商品名称</strong>
      <p id="emptyNote">支持按名称筛选、排除关键词和按价格排序。</p>
    </div>
    <div id="quoteList" hidden>
      <table class="quote-table">
        <thead><tr><th>商品名称</th><th>报价站点</th><th>参考价格</th><th>站点详情</th></tr></thead>
        <tbody></tbody>
      </table>
      <button type="button" id="moreResults" hidden>查看更多报价</button>
    </div>
    <noscript><p class="quote-noscript">请开启 JavaScript 使用批量查价。</p></noscript>
  </section>
  <p class="quote-note">报价仅供参考，请核实会员类型、有效期、兑换条件和商家最终售价。<a href="/disclaimer">免责声明</a></p>
</div>`;
    res.type('html').send(shell({
      title, desc, canonical, body, active: 'price',
      jsonLd: jsonLd({ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: canonical, description: desc, isPartOf: { '@type': 'WebSite', name: '卡券货源导航', url: SITE_URL + '/' } }),
      scripts: '<script>' + COMPARE_JS + '</script>'
    }));
  }

  // ---------- 页面：提交收录 ----------
  function submitPage(req, res) {
    const title = '提交收录 - 卡券货源导航 | 提交您的卡券货源网站';
    const desc = '提交您的卡券货源或卡券建站网站到卡券货源导航，审核通过后展示在对应分类下，获得更多曝光。支持网站图标上传、介绍富文本排版与实时预览。';
    const body = `<div class="home-container submit-page">
  <section class="submit-hero">
    <h1>提交站点</h1>
    <p>卡券货源导航收录卡券货源和卡券建站服务。介绍你的主营产品与服务亮点，方便访客找到你。</p>
  </section>

  <section class="submit-blocked" id="submitBlocked" role="status" hidden>
    <i class="sb-ico">⏳</i>
    <h2>暂时不能再次提交</h2>
    <p id="submitBlockedText"></p>
    <div class="submit-contact">
      <figure><img src="/qr-contact.png" alt="联系站方二维码" width="120" height="120" loading="lazy"><figcaption>扫码联系站方</figcaption></figure>
      <a class="btn btn-ghost" href="/report">前往意见反馈</a>
    </div>
  </section>

  <form id="submitForm" class="submit-layout" onsubmit="return false;">
    <section class="submit-panel">
      <div class="panel-heading">
        <h2>基础信息</h2>
        <small>标记 * 的项目为必填项</small>
      </div>
      <div class="field-grid">
        <div class="submit-form-group">
          <label class="submit-form-label" for="siteName"><span>*</span> 网站名称</label>
          <input type="text" class="submit-input" id="siteName" placeholder="填写站点对外展示的名称" maxlength="100" autocomplete="off">
          <p class="submit-field-error" id="nameDup" hidden></p>
        </div>
        <div class="submit-form-group">
          <label class="submit-form-label" for="siteCategory"><span>*</span> 选择分类</label>
          <select class="submit-input" id="siteCategory">
            <option value="" hidden selected>请选择分类</option>
            <option value="卡券货源">卡券货源</option>
            <option value="卡券建站">卡券建站</option>
          </select>
        </div>
      </div>

      <div class="submit-form-group">
        <label class="submit-form-label" for="siteUrl"><span>*</span> 网站链接</label>
        <input type="url" class="submit-input" id="siteUrl" placeholder="https://example.com" maxlength="255" autocomplete="off">
        <p class="submit-field-error" id="urlDup" hidden></p>
        <p class="submit-price-hint" id="sysHint" hidden><i>✓</i> <span id="sysText"></span></p>
      </div>

      <div class="submit-form-group">
        <label class="submit-form-label">网站图标 Logo</label>
        <div class="submit-logo-uploader">
          <div class="submit-logo-preview">
            <img id="siteLogoPreview" src="/favicon.svg" alt="网站图标">
          </div>
          <div class="submit-logo-actions">
            <input type="hidden" id="siteLogo" value="">
            <label class="tool-btn submit-logo-file">
              上传图标
              <input type="file" id="siteLogoFile" accept="image/png,image/jpeg,image/gif,image/webp,image/x-icon,.ico" hidden>
            </label>
            <small>支持 JPG、PNG、WebP、GIF 或 ICO，最大 2 MB，上传后自动压缩为 WebP。</small>
            <p class="submit-field-error" id="logoMsg" hidden></p>
          </div>
        </div>
      </div>

      <div class="submit-form-group">
        <label class="submit-form-label" for="siteEmail"><span>*</span> 联系邮箱</label>
        <input type="email" class="submit-input" id="siteEmail" placeholder="仅用于审核联系" maxlength="100" autocomplete="off">
      </div>
    </section>

    <section class="submit-panel">
      <div class="panel-heading">
        <h2>${ICONS.doc} 网站介绍</h2>
        <small>必填</small>
      </div>
      <p class="desc-intro">可以直接写文字，也可以写 HTML 排版，下方实时预览，看到的就是审核通过后详情页的样子。</p>
      <details class="desc-rules">
        <summary>HTML 能写什么、不能写什么</summary>
        <div class="desc-rules-body">
          <strong>可以用的标签</strong>
          <p>段落和标题 p、h2～h5、br、hr；文字 strong、b、em、i、u、s、mark、small、code、pre；列表 ul、ol、li、dl、dt、dd；表格 table、caption、thead、tbody、tr、th、td（可用 colspan、rowspan）；布局 div、section、span、blockquote、figure、figcaption；链接 a；图片 img</p>
          <strong>可以用的样式（写在 style 里）</strong>
          <p>颜色和背景色（也可用渐变）、字号 12～40px、粗细、斜体、下划线、对齐、行高、字间距、内外边距、边框和圆角、宽高、阴影，以及 flex / grid 排版</p>
          <strong>会被自动去掉</strong>
          <p>脚本、样式表、iframe、表单、视频音频（连同内容一起删除）；onclick 等事件、javascript: 链接、class 属性；样式里的定位（position）、层级、负边距、display:none、透明度、变形、url() 背景图，以及超出范围的数值</p>
        </div>
      </details>

      <div class="desc-mode-tabs">
        <button type="button" class="active" data-mode="auto">自动获取</button>
        <button type="button" data-mode="manual">手动输入</button>
      </div>
      <div class="desc-mode-panel active" data-panel="auto">
        <p>根据网站链接读取网页标题和描述，适合快速生成基础介绍。</p>
        <button type="button" class="tool-btn" id="fetchDescBtn">根据链接自动获取</button>
      </div>
      <div class="desc-mode-panel" data-panel="manual">
        <p>在下方直接输入文字或 HTML，写法见上方说明。</p>
      </div>

      <div class="submit-form-group desc-editor-wrap">
        <label class="submit-form-label" for="siteDesc"><span>*</span> 介绍内容</label>
        <textarea class="submit-input desc-editor" id="siteDesc" placeholder="介绍平台的主要业务、服务对象和使用亮点，可写文字或 HTML 排版"></textarea>
        <p class="submit-field-error" id="descMsg" hidden></p>
      </div>

      <div class="desc-preview">
        <div class="preview-title">效果预览</div>
        <div class="preview-body rich-html-content" id="descPreview">填写介绍后，这里会显示预览。</div>
      </div>
    </section>

    <section class="submit-actions">
      <div class="form-msg" id="formMsg"></div>
      <button type="button" class="submit-btn" id="submitBtn">提交申请</button>
    </section>
  </form>

  <section class="submit-success" id="submitSuccess" tabindex="-1" role="status" hidden>
    <i class="ss-ico">✓</i>
    <h2>已收到你的申请</h2>
    <p>站点审核通过后，会展示在所选分类下。</p>
    <a href="/sites">浏览全部站点 ${ICONS.chev}</a>
  </section>
</div>`;
    res.type('html').send(shell({ title, desc, canonical: SITE_URL + '/submit', body, active: '', jsonLd: jsonLd({ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: SITE_URL + '/submit', description: desc }), scripts: '<script>' + SUBMIT_JS + '</script>' }));
  }

  // ---------- 页面：举报 / 意见反馈 ----------
  const REPORT_JS = `(function(){
  var f=document.getElementById('repForm');if(!f)return;
  var msg=document.getElementById('repMsg'),btn=document.getElementById('repBtn');
  f.addEventListener('submit',function(e){
    e.preventDefault();
    var b={site_name:document.getElementById('r-site').value.trim(),url:document.getElementById('r-url').value.trim(),reason:document.getElementById('r-reason').value.trim(),contact:document.getElementById('r-contact').value.trim()};
    if(!b.reason){msg.className='form-msg err';msg.textContent='请填写举报/反馈内容';return;}
    btn.disabled=true;btn.textContent='提交中…';
    fetch('/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(function(r){return r.json();}).then(function(r){
      if(r.error){msg.className='form-msg err';msg.textContent=r.error;}
      else{msg.className='form-msg ok';msg.textContent=r.message||'提交成功';f.reset();}
      btn.disabled=false;btn.textContent='提交';
    }).catch(function(){msg.className='form-msg err';msg.textContent='提交失败，请稍后重试';btn.disabled=false;btn.textContent='提交';});
  });
})();`;
  function reportPage(req, res) {
    const title = '举报 / 意见反馈 - 卡券货源导航';
    const desc = '发现违规站点（跑路、诈骗、售假）或对卡券货源导航有建议，请在此提交。恶意举报将被记录并拉黑。';
    const body = `<div class="home-container info-page">
  <a class="info-back" href="/">${ICONS.chev} 返回首页</a>
  <h1>举报 / 意见反馈</h1>
  <form class="info-sheet report-form" id="repForm" novalidate>
    <div class="fi"><label for="r-site">被举报站点名称</label><input id="r-site" maxlength="100" placeholder="选填"></div>
    <div class="fi"><label for="r-url">站点网址</label><input id="r-url" maxlength="300" placeholder="选填"></div>
    <div class="fi"><label for="r-reason">举报/反馈内容 <i>*</i></label><textarea id="r-reason" maxlength="1000" placeholder="请描述具体情况；广告合作请注明想投放的位置、推广链接与时间"></textarea></div>
    <div class="fi"><label for="r-contact">联系方式</label><input id="r-contact" maxlength="100" placeholder="选填，QQ / 微信 / 邮箱，方便回访"></div>
    <button class="btn btn-primary btn-block" id="repBtn" type="submit">提交</button>
    <div class="form-msg" id="repMsg"></div>
    <div class="hint">恶意举报将被记录并拉黑。黑名单站点将自动关闭收录与比价抓取并公示。</div>
  </form>
</div>`;
    res.type('html').send(shell({ title, desc, canonical: SITE_URL + '/report', body, active: '', robots: 'noindex,follow', scripts: '<script>' + REPORT_JS + '</script>' }));
  }

  // ---------- 页面：广告合作 ----------
  function advertise(req, res) {
    const title = '广告合作 - 卡券货源导航 | 首页推荐与站点推广位';
    const desc = '了解卡券货源导航的广告展示位置和联系方式：首页推荐位、站点详情页推荐卡、访问确认弹窗广告位与站点目录推广，均明确标注“广告”。';
    const slot = (label, pos, size, text) => `<h2>${esc(label)}</h2>
    <p>${esc(text)} <button type="button" class="ad-slot-link" data-reserve="${esc(pos)}" data-size="${esc(size)}">预订此位 →</button></p>`;
    const mail = ui.CONTACT_EMAIL ? `<p>也可发送邮件至 <a href="mailto:${esc(ui.CONTACT_EMAIL)}">${esc(ui.CONTACT_EMAIL)}</a>。</p>` : '';
    const body = `<div class="home-container info-page">
  <a class="info-back" href="/">${ICONS.chev} 返回首页</a>
  <h1>广告合作</h1>
  <section class="info-sheet contact-sheet" id="contact">
    <div>
      <h2>联系站方</h2>
      <p>请提供想投放的位置、推广链接和时间，联系站方确认档期及费用。</p>
      <p>用微信扫描或长按识别客服二维码。</p>
      ${mail}
    </div>
    <img src="/qr-contact.png" width="148" height="148" alt="客服二维码" loading="lazy" decoding="async">
  </section>
  <section class="info-sheet">
    ${slot('首页推荐', '首页推荐位', '1000 × 400 像素', '电脑端每行 5 个推荐位，共 10 个位置。可提供品牌图标、标题和简介，也可直接投放 1000 × 400 像素的广告图。下方另有一条活动栏，可展示价格和活动文案。')}
    ${slot('站点详情', '详情页推荐', '1600 × 160 像素（10:1）', '详情页设推荐卡和活动栏，可以单独投放。推荐卡支持 1600 × 160 像素的横幅。')}
    ${slot('访问确认弹窗', '访问确认弹窗', '1200 × 300 像素', '访客点击“访问站点”时展示推荐卡，广告链接与目标站点入口分开，支持 1200 × 300 像素的横幅。')}
    <p>以上位置均标注“广告”。<a href="/disclaimer">查看免责声明</a></p>
  </section>
</div>`;
    res.type('html').send(shell({ title, desc, canonical: SITE_URL + '/advertise', body, active: '', jsonLd: jsonLd({ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: SITE_URL + '/advertise', description: desc }) }));
  }

  // ---------- 页面：隐私政策 / 免责声明 / 关于 ----------
  function privacyPage(req, res) {
    const title = '隐私政策 - 卡券货源导航';
    const desc = '卡券货源导航隐私政策：本站仅提供第三方站点导航与公开报价对比，不要求注册、不销售商品、不接触卡密，仅使用匿名访客标识用于访问统计。';
    const body = `<div class="home-container privacy-detail-page">
  <div class="privacy-content-card">
  <h1 class="privacy-title">隐私政策</h1>
  <div class="privacy-meta"><span>最后更新：2026-12-22</span></div>
  <div class="privacy-body">
  <p>卡券货源导航（以下简称“本站”）仅提供第三方发卡站点导航与公开报价对比，不要求注册、不提供下单支付、不接触卡密。我们重视你的隐私，本政策说明本站如何处理访问与提交信息。</p>
  <h2>一、我们不收集的信息</h2>
  <ul>
    <li>不要求注册或登录，不收集身份证、银行卡、支付账户等个人敏感信息。</li>
    <li>不出售任何商品，不提供下单、支付、发货功能，不接触、不存储任何卡密。</li>
    <li>不读取你设备上除浏览本站所必需之外的任何文件或通讯录。</li>
  </ul>
  <h2>二、访问统计</h2>
  <ul>
    <li>本站使用浏览器本地存储（localStorage）保存一个随机生成的匿名访客标识，用于统计访问量与在线人数，不用于身份识别。</li>
    <li>服务器访问日志可能包含 IP 地址、浏览器类型、访问时间与来源页面，仅用于安全防护、频率限制与访问量统计。</li>
  </ul>
  <h2>三、本地存储的使用</h2>
  <ul>
    <li>匿名访客标识、广告位预订关闭状态、投稿防重复标识等仅保存在你的浏览器本地，可随时通过清除浏览器数据删除。</li>
    <li>本站不使用本地存储保存任何账号密码或支付信息。</li>
  </ul>
  <h2>四、提交收录与联系信息</h2>
  <ul>
    <li>“提交收录”表单中的网站名称、链接、图标、介绍与联系邮箱仅用于收录审核与沟通，不用于其他用途，不向第三方出售或提供。</li>
    <li>为防重复提交与滥用，本站会记录浏览器匿名标识、提交时的 IP 地址与提交时间；审核通过后仅展示站点公开信息（名称、链接、图标、介绍）。</li>
    <li>举报/反馈中的联系方式仅用于回访核实，可选择不填写。</li>
  </ul>
  <h2>五、第三方跳转与公开报价抓取</h2>
  <ul>
    <li>点击“访问站点”后将离开本站进入第三方网站，第三方的隐私政策与数据处理方式由该网站自行负责。</li>
    <li>批量查价的报价信息抓取自各第三方发卡站的公开前台页面，不登录账号、不提交表单、不携带任何用户凭据。</li>
  </ul>
  <h2>六、第三方广告与统计</h2>
  <ul>
    <li>本站不植入第三方广告追踪脚本；页面中标注“广告”的内容由广告主提供，点击后将跳转至广告主页面。</li>
    <li>本站未接入第三方统计平台；如后续接入，将在本政策中更新说明。</li>
  </ul>
  <h2>七、联系我们</h2>
  <ul>
    <li>如对本政策有疑问，或希望查询、删除你提交的信息，你也可通过“意见反馈”联系我们，我们会尽快处理。</li>
  </ul>
  <p class="policy-links"><a href="/disclaimer">免责声明</a>　<a href="/about">关于本站</a>　<a href="/report">意见反馈</a></p>
  </div>
  </div>
</div>`;
    res.type('html').send(shell({ title, desc, canonical: SITE_URL + '/privacy', body, active: '', jsonLd: jsonLd({ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: SITE_URL + '/privacy', description: desc }) }));
  }

  function disclaimerPage(req, res) {
    const title = '免责声明 - 卡券货源导航';
    const desc = '卡券货源导航免责声明：本站仅提供第三方站点索引和跳转服务，不参与第三方交易，也不对其商品、服务或资金安全提供担保。付款前请核实网址、商家身份及交易条款。';
    const body = `<article class="home-container info-page">
  <a class="info-back" href="/">${ICONS.chev} 返回首页</a>
  <h1>免责声明</h1>
  <div class="info-sheet">
    <h2>第三方站点</h2>
    <p>卡券货源导航是一个纯粹的第三方发卡站点“导航 + 比价”工具网站。本站不出售任何商品，不提供下单、支付、发货（含卡密发货）功能，不接触、不存储任何卡密，不参与任何交易环节。</p>
    <p>所有站点介绍来自提交者及公开信息，收录、分类和浏览量均不代表本站对商家信用、履约能力或商品质量的担保。</p>
    <h2>报价与交易</h2>
    <p>所有商品信息、价格、库存均抓取自各第三方发卡站的公开前台网页，仅供参考，第三方可能随时调整价格、库存和使用条件。请在下单前核对卡券面值、有效期、兑换地区、到账方式和退款规则，以目标网站最终确认的信息为准。</p>
    <p>用户点击任何“访问站点/前往/直达”按钮后将离开本站，进入第三方网站。访问和交易由第三方提供服务，其商品质量、发货时效、售后服务、资金安全等均与本站无关。请核实目标域名和收款方，保留订单凭证。</p>
    <h2>广告与品牌</h2>
    <p>本站可能展示由广告主提供的广告（均标注“广告”），广告内容与服务由广告主负责，本站不承担相关责任。商品名称和品牌图标仅用于识别查询对象，其权利归各自权利人所有，不代表品牌方与本站存在合作或授权关系。</p>
    <h2>信息反馈</h2>
    <p>第三方站点与本站无任何隶属、代理或合作关系，请用户自行甄别站点可靠性，交易风险自担。如发现违规站点（跑路、诈骗、售假）、错误介绍、失效链接或侵权内容，请通过<a href="/report">举报/意见反馈</a>提交，我们将及时核查并下架公示。</p>
  </div>
</article>`;
    res.type('html').send(shell({ title, desc, canonical: SITE_URL + '/disclaimer', body, active: '', jsonLd: jsonLd({ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: SITE_URL + '/disclaimer', description: desc }) }));
  }

  function about(req, res) {
    const title = '关于本站：免责声明、隐私政策与收录规则 - 卡券货源导航';
    const desc = '卡券货源导航免责声明、隐私政策与提交收录规则。本站仅提供第三方发卡站点导航与公开报价对比，不出售任何商品、不参与交易、不接触卡密。';
    const P = (t) => '<p>' + esc(t) + '</p>';
    const disc = ['卡券货源导航是一个纯粹的第三方发卡站点“导航 + 比价”工具网站。',
      '本站不出售任何商品，不提供下单、支付、发货（含卡密发货）功能，不接触、不存储任何卡密，不参与任何交易环节。',
      '所有商品信息、价格、库存均抓取自各第三方发卡站的公开前台网页，仅供参考，实际以目标网站为准。',
      '用户点击任何“前往/访问站点/直达”按钮后将离开本站，进入第三方网站。第三方的商品质量、发货时效、售后服务、资金安全等均与本站无关。',
      '第三方站点与本站无任何隶属、代理或合作关系。请用户自行甄别站点可靠性，交易风险自担。',
      '如发现违规站点（跑路、诈骗、售假），请通过“举报/意见反馈”提交，我们将及时下架并公示。'];
    const priv = ['本站不要求注册，不收集任何个人身份信息。',
      '“提交收录”表单中的联系方式仅用于收录审核沟通，不做其他用途，不向第三方提供。',
      '比价抓取仅请求第三方网站的公开网页，不登录账号、不提交表单、不携带任何用户凭据。',
      '本站使用浏览器本地存储（localStorage）仅保存一个匿名访客标识，用于统计访问量与在线人数，不用于身份识别。',
      '本站不植入第三方广告追踪脚本。如有隐私相关问题请通过“意见反馈”联系我们。'];
    const rules = ['仅收录合法合规经营的第三方发卡与数字权益货源站点，禁止收录涉黄、涉赌、涉毒、涉诈等违法违规站点。',
      '站点需能正常访问，主营业务为卡券资源、权益货源或卡券建站系统。',
      '提交后由管理员人工审核，一般 1-3 个工作日，审核结果不单独通知。',
      '审核通过后默认展示在对应分类下；如需置顶推荐或推广位，请通过“广告合作”联系站长。',
      '出现跑路、诈骗、大量售假投诉的站点将被加入黑名单：自动关闭收录展示与比价抓取，并在站内公示。',
      '本站保留对收录申请的最终审核权与随时下架权。'];
    const body = `<article class="home-container info-page">
  <a class="info-back" href="/">${ICONS.chev} 返回首页</a>
  <h1>关于本站</h1>
  <section class="info-sheet">
    <h2>站点定位</h2>
    <p>卡券货源导航收录第三方发卡站点与数字权益货源平台，仅提供导航与公开报价对比。</p>
    <h2>免责声明</h2>
    ${disc.map(P).join('\n    ')}
    <h2>隐私政策</h2>
    ${priv.map(P).join('\n    ')}
    <h2>提交收录规则</h2>
    ${rules.map(P).join('\n    ')}
    <p><a href="/disclaimer">完整免责声明 →</a>　<a href="/privacy">隐私政策 →</a>　<a href="/report">意见反馈 / 举报 →</a>　<a href="/advertise">广告合作 →</a></p>
  </section>
</article>`;
    res.type('html').send(shell({ title, desc, canonical: SITE_URL + '/about', body, active: '' }));
  }

  // ---------- 页面：访问跳转中转（兼容无 JS，计数 + 3 秒） ----------
  function go(req, res) {
    const s = db.prepare("SELECT * FROM sites WHERE id=? AND status='online'").get(req.params.id);
    if (!s) return notFound(req, res);
    if (String(req.query.visit || '') === '1') return res.redirect(302, '/site/' + s.id + '?visit=1');
    db.prepare('UPDATE sites SET clicks = clicks + 1 WHERE id=?').run(s.id);
    const url = siteHomeUrl(s);
    const dom = String(s.domain || '').replace(/^https?:\/\//, '');
    const title = '即将访问 ' + s.name + ' - 卡券货源导航';
    const desc = '即将离开卡券货源导航前往第三方网站 ' + s.name + '。本站仅提供导航，不参与交易，请自行核实对方资质与风险。';
    const extraHead = '<meta http-equiv="refresh" content="3;url=' + esc(url) + '">';
    const scripts = '<script>var _u=' + JSON.stringify(url) + ',_n=3;var _t=setInterval(function(){_n--;var e=document.getElementById("goSec");if(e)e.textContent=_n;if(_n<=0){clearInterval(_t);location.href=_u;}},1000);</script>';
    const body = `<div class="home-container narrow"><div class="go-card">
  <div class="go-ico">↗</div>
  <h1>即将访问第三方网站</h1>
  <div class="go-site">${logoHtml(s, 'logo logo-md')}<div><b>${esc(s.name)}</b><span>${esc(dom)}</span></div></div>
  <a class="btn btn-primary btn-lg" id="goNow" href="${esc(url)}" rel="nofollow noopener external">立即前往 →</a>
  <p class="go-count">将在 <b id="goSec">3</b> 秒后自动跳转，<a href="/site/${s.id}">取消并返回详情</a></p>
  <div class="disclaimer-box"><b>免责声明：</b>本站仅提供第三方站点导航与公开报价对比，不参与任何交易，也不对第三方网站的商品、服务或资金安全提供担保。付款前请核实网址、商家身份及交易条款，谨防诈骗。</div>
</div></div>`;
    res.type('html').send(shell({ title, desc, canonical: SITE_URL + '/site/' + s.id, body, active: 'sites', robots: 'noindex,nofollow', extraHead, scripts }));
  }

  // ---------- 404 ----------
  function notFound(req, res) {
    res.status(404).type('html').send(shell({
      title: '页面不存在 - 卡券货源导航',
      desc: '您访问的页面不存在或已下架。',
      canonical: SITE_URL + '/',
      robots: 'noindex,follow',
      body: `<div class="home-container narrow"><div class="empty" style="padding:70px 0"><h1 style="font-size:24px;margin-bottom:8px">404 页面不存在</h1><p>该站点不存在或已下架，你可以返回 <a href="/" style="color:#2b7fff">首页</a> 或浏览 <a href="/sites" style="color:#2b7fff">全部站点</a>。</p></div></div>`,
      active: ''
    }));
  }

  return { home, sites, siteDetail, priceCheck, submitPage, reportPage, advertise, privacyPage, disclaimerPage, about, go, notFound };
};
