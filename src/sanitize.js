/**
 * 投稿「网站介绍」富文本清洗（白名单，与前台说明保持一致）
 * - 允许的标签/属性/样式才保留，其余自动去掉
 * - 危险标签（script/style/iframe/form/音视频等）连同内容一起删除
 * - 纯文本自动转段落/列表
 */
const cheerio = require('cheerio');

const ALLOWED_TAGS = new Set([
  'p', 'h2', 'h3', 'h4', 'h5', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'small', 'code', 'pre',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'div', 'section', 'span', 'blockquote', 'figure', 'figcaption', 'a', 'img', 'sub', 'sup', 'del', 'ins', 'kbd'
]);
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'form', 'input', 'button', 'select', 'textarea', 'option', 'video', 'audio', 'source',
  'track', 'object', 'embed', 'applet', 'svg', 'math', 'noscript', 'template', 'link', 'meta', 'base', 'frame', 'frameset'
]);
const ALLOWED_ATTRS = {
  a: ['href', 'title', 'target', 'rel'],
  img: ['src', 'alt', 'title', 'width', 'height'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan'],
  '*': ['style', 'title', 'align']
};

const STYLE_PROPS = new Set([
  'color', 'background', 'background-color', 'background-image', 'font-size', 'font-weight', 'font-style',
  'text-decoration', 'text-decoration-line', 'text-align', 'line-height', 'letter-spacing',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-width', 'border-style', 'border-color', 'border-radius',
  'width', 'height', 'max-width', 'min-width', 'max-height', 'min-height', 'box-shadow',
  'display', 'flex', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content',
  'gap', 'row-gap', 'column-gap', 'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row',
  'text-transform', 'white-space', 'word-break', 'overflow-wrap', 'vertical-align'
]);
const DISPLAY_OK = new Set(['block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'table', 'table-row', 'table-cell']);
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.%\s,]+\)|hsla?\(\s*[\d.%\s,]+\)|[a-z]{3,20})$/i;
const GRADIENT_RE = /^(linear|radial)-gradient\(\s*[-\w.%#,\s()]+\)$/i;
const LEN_RE = /^-?\d+(\.\d+)?(px|%|em|rem)?$/;
const BORDER_STYLE_RE = /^(none|solid|dashed|dotted|double)$/i;

function escText(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function safeUrl(raw, forImg) {
  const v = String(raw || '').trim();
  if (!v) return '';
  if (/^\/\//.test(v)) return '';
  if (/^\/(?!\/)/.test(v)) return forImg && !/^\/uploads\//i.test(v) ? v : v;
  if (forImg && /^\/uploads\//i.test(v)) return v;
  try {
    const u = new URL(v);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    if (!forImg && (u.protocol === 'mailto:' || u.protocol === 'tel:')) return v;
  } catch (e) {}
  return '';
}

function clampPx(num, min, max) {
  const n = parseFloat(num);
  if (!isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

function cleanStyle(raw) {
  const out = [];
  String(raw || '').split(';').forEach(part => {
    const idx = part.indexOf(':');
    if (idx < 0) return;
    const prop = part.slice(0, idx).trim().toLowerCase();
    let val = part.slice(idx + 1).trim();
    if (!prop || !val) return;
    if (!STYLE_PROPS.has(prop)) return;
    const low = val.toLowerCase();
    if (/url\s*\(|expression|javascript:|@import|behavior|var\s*\(|attr\s*\(/.test(low)) return;
    if (/position\s*:|z-index|transform|opacity|filter|clip|content\s*:/.test(low)) return;
    if (prop === 'background-image') {
      val = val.replace(/\s+/g, ' ');
      if (!GRADIENT_RE.test(val)) return;
    } else if (prop === 'background') {
      // 只允许纯色 / 简单渐变
      const m = val.match(GRADIENT_RE);
      if (!m && !COLOR_RE.test(val) && !/^(none|transparent)$/i.test(val)) return;
      if (m && /url/i.test(val)) return;
    } else if (prop === 'color' || prop === 'background-color' || prop === 'border-color') {
      if (!COLOR_RE.test(val)) return;
    } else if (prop === 'font-size') {
      const m = val.match(/^(\d+(?:\.\d+)?)px$/i);
      if (!m) return;
      val = clampPx(m[1], 12, 40) + 'px';
    } else if (prop === 'font-weight') {
      if (!/^(normal|bold|bolder|lighter|[1-9]00)$/i.test(val)) return;
    } else if (prop === 'font-style') {
      if (!/^(normal|italic|oblique)$/i.test(val)) return;
    } else if (prop === 'display') {
      if (!DISPLAY_OK.has(low)) return;
    } else if (prop === 'line-height') {
      if (/^\d+(\.\d+)?$/.test(val)) {
        const n = clampPx(val, 1, 3);
        val = String(n);
      } else if (/^(\d+(\.\d+)?)px$/i.test(val)) {
        val = clampPx(val, 12, 60) + 'px';
      } else if (!/^(normal|inherit)$/i.test(val)) return;
    } else if (prop === 'letter-spacing') {
      if (!/^\d+(\.\d+)?(px|em)$/i.test(val)) return;
      val = clampPx(val, 0, 8) + (/(em)$/i.test(val) ? 'em' : 'px');
    } else if (prop === 'text-align') {
      if (!/^(left|center|right|justify)$/i.test(val)) return;
    } else if (prop === 'border-style') {
      if (!BORDER_STYLE_RE.test(val)) return;
    } else if (prop === 'box-shadow') {
      if (/url|inset\s*\(/.test(low) || !/^[\d.#a-z\s,()-]+$/i.test(val)) return;
    } else if (prop === 'margin' || prop.startsWith('margin-')) {
      if (low.includes('-')) {
        // 禁止负边距
        if (/(^|\s)-\d/.test(low)) return;
      }
      const toks = val.split(/\s+/);
      if (toks.some(t => t !== 'auto' && !/^\d+(\.\d+)?(px|%|em|rem|0)?$/i.test(t))) return;
      val = toks.map(t => {
        if (t === 'auto' || t === '0' || t === '0px') return t;
        return clampPx(t, 0, 80) + (/px$/i.test(t) ? 'px' : '');
      }).filter(Boolean).join(' ');
      if (!val) return;
    } else if (prop === 'padding' || prop.startsWith('padding-') || prop === 'gap' || prop === 'row-gap' || prop === 'column-gap') {
      const toks = val.split(/\s+/);
      if (toks.some(t => !/^\d+(\.\d+)?(px|%|em|rem|0)?$/i.test(t))) return;
      val = toks.map(t => (t === '0' || t === '0px') ? '0' : clampPx(t, 0, 80) + (/px$/i.test(t) ? 'px' : '')).join(' ');
      if (!val) return;
    } else if (prop === 'border-radius' || prop === 'border-width') {
      const toks = val.split(/\s+/);
      if (toks.some(t => !/^\d+(\.\d+)?(px|%|0)?$/i.test(t))) return;
      val = toks.map(t => clampPx(t, 0, 80) + (/px$/i.test(t) ? 'px' : '')).join(' ');
    } else if (prop === 'border') {
      // 允许 1px solid #ccc 这类简写
      const parts = val.split(/\s+/);
      const ok = parts.length <= 4 && parts.every(t => /^\d+(\.\d+)?px$/i.test(t) || BORDER_STYLE_RE.test(t) || COLOR_RE.test(t));
      if (!ok) return;
    } else if (prop.startsWith('border-')) {
      const parts = val.split(/\s+/);
      const ok = parts.every(t => /^\d+(\.\d+)?px$/i.test(t) || BORDER_STYLE_RE.test(t) || COLOR_RE.test(t));
      if (!ok) return;
    } else if (prop === 'width' || prop === 'height' || prop === 'max-width' || prop === 'min-width' || prop === 'max-height' || prop === 'min-height') {
      if (!/^(auto|\d+(\.\d+)?(px|%|em|rem))$/i.test(val)) return;
      if (prop !== 'max-width' && prop !== 'max-height') {
        const m = val.match(/^(\d+(?:\.\d+)?)(px|%)$/i);
        if (m && m[2] === 'px') val = clampPx(m[1], 0, 1000) + 'px';
      }
    } else if (prop === 'flex') {
      if (!/^(none|\d+(\s+\d+)?(\s+auto)?|auto)$/i.test(val)) return;
    } else if (prop === 'flex-direction') {
      if (!/^(row|column|row-reverse|column-reverse)$/i.test(low)) return;
    } else if (prop === 'flex-wrap') {
      if (!/^(wrap|nowrap|wrap-reverse)$/i.test(low)) return;
    } else if (prop === 'justify-content') {
      if (!/^(flex-start|flex-end|center|space-between|space-around|space-evenly|start|end)$/i.test(low)) return;
    } else if (prop === 'align-items' || prop === 'align-content') {
      if (!/^(flex-start|flex-end|center|baseline|stretch|start|end|space-between|space-around)$/i.test(low)) return;
    } else if (prop === 'grid-template-columns' || prop === 'grid-template-rows' || prop === 'grid-column' || prop === 'grid-row') {
      if (!/^[\w\s./%(),-]+$/.test(val)) return;
    } else if (prop === 'white-space') {
      if (!/^(normal|nowrap|pre-line|pre-wrap)$/i.test(low)) return;
    } else if (prop === 'word-break') {
      if (!/^(normal|break-all|break-word|keep-all)$/i.test(low)) return;
    } else if (prop === 'overflow-wrap') {
      if (!/^(normal|anywhere|break-word)$/i.test(low)) return;
    } else if (prop === 'vertical-align') {
      if (!/^(baseline|top|middle|bottom|text-top|text-bottom)$/i.test(low)) return;
    } else if (prop === 'text-transform') {
      if (!/^(none|capitalize|uppercase|lowercase)$/i.test(low)) return;
    } else if (prop === 'text-decoration' || prop === 'text-decoration-line') {
      if (!/^(none|underline|line-through|overline)$/i.test(low)) return;
    }
    out.push(prop + ':' + val);
  });
  return out.join(';');
}

function cleanAttrs($, el, tag) {
  const $el = $(el);
  const allow = new Set([...(ALLOWED_ATTRS[tag] || []), ...ALLOWED_ATTRS['*']]);
  Object.keys(el.attribs || {}).forEach(name => {
    const low = name.toLowerCase();
    if (!allow.has(low)) { $el.removeAttr(name); return; }
  });
  if ($el.attr('style') != null) {
    const st = cleanStyle($el.attr('style'));
    if (st) $el.attr('style', st); else $el.removeAttr('style');
  }
  if ($el.attr('title') != null) $el.attr('title', String($el.attr('title')).slice(0, 120));
  if ($el.attr('align') != null) {
    const a = String($el.attr('align')).toLowerCase();
    if (/^(left|center|right)$/.test(a)) $el.attr('align', a); else $el.removeAttr('align');
  }
  if (tag === 'a') {
    const href = safeUrl($el.attr('href'), false);
    if (href) {
      $el.attr('href', href);
      if (/^https?:\/\//i.test(href)) {
        $el.attr('rel', 'nofollow noopener noreferrer');
        if ($el.attr('target') === '_blank') $el.attr('target', '_blank'); else $el.removeAttr('target');
      } else {
        $el.removeAttr('target');
        $el.removeAttr('rel');
      }
    } else {
      $el.removeAttr('href');
      $el.removeAttr('target');
    }
  }
  if (tag === 'img') {
    const src = safeUrl($el.attr('src'), true);
    if (!src) { $el.remove(); return false; }
    $el.attr('src', src);
    ['width', 'height'].forEach(k => {
      if ($el.attr(k) != null) {
        const n = parseInt($el.attr(k), 10);
        if (n > 0 && n <= 2000) $el.attr(k, String(n)); else $el.removeAttr(k);
      }
    });
    $el.attr('alt', String($el.attr('alt') || '').slice(0, 120));
    $el.attr('loading', 'lazy');
  }
  if (tag === 'td' || tag === 'th') {
    ['colspan', 'rowspan'].forEach(k => {
      if ($el.attr(k) != null) {
        const n = parseInt($el.attr(k), 10);
        if (n > 0 && n <= 50) $el.attr(k, String(n)); else $el.removeAttr(k);
      }
    });
  }
  return true;
}

function walk($, el) {
  const children = (el.children || []).slice();
  for (const node of children) {
    if (node.type === 'text') continue;
    if (node.type !== 'tag' && node.type !== 'script' && node.type !== 'style') continue;
    const tag = String(node.name || '').toLowerCase();
    if (DROP_WITH_CONTENT.has(tag)) { $(node).remove(); continue; }
    if (!ALLOWED_TAGS.has(tag)) {
      // 未知标签：保留内容、去掉标签
      walk($, node);
      $(node).replaceWith($(node).contents());
      continue;
    }
    if (!cleanAttrs($, node, tag)) continue;
    walk($, node);
  }
}

function isHtml(text) {
  return /<\/?[a-z][a-z0-9-]*(\s[^<>]*)?>/i.test(String(text || ''));
}

function plainToHtml(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split(/\n+/).map(x => x.trim()).filter(Boolean);
  let html = '';
  let ul = [];
  const flush = () => {
    if (ul.length) { html += '<ul class="feat">' + ul.map(x => '<li>' + x + '</li>').join('') + '</ul>'; ul = []; }
  };
  for (const line of lines) {
    if (/^[•·\-*]\s*/.test(line)) {
      const t = line.replace(/^[•·\-*]\s*/, '');
      const m = t.match(/^([^：:]{2,12})[：:]\s*(.+)$/);
      ul.push(m ? '<strong>' + escText(m[1]) + '</strong>：' + escText(m[2]) : escText(t));
    } else {
      flush();
      html += '<p>' + escText(line) + '</p>';
    }
  }
  flush();
  return html || '<p></p>';
}

function sanitizeHtml(input) {
  const raw = String(input == null ? '' : input).replace(/\u0000/g, '').slice(0, 60000);
  if (!raw.trim()) return '';
  if (!isHtml(raw)) return plainToHtml(raw);
  const $ = cheerio.load('<div id="__kq_root">' + raw + '</div>', null, false);
  const root = $('#__kq_root');
  walk($, root.get(0));
  let out = root.html() || '';
  out = out.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  return out.trim();
}

function plainExcerpt(input, max) {
  const n = max || 120;
  let s = String(input || '');
  if (isHtml(s)) {
    s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'");
  }
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

module.exports = { sanitizeHtml, plainToHtml, isHtml, plainExcerpt, escText };
