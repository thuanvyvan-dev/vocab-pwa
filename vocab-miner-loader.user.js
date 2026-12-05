// ==UserScript==
// @name         VOCAB-MINER (Auto Trung / Pháp)
// @namespace    https://github.com/thuanvyvan-dev/vocab-miner
// @version      2.0.0
// @description  Loader tự cập nhật: mỗi lần mở trang tự nạp bản mới nhất từ PC Worker (127.0.0.1:17890), cài 1 lần dùng mãi.
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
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
      new Function('GM_xmlhttpRequest', 'GM_setValue', 'GM_getValue', code + '\n//# sourceURL=vocab-miner.user.js')(
        GM_xmlhttpRequest, GM_setValue, GM_getValue
      );
      GM_setValue('__vocabMinerSrc', src + ' ' + new Date().toISOString());
    } catch (e) {
      console.error('[VOCAB-MINER loader]', src, e);
    }
  };

  const cached = () => {
    const c = GM_getValue(KEY, '');
    if (c) run(c, 'cache');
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
