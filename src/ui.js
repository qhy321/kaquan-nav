/**
 * 前台公共 UI：常量、图标、页头/页脚、HTML 外壳、预订广告弹窗、基础脚本
 */
const BRANDS = [
  { name: '腾讯视频', kw: '腾讯视频会员', domain: 'v.qq.com' },
  { name: '爱奇艺', kw: '爱奇艺会员', domain: 'iqiyi.com' },
  { name: '优酷', kw: '优酷会员', domain: 'm.youku.com' },
  { name: '芒果TV', kw: '芒果TV会员', domain: 'mgtv.com' },
  { name: '哔哩哔哩', kw: '哔哩哔哩会员', domain: 'bilibili.com' },
  { name: 'QQ音乐', kw: 'QQ音乐会员', domain: 'y.qq.com' },
  { name: '网易云音乐', kw: '网易云音乐会员', domain: 'music.163.com' },
  { name: '喜马拉雅', kw: '喜马拉雅会员', domain: 'ximalaya.com' },
  { name: '百度网盘', kw: '百度网盘会员', domain: 'baidu.com' },
  { name: '京东E卡', kw: '京东E卡', domain: 'jd.com' },
  { name: '瑞幸咖啡', kw: '瑞幸咖啡', domain: 'luckincoffee.com' },
  { name: '星巴克', kw: '星巴克', domain: 'starbucks.com.cn' },
  { name: '肯德基', kw: '肯德基', domain: 'kfc.com' },
  { name: '麦当劳', kw: '麦当劳', domain: 'mcd.cn' },
  { name: '美团', kw: '美团外卖', domain: 'meituan.com' },
  { name: '盒马', kw: '盒马', domain: 'freshippo.com' },
  { name: '山姆', kw: '山姆', domain: 'samsclub.com' },
  { name: '淘宝闪购', kw: '淘宝闪购', domain: 'taobao.com' }
];
const CATEGORIES = ['卡券货源', '卡券建站'];
const PALETTE = ['#2b7fff', '#6a5cff', '#ff7a45', '#12b76a', '#f5a524', '#0aa5c2', '#e5484d', '#8e4ec6', '#3b82f6', '#16a34a'];
const DEFAULT_KEYWORDS = '卡券货源,卡券批发,卡券直充,虚拟卡券,权益货源,发卡站导航,卡券货源导航,卡易信,卡商云,卡速售,卡卡云,优权益,万屿数卡';

const ICONS = {
  eye: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.2 12S5.8 5.4 12 5.4 21.8 12 21.8 12 18.2 18.6 12 18.6 2.2 12 2.2 12Z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.7" fill="currentColor"/></svg>',
  ext: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-8.5 8.5M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  globe: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 12h18M12 3c2.8 2.7 4.2 5.7 4.2 9s-1.4 6.3-4.2 9c-2.8-2.7-4.2-5.7-4.2-9S9.2 5.7 12 3Z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  qr: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="3" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M14 14h3v3h-3zM19.5 14H21v1.5M14 20h2.5M19.5 18.5H21V21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  plus: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  search: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16 16 4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  chev: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  warn: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 22 20H2L12 3.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 9.5v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1.1" fill="currentColor"/></svg>',
  copy: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9.5a2 2 0 0 0 2 2h2.5" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
  spark: '<svg class="ic spark-ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="2" width="9.5" height="9.5" rx="2.4" fill="currentColor"/><rect x="13" y="13.5" width="9.5" height="9.5" rx="2.4" fill="currentColor"/><rect x="1" y="13.5" width="9.5" height="9.5" rx="2.4" fill="currentColor"/><path d="M17.8 0c.8 4 1.8 5.1 5.8 5.9-4 .8-5 1.8-5.8 5.9-.8-4-1.9-5.1-5.9-5.9 4-.8 5.1-1.9 5.9-5.9" fill="#ff8b36"/></svg>',
  layer: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  doc: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7 9h10M7 13h7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  chart: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  bull: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4l4 1 2 5h2l-1-4 9-4V7L10 4 4 10Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  card: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M2.5 10h19M6.5 15h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  link: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1.5 1.5M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1.5-1.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  menu: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  pause: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>',
  play: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14l12-7L7 5Z" fill="currentColor"/></svg>',
  x: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" fill="currentColor"/></svg>'
};

