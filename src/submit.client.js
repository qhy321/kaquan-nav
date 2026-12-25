(function () {
  var form = document.getElementById('submitForm');
  if (!form) return;
  var name = document.getElementById('siteName');
  var category = document.getElementById('siteCategory');
  var url = document.getElementById('siteUrl');
  var email = document.getElementById('siteEmail');
  var logo = document.getElementById('siteLogo');
  var logoFile = document.getElementById('siteLogoFile');
  var logoPrev = document.getElementById('siteLogoPreview');
  var logoMsg = document.getElementById('logoMsg');
  var desc = document.getElementById('siteDesc');
  var preview = document.getElementById('descPreview');
  var fetchBtn = document.getElementById('fetchDescBtn');
  var submitBtn = document.getElementById('submitBtn');
  var blocked = document.getElementById('submitBlocked');
  var blockedText = document.getElementById('submitBlockedText');
  var success = document.getElementById('submitSuccess');
  var nameDup = document.getElementById('nameDup');
  var urlDup = document.getElementById('urlDup');
  var sysHint = document.getElementById('sysHint');
  var sysText = document.getElementById('sysText');
  var descMsg = document.getElementById('descMsg');
  var formMsg = document.getElementById('formMsg');

  var token = '';
  try { token = localStorage.getItem('kqnav_submit_id') || ''; } catch (e) {}
  if (!/^[a-z0-9-]{16,64}$/i.test(token)) {
    token = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
    try { localStorage.setItem('kqnav_submit_id', token); } catch (e) {}
  }

  function post(u, b) {
    return fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(function (r) {
      return r.json();
    });
  }
  function fieldErr(el, box, msg) {
    if (!box) return;
    box.textContent = msg || '';
    box.hidden = !msg;
    if (el && el.classList) el.classList.toggle('is-error', !!msg);
  }
  function showBlocked(msg) {
    blockedText.textContent = msg;
    blocked.hidden = false;
    form.hidden = true;
    success.hidden = true;
  }
  function check(extra) {
    var b = { local: token };
    if (extra) for (var k in extra) b[k] = extra[k];
    return post('/api/submit/check', b).then(function (r) {
      if (!r || r.error) return r || {};
      if (r.blocked) showBlocked(r.blocked);
      if (extra && extra.name != null) fieldErr(name, nameDup, r.name_dup || '');
      if (extra && extra.url != null) fieldErr(url, urlDup, r.url_dup || '');
      return r;
    }).catch(function () { return {}; });
  }
  check({});

  name.addEventListener('change', function () {
    var v = name.value.trim();
    if (!v) { fieldErr(name, nameDup, ''); return; }
    check({ name: v });
  });

  var sysTimer = null;
  url.addEventListener('change', function () {
    var v = url.value.trim();
    if (!v) { fieldErr(url, urlDup, ''); sysHint.hidden = true; return; }
    check({ url: v });
    clearTimeout(sysTimer);
    if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(v)) return;
    sysTimer = setTimeout(function () {
      post('/api/detect-system', { domain: v }).then(function (r) {
        if (r && r.system) { sysText.textContent = '已自动识别发卡系统：' + r.system; sysHint.hidden = false; }
        else if (r && r.message) { sysText.textContent = r.message; sysHint.hidden = false; }
      }).catch(function () {});
    }, 400);
  });

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var max = 256, w = img.width || max, h = img.height || max;
            if (w > max || h > max) { var s = max / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            var x = c.getContext('2d');
            x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
            x.drawImage(img, 0, 0, w, h);
            var out = c.toDataURL('image/webp', 0.86);
            if (out.indexOf('data:image/webp') !== 0) out = c.toDataURL('image/png');
            resolve(out);
          } catch (e) { reject(e); }
        };
        img.onerror = function () { reject(new Error('decode')); };
        img.src = fr.result;
      };
      fr.onerror = function () { reject(new Error('read')); };
      fr.readAsDataURL(file);
    });
  }

  logoFile.addEventListener('change', function () {
    var f = logoFile.files && logoFile.files[0];
    if (!f) return;
    logoMsg.hidden = true;
    if (f.size > 2 * 1024 * 1024) {
      logoMsg.textContent = '图片不能超过 2 MB'; logoMsg.hidden = false; logoFile.value = ''; return;
    }
    if (!/^image\//i.test(f.type) && !/\.ico$/i.test(f.name)) {
      logoMsg.textContent = '仅支持 JPG、PNG、WebP、GIF 或 ICO 图片'; logoMsg.hidden = false; logoFile.value = ''; return;
    }
    compressImage(f).then(function (data) {
      logoPrev.src = data;
      return post('/api/submit/upload-logo', { data: data });
    }).then(function (r) {
      if (r && r.url) { logo.value = r.url; }
      else { throw new Error((r && r.error) || '上传失败'); }
    }).catch(function (err) {
      if (err && err.message === 'decode') {
        var fr = new FileReader();
        fr.onload = function () {
          logoPrev.src = fr.result;
          post('/api/submit/upload-logo', { data: fr.result }).then(function (r) {
            if (r && r.url) logo.value = r.url;
            else { logoMsg.textContent = (r && r.error) || '图标上传失败，请更换图片重试'; logoMsg.hidden = false; logo.value = ''; }
          }).catch(function () { logoMsg.textContent = '图标上传失败，请稍后重试'; logoMsg.hidden = false; logo.value = ''; });
        };
        fr.readAsDataURL(f);
      } else {
        logoMsg.textContent = (err && err.message) || '图标上传失败，请更换图片重试';
        logoMsg.hidden = false; logo.value = '';
      }
    });
  });

  var pvSeq = 0, pvTimer = null;
  var PV_TIP = '填写介绍后，这里会显示预览。';
  function doPreview() {
    var v = desc.value;
    var seq = ++pvSeq;
    if (!v.trim()) { preview.textContent = PV_TIP; preview.classList.remove('has'); return; }
    clearTimeout(pvTimer);
    pvTimer = setTimeout(function () {
      post('/api/submit/preview', { html: v }).then(function (r) {
        if (seq !== pvSeq) return;
        if (r && typeof r.html === 'string') {
          preview.innerHTML = r.html || '<p></p>';
          preview.classList.add('has');
        }
      }).catch(function () {});
    }, 220);
  }
  desc.addEventListener('input', function () {
    if (descMsg && desc.value.trim()) descMsg.hidden = true;
    doPreview();
  });
  if (desc.value.trim()) doPreview();

  var modeTabs = form.querySelectorAll('.desc-mode-tabs button');
  var modePanels = form.querySelectorAll('.desc-mode-panel');
  Array.prototype.forEach.call(modeTabs, function (b) {
    b.addEventListener('click', function () {
      Array.prototype.forEach.call(modeTabs, function (x) { x.classList.toggle('active', x === b); });
      var mode = b.getAttribute('data-mode');
      Array.prototype.forEach.call(modePanels, function (p) {
        p.classList.toggle('active', p.getAttribute('data-panel') === mode);
      });
    });
  });

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  fetchBtn.addEventListener('click', function () {
    var v = url.value.trim();
    if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(v)) {
      fieldErr(url, urlDup, '请先填写正确的网站链接（https:// 开头）');
      url.focus();
      return;
    }
    fieldErr(url, urlDup, '');
    fetchBtn.disabled = true;
    fetchBtn.textContent = '正在读取网页…';
    fetch('/api/links/fetch-tdk?url=' + encodeURIComponent(v))
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (r && r.error) {
          descMsg.textContent = r.error; descMsg.hidden = false;
        } else {
          var html = '';
          if (r.title && r.description) html = '<h3>' + escHtml(r.title) + '</h3><p>' + escHtml(r.description) + '</p>';
          else if (r.description) html = '<p>' + escHtml(r.description) + '</p>';
          else if (r.title) html = '<p>' + escHtml(r.title) + '</p>';
          if (!html) {
            descMsg.textContent = '未读取到网页标题或描述，请手动填写介绍'; descMsg.hidden = false;
          } else {
            desc.value = html;
            descMsg.hidden = true;
            doPreview();
          }
        }
        fetchBtn.disabled = false;
        fetchBtn.textContent = '根据链接自动获取';
      })
      .catch(function () {
        descMsg.textContent = '读取失败，请稍后重试或手动填写'; descMsg.hidden = false;
        fetchBtn.disabled = false;
        fetchBtn.textContent = '根据链接自动获取';
      });
  });

  form.addEventListener('submit', function (e) { e.preventDefault(); });

  function showFormMsg(msg) {
    if (!formMsg) return;
    formMsg.className = 'form-msg ' + (msg ? 'err' : '');
    formMsg.textContent = msg || '';
  }

  submitBtn.addEventListener('click', function () {
    var b = {
      name: name.value.trim(),
      category: category.value,
      url: url.value.trim(),
      email: email.value.trim(),
      logo: logo.value,
      description: desc.value.trim(),
      local: token
    };
    if (!b.name) { fieldErr(name, nameDup, '请填写网站名称'); name.focus(); return; }
    if (!b.category) { showFormMsg('请选择分类'); category.focus(); return; }
    if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(b.url)) { fieldErr(url, urlDup, '请填写正确的网站链接（https:// 开头）'); url.focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) { showFormMsg('请填写正确的联系邮箱'); email.focus(); return; }
    if (!b.description) { descMsg.textContent = '请填写介绍内容'; descMsg.hidden = false; desc.focus(); return; }
    showFormMsg('');
    submitBtn.disabled = true;
    submitBtn.textContent = '提交中…';
    post('/api/submissions', b).then(function (r) {
      submitBtn.disabled = false;
      submitBtn.textContent = '提交申请';
      if (r && r.blocked) { showBlocked(r.blocked); return; }
      if (!r || r.error) { showFormMsg((r && r.error) || '提交失败，请稍后重试'); return; }
      form.hidden = true;
      success.hidden = false;
      try { success.focus(); success.scrollIntoView({ block: 'center' }); } catch (e) {}
    }).catch(function () {
      submitBtn.disabled = false;
      submitBtn.textContent = '提交申请';
      showFormMsg('网络异常，请稍后重试');
    });
  });
})();
