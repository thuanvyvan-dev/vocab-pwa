// Public PWA Shell for VOCAB-MINER (keeps /exec URL strictly in localStorage, never in public repo).
(function () {
  var LS = 'VOCAB_PWA_CFG';
  function execOf_(v) {
    var m = String(v || '').match(/macros\/s\/([\w-]{20,})/);
    return m ? 'https://script.google.com/macros/s/' + m[1] + '/exec' : '';
  }

  var cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (_) { cfg = {}; }

  var h = location.hash.replace(/^#/, '');
  if (h) {
    h.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i < 0) return;
      var k = kv.slice(0, i);
      var v = kv.slice(i + 1);
      for (var n = 0; n < 3 && /%[0-9a-f]{2}/i.test(v); n++) {
        try { v = decodeURIComponent(v); } catch (_) { break; }
      }
      if (k === 'u') {
        var ex = execOf_(v);
        if (ex) cfg.exec = ex;
      }
    });
    try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch (_) {}
    history.replaceState(null, '', location.pathname + location.search);
  }

  var $ = function (id) { return document.getElementById(id); };
  var UI_CACHE = 'vocab-ui-v1';
  var UI_KEY = location.pathname.replace(/[^/]*$/, '') + '__ui_vocab';

  function rpc(fn, args) {
    if (!cfg.exec) return Promise.reject(new Error('Chưa kết nối Sheet.'));
    return fetch(cfg.exec, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ type: 'rpc', fn: fn, args: args || [] })
    })
      .then(function (r) { return r.text(); })
      .then(function (t) {
        var j;
        try { j = JSON.parse(t); } catch (_) { throw new Error('Máy chủ trả lỗi: ' + String(t).slice(0, 120)); }
        if (!j.ok) throw new Error(j.e || 'Lỗi máy chủ');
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
    $('sUrl').value = cfg.exec || '';
    $('sGo').onclick = function () {
      var u = execOf_($('sUrl').value);
      if (!u) { $('sMsg').textContent = 'Dán link Web App (.../exec) vào ô trên'; return; }
      cfg.exec = u;
      $('sMsg').textContent = '⏳ Đang kết nối…';
      rpc('apiPing', []).then(function () {
        try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch (_) {}
        s.style.display = 'none';
        start();
      }, function (e) {
        $('sMsg').textContent = '❌ ' + e.message;
      });
    };
  }

  var SHIM = '(function(){var R=parent.VOCAB_RPC;function mk(s,f,u){return new Proxy({},{get:function(_,p){' +
    'if(p==="withSuccessHandler")return function(x){return mk(x,f,u)};if(p==="withFailureHandler")return function(x){return mk(s,x,u)};' +
    'if(p==="withUserObject")return function(x){return mk(s,f,x)};return function(){var a=[].slice.call(arguments);' +
    'R(p,a).then(function(r){if(s)s(r,u)},function(e){if(f)f(e,u);else console.error(e)})}}})}' +
    'window.google={script:{run:new Proxy({},{get:function(_,p){return mk()[p]}})}};})();';

  function syncFrameViewport_() {
    var f = $('app');
    if (!f || !window.visualViewport) return;
    f.style.height = Math.round(window.visualViewport.height) + 'px';
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncFrameViewport_);
    window.visualViewport.addEventListener('scroll', syncFrameViewport_);
  }

  function mount(html) {
    var pre = '<script>window.VOCAB_PWA=' + JSON.stringify({ exec: cfg.exec }) + ';' + SHIM + '<\/script>';
    var i = html.search(/<head[^>]*>/i);
    html = i >= 0 ? html.replace(/<head[^>]*>/i, function (m) { return m + pre; }) : pre + html;
    var f = $('app');
    if (!f) {
      f = document.createElement('iframe');
      f.id = 'app';
      f.setAttribute('allow', 'microphone; autoplay; clipboard-write; clipboard-read');
      document.body.appendChild(f);
    }
    f.srcdoc = html;
    syncFrameViewport_();
    $('boot').style.display = 'none';
  }

  function extractVer_(html) {
    var m = String(html || '').match(/<meta\s+name=["']vocab-ver["']\s+content=["']([^"']+)["']/i);
    return m ? m[1] : '';
  }

  // UI is served statically next to this shell (vocab/ui.html, published from apps-script/Index.html):
  // faster than Apps Script and deployable without clasp. Data still goes through the /exec RPC.
  // Falls back to /exec?p=ui if the static copy is missing.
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
    return getText_('ui.html?_t=' + Date.now()).catch(function () {
      return getText_(cfg.exec + '?p=ui&_t=' + Date.now());
    });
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

  if (!cfg.exec && location.hostname !== '127.0.0.1') setup();
  else start();
})();