function createUi({ SITE_URL, contactEmail, contactQr, xHandle }) {
  const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');
  const X_HANDLE = String(xHandle || '').replace(/^@/, '').trim();
  const CONTACT_EMAIL = String(contactEmail || '').trim();
  const CONTACT_QR = contactQr || '/qr-contact.png';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // 各搜索引擎站长平台「HTML 标签验证」：配置对应环境变量后，全站 <head> 自动输出验证 meta
  const VERIFY_META = [
    ['BAIDU_VERIFY_CODE', 'baidu-site-verification'],
    ['GOOGLE_SITE_VERIFICATION', 'google-site-verification'],
    ['BING_SITE_VERIFICATION', 'msvalidate.01'],
    ['YANDEX_VERIFICATION', 'yandex-verification'],
    ['SO360_VERIFICATION', '360-site-verification'],
    ['SOGOU_VERIFICATION', 'sogou_site_verification'],
    ['SHENMA_VERIFICATION', 'shenma-site-verification'],
    ['TOUTIAO_VERIFICATION', 'bytedance-verification-code']
  ];
  function verifyMetaHtml() {
    return VERIFY_META.map(([k, name]) => {
      const v = String(process.env[k] || '').trim();
      return v ? `<meta name="${name}" content="${esc(v)}">` : '';
    }).filter(Boolean).join('\n');
  }
  function strip(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function trunc(s, n) { s = strip(s); return s.length > n ? s.slice(0, n) + '…' : s; }
  function fmt(n) { return (+n || 0).toLocaleString('en-US'); }
  function jsonLd(obj) { return JSON.stringify(obj).replace(/</g, '\\u003c'); }
  function logoColor(s) {
    const name = String((s && s.name) || '');
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }
  function hostOf(domain) {
    return String(domain || '').replace(/^https?:\/\//i, '').split('/')[0];
  }
  function siteHomeUrl(s) {
    const d = String(s.domain || '').trim();
    return /^https?:\/\//i.test(d) ? d : 'https://' + d.replace(/^\/+/, '');
  }
  function logoHtml(s, cls) {
    const ch = esc(String(s.name || '?').trim().slice(0, 1) || '?');
    const logo = String(s.logo || '').trim();
    if (logo) {
      const fallback = ` onerror="this.style.display='none';this.parentNode.classList.add('no-img')"`;
      return `<span class="${cls || 'logo'}" style="background:${logoColor(s)}"><b>${ch}</b><img src="${esc(logo)}" alt="" loading="lazy" decoding="async"${fallback}></span>`;
    }
    const dom = encodeURIComponent(hostOf(s.domain));
    return `<span class="${cls || 'logo'}" style="background:${logoColor(s)}"><b>${ch}</b><img src="/api/favicon?domain=${dom}" alt="" loading="lazy" decoding="async" onerror="this.remove()"></span>`;
  }
  function brandIcon(b) {
    return `<span class="bico"><b>${esc(b.name.slice(0, 1))}</b><img src="/api/favicon?domain=${encodeURIComponent(b.domain)}" alt="" loading="lazy" onerror="this.remove()"></span>`;
  }

  // ---------- 页头 ----------
  function headerHtml(active) {
    const links = [
      ['home', '/', '首页'],
      ['sites', '/sites', '全部站点'],
      ['price', '/price-check', '批量查价']
    ];
    const nav = links.map(x => `<a class="nav-link${active === x[0] ? ' active' : ''}" href="${x[1]}"${active === x[0] ? ' aria-current="page"' : ''}>${x[2]}</a>`).join('');
    return `<header class="home-header">
  <div class="home-container nav-inner">
    <a class="home-logo" href="/" aria-label="卡券货源导航首页">
      <img src="/favicon.svg" alt="卡券货源导航" width="34" height="34"><span>卡券货源导航</span>
    </a>
    <nav id="homeNav" class="home-nav" aria-label="主导航">${nav}</nav>
    <div class="nav-actions">
      <a class="btn-post" href="/submit"><i class="nav-ic">${ICONS.plus}</i> 提交站点</a>
      <button id="mobileMenuToggle" type="button" aria-label="切换导航" aria-controls="homeNav" aria-expanded="false"><i class="nav-ic">${ICONS.menu}</i></button>
    </div>
  </div>
</header>`;
  }

  // ---------- 页脚 ----------
  function xLinkHtml() {
    if (!X_HANDLE) return '';
    return `<a href="https://x.com/${esc(X_HANDLE)}" target="_blank" rel="nofollow noopener" data-xfollow-link>关注 X</a>`;
  }
  function footerHtml() {
    const y = new Date().getFullYear();
    return `<footer class="home-footer">
  <div class="home-container footer-inner">
    <div class="footer-brand"><p>© ${y} 卡券货源导航</p></div>
    <div class="footer-links">
      <a href="/sites">全部站点</a><a href="/price-check">批量查价</a><a href="/submit">提交收录</a><a href="/advertise">广告合作</a><a href="/privacy">隐私政策</a>${xLinkHtml()}
    </div>
  </div>
  <p class="home-container footer-disclaimer">免责声明：本站提供第三方站点索引和参考报价，广告由广告主提供。交易前请核实对方资质、价格和售后条款。</p>
</footer>`;
  }

  function xFollowHtml() {
    if (!X_HANDLE) return '';
    return `<div class="home-xfollow-mask" id="homeXFollowMask" hidden></div>
<aside class="home-xfollow" id="homeXFollow" hidden>
  <button type="button" class="home-xfollow__close" aria-label="关闭">×</button>
  <div class="home-xfollow__head">
    <span class="home-xfollow__logo" aria-hidden="true">${ICONS.x}</span>
    <div>
      <div class="home-xfollow__name">站长的 X 账号</div>
      <div class="home-xfollow__handle">@${esc(X_HANDLE)}</div>
    </div>
  </div>
  <p class="home-xfollow__text"><strong>从 X 来的朋友你好 👋</strong>关注我，了解卡券货源导航的更新和使用技巧。</p>
  <a class="home-xfollow__btn" href="https://x.com/${esc(X_HANDLE)}" target="_blank" rel="nofollow noopener" data-xfollow-link>在 X 上关注我</a>
</aside>`;
  }

  // ---------- 预订广告位弹窗 ----------
  function bookingDialogHtml() {
    return `<dialog id="bookingDialog" class="booking-dialog" aria-labelledby="bookingTitle" aria-describedby="bookingSlot bookingHelp">
  <div class="booking-panel">
    <header class="booking-head">
      <h2 id="bookingTitle"><i>${ICONS.bull}</i>预订广告位</h2>
      <button id="bookingClose" type="button" aria-label="关闭预订窗口">${ICONS.close}</button>
    </header>
    <div class="booking-body">
      <div class="booking-slot">
        <strong id="bookingSlot"></strong>
        <span>建议图片尺寸 <b id="bookingSize"></b></span>
      </div>
      <p id="bookingHelp">请提供推广链接和投放时间，与站方确认档期和费用。</p>
      <figure>
        <img src="${esc(CONTACT_QR)}" width="156" height="156" alt="站方联系方式二维码" loading="lazy" decoding="async">
        <figcaption>扫码或长按识别，联系站方</figcaption>
      </figure>
      ${CONTACT_EMAIL ? `<p class="booking-mail">邮箱：<a href="mailto:${esc(CONTACT_EMAIL)}">${esc(CONTACT_EMAIL)}</a></p>` : ''}
      <button type="button" class="booking-copy" id="bookingCopy"><i>${ICONS.copy}</i><span role="status">复制咨询文案</span></button>
      <textarea id="bookingMessage" readonly rows="3" aria-label="咨询文案" hidden></textarea>
    </div>
  </div>
</dialog>`;
  }

  // ---------- 基础脚本（统计、移动菜单、X 卡片、品牌滚动、目录局部刷新、预订弹窗） ----------
  const BASE_JS = `(function(){
try{var k='kqnav_vid',v=localStorage.getItem(k);if(!v){v=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():Date.now()+'-'+Math.random().toString(16).slice(2);localStorage.setItem(k,v);}var ref='';try{if(document.referrer)ref=document.referrer.split('/')[2]||'';}catch(e){}var from='';try{from=new URLSearchParams(location.search).get('from')||'';}catch(e){}fetch('/api/track',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visitor:v,from:from,ref:ref}),keepalive:true}).catch(function(){});}catch(e){}
(function(){
  var hdr=document.querySelector('.home-header'),nav=document.getElementById('homeNav'),tgl=document.getElementById('mobileMenuToggle');
  if(hdr&&nav&&tgl){tgl.addEventListener('click',function(){var on=hdr.classList.toggle('nav-open');tgl.setAttribute('aria-expanded',on?'true':'false');});document.addEventListener('click',function(e){if(hdr.classList.contains('nav-open')&&!hdr.contains(e.target)){hdr.classList.remove('nav-open');tgl.setAttribute('aria-expanded','false');}});}
  document.querySelectorAll('.qr-panel').forEach(function(d){document.addEventListener('click',function(e){if(d.open&&!d.contains(e.target))d.open=false;});});
})();
(function(){
  var X=${JSON.stringify(X_HANDLE||'')};
  if(!X)return;
  var box=document.getElementById('homeXFollow'),mask=document.getElementById('homeXFollowMask');if(!box||!mask)return;
  var KEY='kqnav_xfollow_closed';try{if(localStorage.getItem(KEY))return;}catch(e){}
  var host='';try{host=document.referrer?new URL(document.referrer).hostname.toLowerCase():'';}catch(e){}
  if(!/(^|\\.)(x\\.com|twitter\\.com|t\\.co)$/.test(host))return;
  box.hidden=false;mask.hidden=false;
  function hide(){box.hidden=true;mask.hidden=true;try{localStorage.setItem(KEY,'1');}catch(e){}}
  box.querySelector('.home-xfollow__close').addEventListener('click',hide);mask.addEventListener('click',hide);
})();
(function(){
  var strip=document.querySelector('.price-strip'),btn=document.getElementById('brandToggle');if(!strip||!btn)return;
  btn.addEventListener('click',function(){var p=strip.classList.toggle('paused');btn.setAttribute('aria-pressed',p?'true':'false');btn.setAttribute('aria-label',p?'继续滚动':'暂停滚动');btn.innerHTML=p?${JSON.stringify(ICONS.play)}:${JSON.stringify(ICONS.pause)};});
})();
(function(){
  var active;
  function refresh(url,push,scroll){
    var cur=document.getElementById('directory');if(!cur){location.assign(url);return;}
    if(active)active.abort();
    var c=active=new AbortController();
    cur.setAttribute('aria-busy','true');
    fetch(url,{signal:c.signal}).then(function(r){if(!r.ok)throw 0;return r.text();}).then(function(t){
      if(active!==c)return;
      var doc=new DOMParser().parseFromString(t,'text/html');
      var next=doc.getElementById('directory');
      if(!next)throw 0;
      if(push)history.pushState(null,'',url);
      cur.replaceWith(next);
      document.title=doc.title;
      if(scroll||next.getBoundingClientRect().top<60)next.scrollIntoView({block:'start'});
    }).catch(function(){if(!c.signal.aborted)location.assign(url);});
  }
  document.addEventListener('click',function(e){
    var a=e.target.closest('#directory a[data-filter], #directory a[data-page]');
    if(!a||a.hasAttribute('aria-current')||e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
    e.preventDefault();
    refresh(a.href,true,a.hasAttribute('data-page'));
  });
  window.addEventListener('popstate',function(){if(document.getElementById('directory'))refresh(location.href,false,false);});
})();
(function(){
  var dlg=document.getElementById('bookingDialog');if(!dlg||typeof dlg.showModal!=='function')return;
  var slot=document.getElementById('bookingSlot'),size=document.getElementById('bookingSize'),msg=document.getElementById('bookingMessage');
  var copy=document.getElementById('bookingCopy'),last='';
  document.addEventListener('click',function(e){
    var t=e.target.closest('[data-reserve]');if(!t)return;
    e.preventDefault();
    last='我想预订「'+(t.getAttribute('data-reserve')||'广告位')+'」（建议图片尺寸 '+(t.getAttribute('data-size')||'')+'），请告知档期和费用。网址：${SITE_URL}';
    slot.textContent=t.getAttribute('data-reserve')||'广告位';size.textContent=t.getAttribute('data-size')||'';msg.value=last;
    if(!dlg.open)dlg.showModal();
  });
  document.getElementById('bookingClose').addEventListener('click',function(){dlg.close();});
  dlg.addEventListener('click',function(e){if(e.target===dlg)dlg.close();});
  if(copy)copy.addEventListener('click',function(){
    var label=copy.querySelector('span');function done(ok){if(label)label.textContent=ok?'已复制咨询文案 ✓':'复制失败，请手动复制';setTimeout(function(){if(label)label.textContent='复制咨询文案';},1800);}
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(last).then(function(){done(true);},function(){msg.hidden=false;msg.select();done(document.execCommand('copy'));});}
    else{msg.hidden=false;msg.select();done(document.execCommand('copy'));}
  });
})();
})();`;

  function shell(opt) {
    const title = esc(opt.title || '卡券货源导航');
    const desc = esc(opt.desc || '');
    const canonical = esc(opt.canonical || (SITE_URL + '/'));
    const kw = esc(opt.keywords || DEFAULT_KEYWORDS);
    const ogImage = esc(opt.image || (SITE_URL + '/og-cover.png'));
    const siteName = '卡券货源导航';
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#2b7fff">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="keywords" content="${kw}">
${verifyMetaHtml()}
${opt.robots ? `<meta name="robots" content="${esc(opt.robots)}">` : ''}
<link rel="canonical" href="${canonical}">
<meta property="og:locale" content="zh_CN">
<meta property="og:type" content="${esc(opt.ogType || 'website')}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${canonical}">
<meta property="og:site_name" content="${siteName}">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="卡券货源导航">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${ogImage}">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${desc}">
<link rel="sitemap" type="application/xml" title="Sitemap" href="/sitemap.xml">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/style.css?v=20261222e">
${opt.extraHead || ''}
${opt.jsonLd ? `<script type="application/ld+json">${opt.jsonLd}</script>` : ''}
</head>
<body>
${headerHtml(opt.active)}
<main class="home-main${opt.mainClass ? ' ' + opt.mainClass : ''}">
${opt.body || ''}
</main>
${footerHtml()}
${xFollowHtml()}
${bookingDialogHtml()}
<script>${BASE_JS}</script>
${opt.scripts || ''}
</body>
</html>`;
  }

  return {
    SITE_URL, SITE_HOST, X_HANDLE, CONTACT_EMAIL, CONTACT_QR, BRANDS, CATEGORIES, PALETTE, DEFAULT_KEYWORDS, ICONS,
    esc, strip, trunc, fmt, jsonLd, logoColor, hostOf, siteHomeUrl, logoHtml, brandIcon,
    headerHtml, footerHtml, shell
  };
}

module.exports = { createUi, BRANDS, CATEGORIES, PALETTE, DEFAULT_KEYWORDS, ICONS };
