(function () {
  var form = document.getElementById('priceSearchForm');
  var input = document.getElementById('priceKeyword');
  var box = document.getElementById('priceResults');
  if (!form || !input || !box) return;
  var filters = document.getElementById('priceFilters');
  var include = document.getElementById('includeKeyword');
  var exclude = document.getElementById('excludeKeyword');
  var sort = document.getElementById('priceSort');
  var reset = document.getElementById('resetFilterBtn');
  var retry = document.getElementById('retryBtn');
  var progress = document.getElementById('priceProgress');
  var statusEl = document.getElementById('progressText');
  var empty = document.getElementById('priceEmpty');
  var emptyTitle = document.getElementById('emptyTitle');
  var emptyNote = document.getElementById('emptyNote');
  var list = document.getElementById('quoteList');
  var tbody = list ? list.querySelector('tbody') : null;
  var more = document.getElementById('moreResults');
  var expand = document.getElementById('expandBrands');
  var grid = document.getElementById('productGrid');
  var PAGE = 60;
  var rows = [];
  var summary = { total: 0, ok: 0 };
  var shown = PAGE;
  var running = false;
  var current = input.defaultValue.trim();

  function showEmpty(title, note) {
    if (!empty) return;
    empty.hidden = false;
    if (emptyTitle) emptyTitle.textContent = title;
    if (emptyNote) emptyNote.textContent = note;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function words(el) {
    return (el && el.value ? el.value.toLowerCase().trim().split(/\s+/) : []).filter(Boolean);
  }
  function collect(r) {
    rows = [];
    var okN = 0, emptyN = 0, failN = 0;
    (r.results || []).forEach(function (res) {
      if (!res) return;
      if (!res.ok) {
        if (res.responded === false) failN++; else emptyN++;
        return;
      }
      okN++;
      (res.items || []).forEach(function (it) {
        var price = Number(it.priceNum);
        if (!isFinite(price) || price <= 0) return;
        rows.push({
          name: it.title || '未命名商品',
          site_name: res.site_name || '—',
          price: price,
          site_id: res.site_id
        });
      });
    });
    var tot = (r.results || []).length;
    summary = (r.summary && typeof r.summary.empty === 'number')
      ? r.summary
      : { total: tot, ok: okN, empty: emptyN, fail: failN };
  }
  function filteredRows() {
    var required = words(include);
    var banned = words(exclude);
    var direction = sort && sort.value === 'desc' ? -1 : 1;
    return rows.filter(function (row) {
      var name = String(row.name).toLowerCase();
      return required.every(function (w) { return name.indexOf(w) >= 0; }) &&
        !banned.some(function (w) { return name.indexOf(w) >= 0; });
    }).sort(function (a, b) { return direction * (a.price - b.price); });
  }
  function render() {
    var filtered = filteredRows();
    var total = summary.total || 0;
    var ok = summary.ok || 0;
    var emptyN = summary.empty || 0;
    var failed = (typeof summary.fail === 'number') ? summary.fail : Math.max(0, total - ok - emptyN);
    if (statusEl) {
      statusEl.textContent = '已查 ' + total + ' 站 · ' + ok + ' 站有报价'
        + (emptyN ? ' · ' + emptyN + ' 站无匹配' : '')
        + (failed ? ' · ' + failed + ' 站未响应' : '')
        + ' · ' + filtered.length + ' 条报价';
    }
    if (progress) {
      progress.max = total || 1;
      progress.value = total ? ok : 0;
    }
    if (filters) filters.hidden = !rows.length;
    if (!filtered.length) {
      if (list) list.hidden = true;
      if (running) showEmpty('正在查询报价…', '各站点返回的报价会陆续显示。');
      else if (rows.length) showEmpty('没有符合筛选条件的商品', '试试减少关键词，或重置筛选。');
      else if (total && failed >= total) showEmpty('暂时无法取得报价', '所有查价站点均未返回有效响应，请稍后重试。');
      else if (total && ok === 0 && emptyN > 0 && failed === 0) showEmpty('没有找到匹配的报价', '已查询的站点暂未上架相关商品，试试更短的关键词，如「山姆」「腾讯视频」。');
      else showEmpty('没有找到匹配的报价', '试试更短的商品名称，或切换上方的热门卡券。');
      return;
    }
    if (empty) empty.hidden = true;
    if (list) list.hidden = false;
    if (!tbody) return;
    var html = '';
    filtered.slice(0, shown).forEach(function (row) {
      var id = Number(row.site_id);
      var link = (isFinite(id) && id > 0) ? '<a href="/site/' + id + '">查看站点</a>' : '';
      html += '<tr><td>' + esc(row.name) + '</td><td>' + esc(row.site_name) + '</td><td>¥' + row.price.toFixed(2) + '</td><td>' + link + '</td></tr>';
    });
    tbody.innerHTML = html;
    if (more) more.hidden = shown >= filtered.length;
  }
  function setUrl(kw) {
    if (location.pathname !== '/price-check') return;
    try { history.replaceState(null, '', '/price-check?keyword=' + encodeURIComponent(kw)); } catch (e) {}
  }
  function run(kw) {
    if (!kw || running) return;
    running = true;
    rows = [];
    summary = { total: 0, ok: 0, empty: 0, fail: 0 };
    shown = PAGE;
    current = kw;
    if (retry) retry.hidden = true;
    if (filters) filters.hidden = true;
    if (list) list.hidden = true;
    if (progress) { progress.hidden = false; progress.removeAttribute('value'); }
    if (statusEl) statusEl.textContent = '正在连接站点…';
    showEmpty('正在查询报价…', '各站点返回的报价会陆续显示。');
    setUrl(kw);
    fetch('/api/compare?kw=' + encodeURIComponent(kw))
      .then(function (r) { return r.json(); })
      .then(function (r) {
        running = false;
        if (progress) progress.hidden = true;
        if (retry) retry.hidden = false;
        if (r && r.error) {
          if (statusEl) statusEl.textContent = '';
          if (list) list.hidden = true;
          if (filters) filters.hidden = true;
          showEmpty('暂时无法取得报价', '请稍后重试，或换一个关键词。');
          return;
        }
        collect(r || {});
        render();
      })
      .catch(function () {
        running = false;
        if (progress) progress.hidden = true;
        if (retry) retry.hidden = false;
        if (statusEl) statusEl.textContent = '';
        if (list) list.hidden = true;
        if (filters) filters.hidden = true;
        showEmpty('暂时无法取得报价', '请稍后重试，或换一个关键词。');
      });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var term = (input.value || '').trim();
    if (!term) { input.reportValidity(); return; }
    if (location.pathname !== '/price-check') { location.assign('/price-check?keyword=' + encodeURIComponent(term)); return; }
    if (term === current && rows.length && !running) { render(); return; }
    run(term);
  });
  [include, exclude, sort].forEach(function (el) {
    if (!el) return;
    el.addEventListener('input', function () { shown = PAGE; render(); });
    el.addEventListener('change', function () { shown = PAGE; render(); });
  });
  if (reset) reset.addEventListener('click', function () {
    if (include) include.value = '';
    if (exclude) exclude.value = '';
    if (sort) sort.value = 'asc';
    shown = PAGE;
    render();
  });
  if (more) more.addEventListener('click', function () { shown += PAGE; render(); });
  if (retry) retry.addEventListener('click', function () {
    var term = (input.value || '').trim() || current;
    if (term) run(term);
  });

  if (expand && grid) {
    var mq = window.matchMedia ? matchMedia('(max-width: 760px)') : null;
    var chev = expand.querySelector('.brand-more-ic');
    var chevHtml = chev ? chev.outerHTML : '';
    function applyBrands(open) {
      if (!mq) return;
      expand.hidden = !mq.matches;
      expand.setAttribute('aria-expanded', open ? 'true' : 'false');
      expand.innerHTML = (open ? '收起 ' : '全部品牌 ') + chevHtml;
      grid.classList.toggle('compact', mq.matches && !open);
    }
    applyBrands(false);
    if (mq && mq.addEventListener) mq.addEventListener('change', function () { applyBrands(false); });
    expand.addEventListener('click', function () { applyBrands(expand.getAttribute('aria-expanded') !== 'true'); });
  }

  if (current) run(current);
})();
