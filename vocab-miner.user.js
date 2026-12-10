// ==UserScript==
// @name         VOCAB-MINER (Auto Trung / Pháp)
// @namespace    https://github.com/thuanvyvan-dev/vocab-miner
// @version      2.4.3
// @description  Tự động gom từ vựng tiếng Trung, Pháp, Anh, Nhật, Tây Ban Nha & Hàn khi lướt web, gửi về PC Worker (127.0.0.1:17890). Phím tắt Alt+S hoặc bôi đen đoạn văn.
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @updateURL    https://thuanvyvan-dev.github.io/vocab-pwa/vocab-miner.user.js
// @downloadURL  https://thuanvyvan-dev.github.io/vocab-pwa/vocab-miner.user.js
// @connect      127.0.0.1
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
  const SCRIPT_VER = '2.4.3';
  if (window.top !== window.self) return;

  const ENDPOINT = 'http://127.0.0.1:17890/ingest';
  const HEALTH_ENDPOINT = 'http://127.0.0.1:17890/health';
  const LESSON_ENDPOINT = 'http://127.0.0.1:17890/ingest-lesson';
  const DRILLS_ENDPOINT = 'http://127.0.0.1:17890/ingest-drills';
  const IMPORT_URL = 'http://127.0.0.1:17890/import';
  const BLOCKED_HOSTS = [
    'localhost', '127.0.0.1', 'accounts.google.com', 'mail.google.com',
    'docs.google.com', 'drive.google.com', 'script.google.com', 'github.com',
    'thuanvyvan-dev.github.io', 'facebook.com', 'messenger.com', 'youtube.com',
    'chatgpt.com', 'claude.ai', 'gemini.google.com'
  ];

  // <sensitive-guard>
  // Copy of worker/privacy.js — tests/farm-quality.test.js fails if the two drift apart.
  // Bank / wallet / mail / chat / login / government pages are never auto-sent (their text would go to the AI).
  const SENSITIVE_HOST_LABELS = [
    'vietcombank', 'vcbdigibank', 'techcombank', 'mbbank', 'bidv', 'agribank', 'vietinbank', 'tpb', 'tpbank', 'acb',
    'sacombank', 'vpbank', 'hdbank', 'shb', 'ocb', 'msb', 'seabank', 'vib', 'eximbank', 'lpbank',
    'namabank', 'scb', 'abbank', 'pvcombank', 'kienlongbank', 'bacabank', 'ncb', 'vietbank', 'timo', 'bank',
    'banking', 'ebank', 'ibanking', 'momo', 'zalopay', 'vnpay', 'shopeepay', 'payoo', 'onepay', 'napas',
    'paypal', 'stripe', 'wise', 'revolut', 'pay', 'wallet', 'mail', 'outlook', 'proton', 'protonmail',
    'chat', 'zalo', 'messenger', 'whatsapp', 'telegram', 'discord', 'slack', 'teams', 'accounts', 'account',
    'login', 'auth', 'sso', 'signin', 'gov', 'dichvucong', 'bhxh', 'baohiemxahoi', 'thuedientu', 'vneid',
    'binance', 'okx', 'bybit', 'coinbase', 'kraken', 'metamask', '1password', 'bitwarden', 'lastpass', 'dashlane'
  ];
  const SENSITIVE_PATH_RE = /\/(login|log-in|signin|sign-in|signup|sign-up|register|auth|oauth|sso|checkout|payment|billing|wallet|password|account|my-account)(\/|$|[?#.])/i;
  function isSensitivePage(hostname, pathname, hasPassword) {
    if (hasPassword) return true;
    if (String(hostname || '').toLowerCase().split(/[.-]/).some(l => SENSITIVE_HOST_LABELS.includes(l))) return true;
    return SENSITIVE_PATH_RE.test(String(pathname || ''));
  }
  // </sensitive-guard>
  function hasPasswordField() {
    const inputs = document.querySelectorAll('input[type="password"], input[autocomplete="current-password"], input[autocomplete="one-time-code"], input[autocomplete^="cc-"]');
    for (let i = 0; i < inputs.length; i++) {
      const el = inputs[i];
      if (el.offsetParent !== null) return true;
      const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (r && r.width > 0 && r.height > 0) return true;
    }
    return false;
  }

  const host = location.hostname.toLowerCase();
  const isNotebookLm = host === 'notebooklm.google.com' || host.endsWith('.notebooklm.google.com');
  const isHanzii = host === 'hanzii.net' || host.endsWith('.hanzii.net');
  const isBlocked = BLOCKED_HOSTS.some(h => host === h || host.endsWith('.' + h));

  let sentAuto = false;
  let scrolled = false;
  let badge = null;
  let badgeMainEl = null;
  let badgeStatEl = null;
  let statsPanel = null;
  let activeLang = 'unknown';
  let manualLangOverride = '';
  let lastHealth = null;
  let autoTimer = null;

  // <lang-detect>
  const ES_UNIQUE_RE = /[ñ¿¡áíóúÑÁÍÓÚ]/g;
  const FR_UNIQUE_RE = /[àâäèêëîïôöùûçœæÀÂÄÈÊËÎÏÔÖÙÛÇŒÆ]/g;
  const ES_COMMON_RE = /\b(el|los|las|unos|unas|del|por|para|pero|como|más|muy|está|están|estoy|somos|tiene|tienen|hacer|este|esta|estos|estas|eso|esto|también|porque|cuando|donde|sobre|todos|todas|nosotros|ellos|ellas|qué|cómo|dónde|quién|puede|pueden|quiero|mucho|mucha|muchos|algo|nada|siempre|nunca|ahora|aquí|así|todo|hay|sin|hacia|desde|creo|tiempo|mundo|mejor|bueno|aunque|mientras|entonces|después|antes)\b/gi;
  const FR_COMMON_RE = /\b(le|les|des|du|une|est|sont|dans|pour|avec|sur|pas|qui|ce|cette|ces|mais|nous|vous|ils|elles|être|avoir|je|tu|il|elle|aux|très|tout|tous|aussi|comme|même|chez|vers|dont|fait|faire|peut|veux|suis|sommes|êtes|était|jamais|rien|toujours|beaucoup|pourquoi|quand|où)\b/gi;
  const EN_COMMON_RE = /\b(the|and|for|that|with|this|from|have|has|had|is|are|was|were|been|will|would|could|should|not|but|they|their|them|you|your|about|which|when|where|what|there|here|into|over|just|also|more|some|than|then|only|very|really|because|through|while|though|people|think|know|make|take|going|something|everything|nothing|every|other|after|before|being|still|never|always|actually|pretty|right|it|we|he|she|of|to|by|at|or|if)\b/gi;

  function detectPageLang(text) {
    const s = String(text || '');
    const koCount = (s.match(/[\uac00-\ud7af]/g) || []).length;
    const kanaCount = (s.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
    const zhCount = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    const latinCount = (s.match(/[a-zA-Z\u00c0-\u024f\u1e00-\u1eff]/g) || []).length;
    const latinEff = latinCount / 2.5;

    let cjkLang = '';
    let cjkWeight = 0;
    if (koCount >= 15 && koCount >= (kanaCount + zhCount)) {
      cjkLang = 'ko';
      cjkWeight = koCount;
    } else if (kanaCount >= 10 && kanaCount / Math.max(1, kanaCount + zhCount) >= 0.08) {
      cjkLang = 'ja';
      cjkWeight = kanaCount + zhCount;
    } else if (zhCount >= 25) {
      cjkLang = 'zh';
      cjkWeight = zhCount;
    }

    let latinLang = '';
    const viUnique = (s.match(/[ăđơưảãạằẳẵắặầẩẫấậẻẽẹềểễếệỉĩịỏõọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/gi) || []).length;
    if (viUnique >= 8) {
      latinLang = 'vi';
    } else {
      const esUnique = (s.match(ES_UNIQUE_RE) || []).length;
      const frUnique = (s.match(FR_UNIQUE_RE) || []).length;
      const esWords = (s.match(ES_COMMON_RE) || []).length;
      const frWords = (s.match(FR_COMMON_RE) || []).length;
      const enWords = (s.match(EN_COMMON_RE) || []).length;
      const esScore = esUnique * 3 + esWords * 2;
      const frScore = frUnique * 3 + frWords * 2;
      const enScore = enWords * 2;
      if (esScore >= 10 && (esUnique >= 2 || esWords >= 5) && esScore >= frScore && esScore >= enScore) latinLang = 'es';
      else if (frScore >= 10 && (frUnique >= 2 || frWords >= 5) && frScore > esScore && frScore >= enScore) latinLang = 'fr';
      else if (enWords >= 8 && enScore > frScore && enScore > esScore) latinLang = 'en';
    }

    if (cjkLang && latinLang) return cjkWeight >= latinEff ? cjkLang : latinLang;
    if (cjkLang) return cjkLang;
    if (latinLang) return latinLang;
    return 'unknown';
  }

  function detectSelectionLang(text) {
    const s = String(text || '');
    if (/[\uac00-\ud7af]/.test(s)) return 'ko';
    const kanaCount = (s.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
    const hanCount = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    if (kanaCount > 0 && (hanCount === 0 || kanaCount / (kanaCount + hanCount) >= 0.15)) return 'ja';
    if (hanCount > 0) return 'zh';
    const viUnique = (s.match(/[ăđơưảãạằẳẵắặầẩẫấậẻẽẹềểễếệỉĩịỏõọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/gi) || []).length;
    if (viUnique >= 2) return 'vi';
    const esUnique = (s.match(ES_UNIQUE_RE) || []).length;
    const frUnique = (s.match(FR_UNIQUE_RE) || []).length;
    const esWords = (s.match(ES_COMMON_RE) || []).length;
    const frWords = (s.match(FR_COMMON_RE) || []).length;
    const esScore = esUnique * 3 + esWords * 2;
    const frScore = frUnique * 3 + frWords * 2;
    if (esUnique >= 1 || (esWords >= 2 && esScore >= frScore)) return 'es';
    if (frUnique >= 1 || (frWords >= 2 && frScore > esScore)) return 'fr';
    if (/[a-zA-Z]{2,}/.test(s)) return 'en';
    return 'unknown';
  }
  const LANG_TAG_SUPPORTED = {
    fr: 'fr', zh: 'zh', cn: 'zh', tw: 'zh', hk: 'zh', 'zh-cn': 'zh', 'zh-tw': 'zh', 'zh-hans': 'zh', 'zh-hant': 'zh',
    en: 'en', ja: 'ja', jp: 'ja', es: 'es', ko: 'ko', kr: 'ko', vi: 'vi', vn: 'vi'
  };
  const LANG_TAG_UNSUPPORTED = new Set(['de', 'pt', 'pt-br', 'ms', 'my', 'id', 'th', 'tl', 'fil', 'ru', 'it', 'nl', 'pl', 'tr', 'ar', 'hi']);
  const PATH_LANG_RE = /^(fr|en|ja|jp|ko|kr|es|zh|cn|tw|hk|vi|vn|de|pt|ms|id|th|fil|tl|ru|it|nl|pl|tr|ar|hi|(?:zh|en|fr|es|pt)-(?:cn|tw|hk|hans|hant|us|gb|fr|es|br))$/i;

  function parseLangTag(tag) {
    const raw = String(tag || '').trim().toLowerCase().replace(/_/g, '-');
    if (!raw) return '';
    if (LANG_TAG_SUPPORTED[raw]) return LANG_TAG_SUPPORTED[raw];
    if (LANG_TAG_UNSUPPORTED.has(raw)) return 'unsupported';
    const base = raw.split('-')[0];
    if (LANG_TAG_SUPPORTED[base]) return LANG_TAG_SUPPORTED[base];
    if (LANG_TAG_UNSUPPORTED.has(base)) return 'unsupported';
    return '';
  }

  function parseLangFromPath(pathname) {
    const segs = String(pathname || '').split('/').filter(Boolean);
    for (let i = 0; i < segs.length; i++) {
      if (PATH_LANG_RE.test(segs[i])) {
        const mapped = parseLangTag(segs[i]);
        if (mapped) return mapped;
      }
    }
    return '';
  }

  function hasMinScript(text, lang) {
    const s = String(text || '');
    if (lang === 'ko') return (s.match(/[\uac00-\ud7af]/g) || []).length >= 4;
    if (lang === 'ja') return (s.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length >= 4;
    if (lang === 'zh') return (s.match(/[\u4e00-\u9fff]/g) || []).length >= 6;
    return (s.match(/[a-zA-Z\u00c0-\u024f\u1e00-\u1eff]/g) || []).length >= 20;
  }

  function resolvePageLang(text, docLang, pathname) {
    const urlLang = parseLangFromPath(pathname);
    const htmlLang = parseLangTag(docLang);
    const textLang = detectPageLang(text);
    if (urlLang === 'unsupported') return 'unknown';
    if (urlLang && hasMinScript(text, urlLang)) return urlLang;
    if (htmlLang === 'unsupported' && ['en', 'fr', 'es'].includes(textLang)) return 'unknown';
    if (htmlLang && htmlLang !== 'unsupported') {
      const latinGroup = ['fr', 'en', 'es', 'vi'];
      if (textLang === 'unknown' || (latinGroup.includes(htmlLang) && latinGroup.includes(textLang) && hasMinScript(text, htmlLang))) {
        return htmlLang;
      }
    }
    return textLang;
  }
  // </lang-detect>

  function extractCleanDomText() {
    const clone = document.body ? document.body.cloneNode(true) : null;
    if (!clone) return '';
    clone.querySelectorAll('script,style,noscript,nav,header,footer,aside,iframe,svg,button,input,textarea,select,.nav,.menu,.sidebar,.footer,.header,.ads,.comment,.comments,[hidden],[aria-hidden="true"],[style*="display:none"],[style*="display: none"]').forEach(el => el.remove());

    const blocks = [];
    const candidates = clone.querySelectorAll('article, main, p, h1, h2, h3, li, blockquote, div');
    if (candidates.length) {
      candidates.forEach(el => {
        if (el.tagName === 'DIV' && el.querySelector('p, article')) return;
        const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        if (t.length >= 12) blocks.push(t);
      });
    }
    const text = blocks.length ? blocks.join('\n') : (clone.innerText || clone.textContent || '');
    return text.slice(0, 12000);
  }

  function escHtml(s) {
    return String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function fetchHealth(cb) {
    GM_xmlhttpRequest({
      method: 'GET',
      url: HEALTH_ENDPOINT,
      onload: function (res) {
        try {
          const j = JSON.parse(res.responseText || '{}');
          if (j && j.ok) {
            lastHealth = j;
            if (typeof cb === 'function') cb(j);
            if (statsPanel && statsPanel.style.display !== 'none') renderStatsPanel();
          }
        } catch (_) {}
      }
    });
  }

  function badgeTotalLabel(h) {
    if (!h || !h.daily) return '';
    const tot = Number(h.daily.totalAdded) || 0;
    const auto = Number(h.daily.autoCards) || 0;
    const cap = Number(h.daily.maxAutoCardsPerDay) || 20;
    return tot > auto ? ('+' + tot) : (auto + '/' + cap);
  }

  function renderStatsPanel() {
    if (!statsPanel) return;
    const h = lastHealth;
    const d = (h && h.daily) || {};
    const byLang = (d.byLang && typeof d.byLang === 'object') ? d.byLang : {};
    const langLabels = { fr: 'FR', zh: '中', en: 'EN', ja: 'JA', es: 'ES', ko: 'KO' };
    const chips = Object.keys(langLabels)
      .filter(k => (Number(byLang[k]) || 0) > 0)
      .map(k => '<span style="background:#1c1c24;border:1px solid #3f3f46;border-radius:8px;padding:3px 7px;font-size:11px;font-weight:800;color:#fde68a;">' + langLabels[k] + ': ' + byLang[k] + '</span>')
      .join(' ');
    const recent = Array.isArray(d.recent) ? d.recent.slice(0, 5) : [];
    const recentHtml = recent.length
      ? recent.map((r, idx) => {
          const n = (Number(r.added) || 0) + (Number(r.staged) || 0);
          const ws = Array.isArray(r.words) && r.words.length ? (' — ' + escHtml(r.words.slice(0, 4).join(', '))) : '';
          const cardsHtml = Array.isArray(r.cards) && r.cards.length
            ? r.cards.map(c =>
                '<div style="margin-top:4px;padding:4px 6px;background:#1b1b22;border-radius:6px;">' +
                  '<div><b style="color:#fbbf24;">' + escHtml(c.word) + '</b>' + (c.meaning_vi ? ' <span style="color:#86efac;">— ' + escHtml(c.meaning_vi) + '</span>' : '') + '</div>' +
                  (c.sentence ? '<div style="font-size:10.5px;color:#a1a1aa;margin-top:2px;line-height:1.35;white-space:normal;">' + escHtml(c.sentence) + '</div>' : '') +
                '</div>'
              ).join('')
            : '';
          return '<details' + (idx === 0 ? ' open' : '') + ' style="font-size:11px;color:#d4d4d8;padding:4px 0;border-top:1px solid #27272f;">' +
            '<summary style="cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
              '<b style="color:#86efac;">[' + escHtml(String(r.lang || '').toUpperCase()) + ']</b> +' + n + ws +
            '</summary>' +
            cardsHtml +
          '</details>';
        }).join('')
      : '<div style="font-size:11px;color:#71717a;">Chưa có thẻ mới hôm nay.</div>';

    const curMode = manualLangOverride || 'auto';
    const langBtns = [{ k: 'auto', lbl: 'Tự động' }, { k: 'fr', lbl: 'FR' }, { k: 'zh', lbl: '中' }, { k: 'en', lbl: 'EN' }, { k: 'ja', lbl: 'JA' }, { k: 'es', lbl: 'ES' }, { k: 'ko', lbl: 'KO' }]
      .map(it => '<button data-vml="' + it.k + '" style="border:1px solid ' + (curMode === it.k ? '#f59e0b' : '#3f3f46') + ';background:' + (curMode === it.k ? '#f59e0b' : '#18181b') + ';color:' + (curMode === it.k ? '#09090b' : '#e4e4e7') + ';border-radius:8px;padding:3px 7px;font:800 11px sans-serif;cursor:pointer;">' + it.lbl + '</button>')
      .join('');

    const qCount = (Number(h && h.queueLength) || 0) + (h && h.processing ? 1 : 0);
    statsPanel.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
        '<b style="font-size:12.5px;color:#fafafa;">📊 Đã farm hôm nay · v' + SCRIPT_VER + '</b>' +
        '<span style="display:flex;gap:4px;">' +
          '<button id="vmStatRef" title="Làm mới" style="border:1px solid #3f3f46;background:#18181b;color:#e4e4e7;border-radius:7px;padding:2px 7px;font:700 11px sans-serif;cursor:pointer;">↻</button>' +
          '<button id="vmStatCls" title="Đóng" style="border:1px solid #3f3f46;background:#18181b;color:#e4e4e7;border-radius:7px;padding:2px 7px;font:700 11px sans-serif;cursor:pointer;">✕</button>' +
        '</span>' +
      '</div>' +
      '<div style="font-size:11.5px;color:#a1a1aa;margin-bottom:8px;">' +
        (h ? ('Tổng mới: <b style="color:#86efac;">' + (Number(d.totalAdded) || 0) + ' thẻ</b> · Tự động: ' + (Number(d.autoCards) || 0) + '/' + (Number(d.maxAutoCardsPerDay) || 20) + ' · AI: ' + (Number(d.aiCalls) || 0) + '/' + (Number(d.maxAiCallsPerDay) || 12) + (qCount ? ' · ⏳ ' + qCount : '')) : '⏳ Đang tải số liệu Worker...') +
      '</div>' +
      '<div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:9px;">' + (chips || '<span style="font-size:11px;color:#71717a;">Chưa có thẻ mới theo ngôn ngữ</span>') + '</div>' +
      '<div style="font-size:11px;color:#a1a1aa;margin-bottom:4px;">Ngôn ngữ trang này (đang chọn: <b style="color:#fbbf24;">' + escHtml((activeLang || 'unknown').toUpperCase()) + '</b>):</div>' +
      '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;">' + langBtns + '</div>' +
      '<button id="vmFarmNow" style="width:100%;background:#f59e0b;color:#09090b;border:0;border-radius:9px;padding:7px;font:800 12px sans-serif;cursor:pointer;margin-bottom:8px;">⚡ Farm trang này ngay</button>' +
      '<div style="font-size:11px;color:#a1a1aa;margin-bottom:3px;">Gần nhất:</div>' +
      recentHtml;

    const bRef = statsPanel.querySelector('#vmStatRef');
    if (bRef) bRef.onclick = () => fetchHealth();
    const bCls = statsPanel.querySelector('#vmStatCls');
    if (bCls) bCls.onclick = () => { statsPanel.style.display = 'none'; };
    const bFarm = statsPanel.querySelector('#vmFarmNow');
    if (bFarm) bFarm.onclick = () => {
      const text = extractCleanDomText();
      sendText(text, true, manualLangOverride || (activeLang !== 'unknown' ? activeLang : 'auto'));
    };
    statsPanel.querySelectorAll('[data-vml]').forEach(btn => {
      btn.onclick = () => {
        const v = btn.getAttribute('data-vml');
        manualLangOverride = v === 'auto' ? '' : v;
        activeLang = manualLangOverride || resolvePageLang(extractCleanDomText(), document.documentElement.lang, location.pathname);
        if (activeLang !== 'unknown') {
          const sum = badgeTotalLabel(lastHealth);
          showBadge('⚡ ' + activeLang.toUpperCase() + (sum ? ' · ' + sum : ''), '#f59e0b');
        }
        renderStatsPanel();
      };
    });
  }

  function toggleStatsPanel() {
    if (!statsPanel) {
      statsPanel = document.createElement('div');
      statsPanel.style.cssText = 'position:fixed;right:14px;bottom:52px;z-index:2147483647;width:300px;max-width:calc(100vw - 28px);max-height:72vh;overflow-y:auto;background:#141418;color:#fafafa;border:1px solid #27272f;border-radius:14px;padding:12px;font-family:system-ui,-apple-system,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.6);display:none;';
      if (document.body) document.body.appendChild(statsPanel);
    } else if (!statsPanel.isConnected && document.body) {
      document.body.appendChild(statsPanel);
    }
    const show = statsPanel.style.display === 'none';
    statsPanel.style.display = show ? 'block' : 'none';
    if (show) {
      renderStatsPanel();
      fetchHealth();
    }
  }

  function showBadge(msg, color) {
    if (!badge) {
      badge = document.createElement('div');
      badge.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647;background:#18181b;color:#fafafa;border:1px solid #3f3f46;border-radius:999px;font:700 12px/1.2 sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.45);display:inline-flex;align-items:center;overflow:hidden;opacity:.92;transition:opacity .2s;';
      badgeMainEl = document.createElement('span');
      badgeMainEl.style.cssText = 'padding:7px 8px 7px 12px;cursor:pointer;';
      badgeMainEl.title = 'Bấm để farm trang này ngay (Alt+S)';
      badgeMainEl.onclick = () => sendText(extractCleanDomText(), true, manualLangOverride || (activeLang !== 'unknown' ? activeLang : undefined));
      badgeStatEl = document.createElement('span');
      badgeStatEl.textContent = '📊';
      badgeStatEl.title = 'Xem số thẻ đã farm hôm nay & chọn ngôn ngữ';
      badgeStatEl.style.cssText = 'padding:7px 10px 7px 7px;border-left:1px solid #3f3f46;cursor:pointer;background:rgba(255,255,255,.04);';
      badgeStatEl.onclick = (e) => { e.stopPropagation(); toggleStatsPanel(); };
      badge.appendChild(badgeMainEl);
      badge.appendChild(badgeStatEl);
      if (document.body) document.body.appendChild(badge);
    } else if (!badge.isConnected && document.body) {
      document.body.appendChild(badge);
    }
    badgeMainEl.textContent = msg;
    badge.style.borderColor = color || '#f59e0b';
    badge.style.opacity = '1';
    clearTimeout(showBadge._t);
    showBadge._t = setTimeout(() => { if (badge) badge.style.opacity = '0.62'; }, 3500);
  }

  // Selection language detection is in <lang-detect> above.

  function sendText(text, force, forcedLang) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const lang = forcedLang || manualLangOverride || resolvePageLang(clean, document.documentElement.lang, location.pathname);
    if (!force && lang === 'unknown') return;
    const prevProcessedAt = (lastHealth && lastHealth.stats && lastHealth.stats.lastProcessedAt) || '';

    showBadge(force ? '⚡ Đang farm (' + (lang === 'unknown' ? 'AUTO' : lang.toUpperCase()) + ')...' : '⏳ Đang gom (' + lang.toUpperCase() + ')...', '#f59e0b');
    GM_xmlhttpRequest({
      method: 'POST',
      url: ENDPOINT,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({
        url: location.href,
        title: document.title,
        lang: lang === 'unknown' ? 'auto' : lang,
        force: Boolean(force),
        text: clean
      }),
      onload: function (res) {
        try {
          const j = JSON.parse(res.responseText || '{}');
          if (j.capped) showBadge('🌙 Đủ 20 thẻ hôm nay (Alt+S thêm)', '#71717a');
          else if (j.duplicate) showBadge('✓ Đã gom (' + (lang === 'unknown' ? 'AUTO' : lang.toUpperCase()) + ')', '#71717a');
          else if (j.ok) {
            showBadge('⏳ Đang xử lý (' + (lang === 'unknown' ? 'AUTO' : lang.toUpperCase()) + ')...', '#22c55e');
            const checkDone = (delay) => setTimeout(() => {
              fetchHealth((h) => {
                const lp = h.stats && h.stats.lastPage;
                const nowAt = (h.stats && h.stats.lastProcessedAt) || '';
                if (!nowAt || nowAt === prevProcessedAt || !lp) return;
                const got = (Number(lp.added) || 0) + (Number(lp.staged) || 0);
                const tot = Number(h.daily && h.daily.totalAdded) || 0;
                const lCode = String(lp.lang || lang || '').toUpperCase();
                if (got > 0) showBadge('✅ +' + got + ' ' + lCode + ' · Hôm nay ' + tot + ' thẻ', '#22c55e');
                else showBadge('✓ ' + lCode + ' (0 từ mới) · Hôm nay ' + tot + ' thẻ', '#71717a');
              });
            }, delay);
            checkDone(4000);
            checkDone(10000);
          } else showBadge('⚠ ' + (j.error || 'Lỗi worker'), '#ef4444');
        } catch (_) {
          showBadge('🔥 Đã gửi worker', '#22c55e');
        }
      },
      onerror: function () {
        showBadge('⚠ Worker chưa bật', '#ef4444');
      }
    });
  }

  function sendLessonText(text) {
    const clean = String(text || '').trim().slice(0, 80000);
    if (!clean) return;
    showBadge('⏳ AI đang sàng lọc giáo trình...', '#f59e0b');
    GM_xmlhttpRequest({
      method: 'POST',
      url: LESSON_ENDPOINT,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({
        url: location.href,
        title: document.title,
        lang: 'fr',
        priority: true,
        text: clean
      }),
      onload: function (res) {
        try {
          const j = JSON.parse(res.responseText || '{}');
          if (j.ok) {
            showBadge('✅ +' + (j.added || 0) + ' thẻ mới (trùng ' + (j.skipped || 0) + ')', '#22c55e');
          } else {
            showBadge('⚠ ' + (j.error || 'Lỗi nạp giáo trình'), '#ef4444');
          }
        } catch (_) {
          showBadge('⚠ Lỗi phản hồi worker', '#ef4444');
        }
      },
      onerror: function () {
        showBadge('⚠ Worker chưa bật', '#ef4444');
      }
    });
  }

  function sendDrillsText(text, silent) {
    const clean = String(text || '').trim().slice(0, 80000);
    if (!clean) return;
    if (!silent) showBadge('⚡ Đang bóc thành Đề Luyện HP Bar...', '#6366f1');
    const targetLang = isHanzii ? 'zh' : 'fr';
    GM_xmlhttpRequest({
      method: 'POST',
      url: DRILLS_ENDPOINT,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({
        url: location.href,
        title: document.title,
        lang: targetLang,
        text: clean
      }),
      onload: function (res) {
        try {
          const j = JSON.parse(res.responseText || '{}');
          if (j.ok && (j.added > 0 || !silent)) {
            showBadge('✅ +' + (j.added || 0) + ' câu Drill vào Boss HP!', '#22c55e');
          } else if (!j.ok && !silent) {
            showBadge('⚠ ' + (j.error || 'Lỗi bóc đề'), '#ef4444');
          }
        } catch (_) {
          if (!silent) showBadge('⚠ Lỗi phản hồi worker', '#ef4444');
        }
      },
      onerror: function () {
        if (!silent) showBadge('⚠ Worker chưa bật', '#ef4444');
      }
    });
  }

  // Chữ của link/phần tử đang rê chuột (vd @username trên x.com, không bôi đen được)
  function hoveredText() {
    const hov = Array.from(document.querySelectorAll(':hover')).pop();
    if (!hov) return '';
    const el = hov.closest('a') || hov;
    const t = String(el.innerText || el.textContent || '').trim().replace(/^@/, '');
    return (t.length >= 2 && t.length <= 80) ? t : '';
  }
  function farmHovered(t) {
    const dLang = detectSelectionLang(t);
    sendText(t, true, dLang === 'unknown' ? 'auto' : dLang);
  }

  // Shortcut Alt+S in capture phase (prevents X.com / SPA handlers from swallowing Alt+S)
  window.addEventListener('keydown', function (e) {
    if (e.altKey && (e.key === 's' || e.key === 'S' || e.code === 'KeyS')) {
      e.preventDefault();
      e.stopPropagation();
      const sel = String(window.getSelection() || '').trim();
      if (isNotebookLm || isHanzii) {
        if (isNotebookLm) sendLessonText(sel.length >= 20 ? sel : (document.body ? document.body.innerText : ''));
        else sendDrillsText(sel.length >= 20 ? sel : (document.body ? document.body.innerText : ''), false);
      } else if (sel.length >= 2) {
        const dLang = detectSelectionLang(sel);
        sendText(sel, true, dLang === 'unknown' ? 'auto' : dLang);
      } else {
        const ht = hoveredText();
        if (ht) farmHovered(ht); else sendText(extractCleanDomText(), true);
      }
    }
  }, true);

  // Chuột phải lên link/username (không bôi đen) → hiện nút Farm ngay cạnh con trỏ
  document.addEventListener('contextmenu', function (ev) {
    if (String(window.getSelection() || '').trim().length >= 2) return;
    const a = ev.target && ev.target.closest ? ev.target.closest('a') : null;
    const t = a ? String(a.innerText || a.textContent || '').trim().replace(/^@/, '') : '';
    if (t.length < 2 || t.length > 80) return;
    if (selBtn) { selBtn.remove(); selBtn = null; }
    selBtn = document.createElement('button');
    selBtn.textContent = '⚡ Farm "' + t.slice(0, 24) + '"';
    selBtn.style.cssText = 'position:fixed;z-index:2147483647;left:' + Math.max(8, Math.min(window.innerWidth - 190, ev.clientX + 8)) + 'px;top:' + Math.max(8, ev.clientY - 44) + 'px;background:#f59e0b;color:#09090b;border:0;border-radius:999px;padding:6px 12px;font:800 12px sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.45);cursor:pointer;';
    selBtn.onmousedown = function (e2) {
      e2.preventDefault(); e2.stopPropagation();
      farmHovered(t);
      if (selBtn) { selBtn.remove(); selBtn = null; }
    };
    document.body.appendChild(selBtn);
    setTimeout(function () { if (selBtn) { selBtn.remove(); selBtn = null; } }, 6000);
  }, true);

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('⚡ Farm đoạn đang bôi đen (∞)', function () {
      const sel = String(window.getSelection() || '').trim();
      if (sel.length >= 2) {
        const dLang = detectSelectionLang(sel);
        sendText(sel, true, dLang === 'unknown' ? 'auto' : dLang);
      } else {
        sendText(extractCleanDomText(), true);
      }
    });
  }

  let selBtn = null;
  // Selection popover (capture mouseup + selectionchange for X.com links/usernames & Facebook)
  let selTimer = null;
  function showSelectionPopover() {
    const selObj = window.getSelection ? window.getSelection() : null;
    const sel = String(selObj || '').trim();
    if (selBtn) { selBtn.remove(); selBtn = null; }
    if (sel.length < 2 || sel.length > 1500 || !selObj || !selObj.rangeCount) return;
    const detected = detectSelectionLang(sel);
    if (detected === 'unknown') return;
    const rect = selObj.getRangeAt(0).getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;
    selBtn = document.createElement('button');
    selBtn.textContent = detected === 'vi' ? '⚡ Tạo thẻ Nói Trung/Pháp' : ('⚡ Farm ' + detected.toUpperCase() + ' (∞)');
    selBtn.style.cssText = 'position:fixed;z-index:2147483647;left:' + Math.max(8, Math.min(window.innerWidth - 150, rect.left)) + 'px;top:' + Math.max(8, rect.top - 38) + 'px;background:#f59e0b;color:#09090b;border:0;border-radius:999px;padding:6px 12px;font:800 12px sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.45);cursor:pointer;';
    selBtn.onmousedown = function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      sendText(sel, true, detected);
      if (selBtn) { selBtn.remove(); selBtn = null; }
    };
    document.body.appendChild(selBtn);
  }
  document.addEventListener('mouseup', function (ev) {
    if (ev && ev.button === 2) return;
    setTimeout(showSelectionPopover, 20);
  }, true);
  document.addEventListener('selectionchange', function () {
    clearTimeout(selTimer);
    selTimer = setTimeout(showSelectionPopover, 180);
  });

  if (isNotebookLm || isHanzii) {
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647;display:flex;gap:6px;align-items:center;';
    const btnMine = document.createElement('button');
    btnMine.textContent = isHanzii ? '📚 Nạp HSK (∞)' : '📚 Nạp NotebookLM (∞)';
    btnMine.title = 'Bôi đen đoạn cần nạp hoặc bấm để AI sàng lọc toàn bộ ghi chú';
    btnMine.style.cssText = 'background:#f59e0b;color:#09090b;border:0;padding:8px 14px;border-radius:999px;font:800 12px/1.2 sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.45);cursor:pointer;';
    btnMine.onclick = () => {
      const sel = String(window.getSelection() || '').trim();
      const bodyTxt = (document.querySelector('main') || document.body).innerText || '';
      sendLessonText(sel.length >= 20 ? sel : bodyTxt);
    };
    const btnDrill = document.createElement('button');
    btnDrill.textContent = '⚡ Bóc Đề Drill (∞)';
    btnDrill.title = 'Bôi đen ghi chú/bài test hoặc bấm để bóc thành Đề Luyện 4 đáp án + Thanh Máu HP';
    btnDrill.style.cssText = 'background:#6366f1;color:#fff;border:0;padding:8px 14px;border-radius:999px;font:800 12px/1.2 sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.45);cursor:pointer;';
    btnDrill.onclick = () => {
      const sel = String(window.getSelection() || '').trim();
      const bodyTxt = (document.querySelector('main') || document.body).innerText || '';
      sendDrillsText(sel.length >= 20 ? sel : bodyTxt, false);
    };
    const btnOpen = document.createElement('button');
    btnOpen.textContent = '↗';
    btnOpen.title = 'Mở trang Import nhiều bài (127.0.0.1:17890/import)';
    btnOpen.style.cssText = 'background:#18181b;color:#fafafa;border:1px solid #3f3f46;padding:8px 11px;border-radius:999px;font:800 12px/1.2 sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.45);cursor:pointer;';
    btnOpen.onclick = () => window.open(IMPORT_URL, '_blank');
    bar.appendChild(btnMine);
    bar.appendChild(btnDrill);
    bar.appendChild(btnOpen);
    document.body.appendChild(bar);

    // Zero-Click Silent Auto-Harvest for NotebookLM & Hanzii
    let lastAutoSig = '';
    setInterval(() => {
      const root = document.querySelector('main') || document.body;
      const txt = root ? (root.innerText || '').trim() : '';
      if (txt.length < 220) return;
      if (isHanzii && !/(Câu\s*\d+|★|A\s+|B\s+)/.test(txt)) return;
      const sig = location.href + '::' + txt.length + '::' + txt.slice(0, 120);
      if (sig === lastAutoSig) return;
      lastAutoSig = sig;
      sendDrillsText(txt, true);
    }, 4500);
  } else if (!isBlocked) {
    let lastUrl = location.href;
    let lastDocLang = document.documentElement.lang || '';
    let hydrateTries = 0;
    let hydrateTimer = null;
    const HYDRATE_DELAYS = [1200, 3000, 6000];

    const scheduleAuto = () => {
      clearTimeout(autoTimer);
      clearTimeout(hydrateTimer);
      if (isSensitivePage(location.hostname, location.pathname, hasPasswordField())) return;
      const text = extractCleanDomText();
      const urlLang = parseLangFromPath(location.pathname);
      const lang = manualLangOverride || resolvePageLang(text, document.documentElement.lang, location.pathname);
      const displayLang = lang !== 'unknown' ? lang : (urlLang && urlLang !== 'unsupported' ? urlLang : 'unknown');
      activeLang = displayLang;

      if (displayLang !== 'unknown') {
        const sum = badgeTotalLabel(lastHealth);
        showBadge('⚡ ' + displayLang.toUpperCase() + (sum ? ' · ' + sum : ''), '#3f3f46');
        if (!lastHealth) {
          fetchHealth((h) => {
            if (activeLang === displayLang && !sentAuto) {
              const s2 = badgeTotalLabel(h);
              if (s2) showBadge('⚡ ' + displayLang.toUpperCase() + ' · ' + s2, '#3f3f46');
            }
          });
        }
      }

      if (lang !== 'unknown' && text.length >= 60) {
        autoTimer = setTimeout(() => {
          if (sentAuto) return;
          if (isSensitivePage(location.hostname, location.pathname, hasPasswordField())) return;
          const fresh = extractCleanDomText();
          const freshLang = manualLangOverride || resolvePageLang(fresh, document.documentElement.lang, location.pathname);
          if (freshLang !== 'unknown' && fresh.length >= 60) {
            activeLang = freshLang;
            sentAuto = true;
            sendText(fresh, false, freshLang);
          }
        }, 5000);
      } else if (hydrateTries < HYDRATE_DELAYS.length) {
        const delay = HYDRATE_DELAYS[hydrateTries++];
        hydrateTimer = setTimeout(scheduleAuto, delay);
      }
    };

    window.addEventListener('scroll', () => { scrolled = true; }, { passive: true, once: true });
    scheduleAuto();

    // Adapt immediately when SPA URL or <html lang> / Google Translate changes
    if (typeof MutationObserver === 'function' && document.documentElement) {
      new MutationObserver(() => {
        const curDocLang = document.documentElement.lang || '';
        if (curDocLang !== lastDocLang) {
          lastDocLang = curDocLang;
          sentAuto = false;
          hydrateTries = 0;
          scheduleAuto();
        }
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'class'] });
    }
    setInterval(() => {
      const curDocLang = document.documentElement.lang || '';
      if (location.href !== lastUrl || curDocLang !== lastDocLang) {
        lastUrl = location.href;
        lastDocLang = curDocLang;
        sentAuto = false;
        hydrateTries = 0;
        scheduleAuto();
      } else if (activeLang !== 'unknown' && badge && !badge.isConnected && document.body) {
        document.body.appendChild(badge);
      }
    }, 1500);
  }
})();
