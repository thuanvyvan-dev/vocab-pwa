// SQLite RPC on PC or the local OnePlus bridge.
(function () {
  var endpoint = 'http://127.0.0.1:17890/learning/rpc';
  if (location.hostname === '127.0.0.1' && location.port === '8795') endpoint = location.origin+'/exec';
  if (/^#u=/.test(location.hash)) history.replaceState(null,'',location.pathname+location.search);
  var $ = function (id) { return document.getElementById(id); };
  var UI_CACHE = 'vocab-ui-v1';
  var UI_KEY = location.pathname.replace(/[^/]*$/, '') + '__ui_vocab';

  function rpc(fn, args) {
    return fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ type: 'rpc', fn: fn, args: args || [] })
    })
      .then(function (r) { return r.text(); })
      .then(function (t) {
        var j;
        try { j = JSON.parse(t); } catch (_) { throw new Error('Máy chủ trả lỗi: ' + String(t).slice(0, 120)); }
        if (!j.ok) throw new Error(j.error || j.e || 'Lỗi máy chủ');
        return j.r;
      }, function (e) {
        throw new Error('Mất mạng (' + (e && e.message || e) + ')');
      });
  }
  window.VOCAB_RPC = rpc;

  function setup(msg) {
    var f = $('app');
    if (f) f.remove();
    var s = $('setup');
    s.style.display = 'block';
    $('boot').style.display = 'none';
    $('sMsg').textContent = msg || '';
    $('sGo').onclick = function () { location.reload(); };
  }

  var SHIM = '(function(){var R=parent.VOCAB_RPC;function mk(s,f,u){return new Proxy({},{get:function(_,p){' +
    'if(p==="withSuccessHandler")return function(x){return mk(x,f,u)};if(p==="withFailureHandler")return function(x){return mk(s,x,u)};' +
    'if(p==="withUserObject")return function(x){return mk(s,f,x)};return function(){var a=[].slice.call(arguments);' +
    'R(p,a).then(function(r){if(s)s(r,u)},function(e){if(f)f(e,u);else console.error(e)})}}})}' +
    'window.google={script:{run:new Proxy({},{get:function(_,p){return mk()[p]}})}};})();';

  function syncFrameViewport_() {
    var f = $('app');
    if (!f || !window.visualViewport) return;
    // Keyboard open: the visual viewport shrinks and may pan; the frame follows both so the
    // app's own scroller (and caret-follow.js) sees exactly the visible area.
    f.style.height = Math.round(window.visualViewport.height) + 'px';
    f.style.top = Math.round(window.visualViewport.offsetTop) + 'px';
    f.style.bottom = 'auto';
    // Floating install/update pills must not sit on top of the field being typed in.
    document.body.classList.toggle('kb-open', window.visualViewport.height < window.innerHeight * 0.8);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncFrameViewport_);
    window.visualViewport.addEventListener('scroll', syncFrameViewport_);
  }

  // In trang: Ctrl+P in thẳng khung app; in từ menu trình duyệt thì kéo khung cao bằng cả nội dung.
  window.addEventListener('keydown', function (e) {
    var f = $('app');
    if (f && (e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 'p') {
      e.preventDefault(); f.contentWindow.focus(); f.contentWindow.print();
    }
  });
  var printStyle = null;
  window.addEventListener('beforeprint', function () {
    var f = $('app'), d = f && f.contentDocument;
    if (!d) return;
    printStyle = f.getAttribute('style');
    d.documentElement.classList.add('vm-print');
    f.style.position = 'static';
    f.style.height = d.documentElement.scrollHeight + 'px';
    document.documentElement.style.height = document.body.style.height = 'auto';
    document.documentElement.style.setProperty('-webkit-print-color-adjust', 'exact');
  });
  window.addEventListener('afterprint', function () {
    var f = $('app'), d = f && f.contentDocument;
    if (!d) return;
    d.documentElement.classList.remove('vm-print');
    if (printStyle == null) f.removeAttribute('style'); else f.setAttribute('style', printStyle);
    document.documentElement.style.height = document.body.style.height = '';
    syncFrameViewport_();
  });

  function mount(html) {
    var pre = '<script>window.VOCAB_PWA=' + JSON.stringify({ exec: endpoint }) + ';' + SHIM + '<\/script>';
    var i = html.search(/<head[^>]*>/i);
    html = i >= 0 ? html.replace(/<head[^>]*>/i, function (m) { return m + pre; }) : pre + html;
    var f = $('app');
    if (!f) {
      f = document.createElement('iframe');
      f.id = 'app';
      f.setAttribute('allow', 'camera; microphone; autoplay; clipboard-write; clipboard-read');
      document.body.appendChild(f);
    }
    // A real same-origin URL (served by sw.js from cache) instead of srcdoc: browser extensions such as
    // dictionary pop-ups only inject into frames with an http(s) address. Without a controlling service worker, fall back to srcdoc.
    var frameUrl = new URL('app-frame.html', location.href);
    var swReady = 'serviceWorker' in navigator && 'caches' in window
      ? Promise.race([navigator.serviceWorker.ready, new Promise(function (r) { setTimeout(r, 1500); })])
      : Promise.resolve();
    swReady.then(function () {
      if (!navigator.serviceWorker || !navigator.serviceWorker.controller) throw new Error('no sw');
      return caches.open('vocab-frame-v1').then(function (c) {
        return c.put(frameUrl.origin + frameUrl.pathname, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
      });
    }).then(function () {
      f.removeAttribute('srcdoc');
      f.src = frameUrl.pathname + '?t=' + Date.now();
    }).catch(function () { f.srcdoc = html; });
    syncFrameViewport_();
    $('boot').style.display = 'none';
  }

  function extractVer_(html) {
    var m = String(html || '').match(/<meta\s+name=["']vocab-ver["']\s+content=["']([^"']+)["']/i);
    return m ? m[1] : '';
  }

  function getText_(url) {
    return fetch(url, { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(function (t) {
        if (!/<html/i.test(t)) throw new Error('Giao diện tải về không đúng');
        return t;
      });
  }
  function fetchUi() {
    return getText_('ui.html?_t=' + Date.now());
  }

  // Static JSON data next to the shell (e.g. hsk4.v1.json), cached by the service worker.
  window.VOCAB_STATIC_JSON = function (name) {
    if (!/^[\w.-]+\.json$/.test(String(name))) return Promise.reject(new Error('bad name'));
    return fetch(name).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  };

  // Offline pinyin dictionary for the UI (instant pinyin): fetched once, cached by the service worker.
  var zhDictP = null;
  window.VOCAB_ZH_DICT = function () {
    if (!zhDictP) {
      zhDictP = fetch('zh-dict.v2.json').then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).catch(function (e) { zhDictP = null; throw e; });
    }
    return zhDictP;
  };

  function start() {
    var hasCaches = 'caches' in window;
    var getCached = hasCaches
      ? caches.open(UI_CACHE).then(function (c) { return c.match(UI_KEY); }).then(function (r) { return r ? r.text() : null; })
      : Promise.resolve(null);

    var startedAt = Date.now();
    getCached.then(function (old) {
      if (old) mount(old);
      fetchUi().then(function (t) {
        if (hasCaches) {
          caches.open(UI_CACHE).then(function (c) {
            c.put(UI_KEY, new Response(t, { headers: { 'Content-Type': 'text/html' } }));
          });
        }
        if (!old) {
          mount(t);
        } else if (t !== old) {
          var u = $('upd');
          if (u) {
            var newV = extractVer_(t);
            u.textContent = '🔄 Có bản mới ' + (newV ? newV + ' ' : '') + '— chạm để cập nhật';
            u.style.display = 'block';
            u.onclick = function () { u.style.display = 'none'; mount(t); };
          }
        }
      }).catch(function (e) {
        if (!old) setup('Không tải được giao diện: ' + e.message);
      });
    });
  }

  window.VOCAB_CHECK_UPDATE = function () {
    return fetchUi().then(function (t) {
      if ('caches' in window) {
        caches.open(UI_CACHE).then(function (c) {
          c.put(UI_KEY, new Response(t, { headers: { 'Content-Type': 'text/html' } }));
        });
      }
      mount(t);
      return { ok: true, version: extractVer_(t) };
    });
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    var b = $('inst');
    if (b) {
      b.style.display = 'block';
      b.onclick = function () {
        b.style.display = 'none';
        if (deferredPrompt) deferredPrompt.prompt();
      };
    }
  });

  start();
})();
