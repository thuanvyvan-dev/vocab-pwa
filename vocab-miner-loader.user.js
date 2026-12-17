// ==UserScript==
// @name         VOCAB-MINER (Auto Trung / Pháp)
// @namespace    https://github.com/thuanvyvan-dev/vocab-miner
// @version      2.6.0
// @description  Alaya · Alt+Shift+V xem thu hoạch, Alt+S gom từ. Tự tải công cụ từ PC Worker (127.0.0.1:17890).
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @connect      127.0.0.1
// @downloadURL  https://thuanvyvan-dev.github.io/vocab-pwa/vocab-miner-loader.user.js
// @updateURL    https://thuanvyvan-dev.github.io/vocab-pwa/vocab-miner-loader.user.js
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
  if (window.top !== window.self) return;

  const KEY = '__vocabMinerCode';
  const run = (code, src) => {
    try {
      // eslint-disable-next-line no-new-func
      new Function('GM_xmlhttpRequest', 'GM_setValue', 'GM_getValue', 'GM_registerMenuCommand', code + '\n//# sourceURL=vocab-miner.user.js')(
        GM_xmlhttpRequest, GM_setValue, GM_getValue,
        typeof GM_registerMenuCommand==='function'?GM_registerMenuCommand:undefined
      );
      GM_setValue('__vocabMinerSrc', src + ' ' + new Date().toISOString());
    } catch (e) {
      console.error('[VOCAB-MINER loader]', src, e);
    }
  };

  const cached = () => {
    const c = GM_getValue(KEY, '');
    if (c) {
      run(c, 'cache');
    } else {
      const warn = document.createElement('div');
      warn.textContent = '⚠ VOCAB Worker tắt';
      warn.title = 'PC Worker (127.0.0.1:17890) chưa chạy. Chạy install-worker.ps1 trên PC.';
      warn.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647;background:#7f1d1d;color:#fecaca;border:1px solid #ef4444;padding:6px 11px;border-radius:999px;font:700 12px sans-serif;cursor:pointer;opacity:.9;';
      warn.onclick = () => warn.remove();
      document.body.appendChild(warn);
    }
  };

  GM_xmlhttpRequest({
    method: 'GET',
    url: 'http://127.0.0.1:17890/userscript.js?t=' + Date.now(),
    timeout: 2500,
    onload: r => {
      if (r.status === 200 && r.responseText.indexOf('==UserScript==') >= 0) {
        GM_setValue(KEY, r.responseText);
        run(r.responseText, 'worker');
      } else {
        cached();
      }
    },
    onerror: cached,
    ontimeout: cached
  });
})();
