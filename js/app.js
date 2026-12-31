/* 朝夕记 · 应用主逻辑
   纯原生 JavaScript：IndexedDB 本地存储、两个界面（记账 / 日记）、语音（键盘话筒）听写后解析、备份与恢复。 */
(function () {
  'use strict';

  const L = window.ZhixiLogic;
  const P = window.ZhixiParser;
  if (!L || !P) {
    document.body.innerHTML = '<div class="noscript">应用脚本加载失败，请刷新重试。</div>';
    return;
  }

  const {
    CATEGORIES, CATEGORY_LABELS, CATEGORY_KEYS, PURPOSE_MAX_LEN, DIARY_MAX_LEN, DAY_MS
  } = L;
  const escapeHtml = L.escapeHtml;

  const DB_NAME = 'zhixi-db';
  const DB_VERSION = 1;
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const SUBTITLES = {
    ledger: '把每一笔，记得明明白白',
    diary: '把每一天，轻轻收好'
  };

  /* ============================================================
   * 图标与插画（内联 SVG，离线可用）
   * ============================================================ */

  function svg(body, viewBox) {
    return '<svg viewBox="' + (viewBox || '0 0 24 24') + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  const ICONS = {
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    chevronLeft: svg('<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>'),
    chevronRight: svg('<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>'),
    close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
    trash: svg('<path d="M4.5 7h15M9.5 7V4.8h5V7M6.8 7l.8 12.2h8.8L17.2 7M10 11v4.6M14 11v4.6"/>'),
    sparkle: svg('<path d="M12 3.5c.5 4.2 2.3 6 6.5 6.5-4.2.5-6 2.3-6.5 6.5-.5-4.2-2.3-6-6.5-6.5 4.2-.5 6-2.3 6.5-6.5Z"/><path d="M18.5 15.5c.2 1.6.9 2.3 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5Z"/>'),
    mic: svg('<rect x="9" y="3.2" width="6" height="10.8" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.6M8.5 20.6h7"/>'),
    check: svg('<path d="m5 12.5 4.2 4.2L19 7"/>'),
    checkCircle: svg('<circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.2 2.5 2.5 4.9-5.2"/>'),
    info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.2"/>'),
    alertTriangle: svg('<path d="M12 4.2 3.4 19h17.2L12 4.2Z"/><path d="M12 9.5v4.3M12 16.6v.2"/>'),
    image: svg('<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m4.8 17.2 4.4-4.2 3.2 3 2.2-2 4.6 4"/>'),
    rotateCcw: svg('<path d="M4.5 9.5A8 8 0 1 1 4 14"/><path d="M4.5 4.5v5h5"/>'),
    calendar: svg('<rect x="3.8" y="5.2" width="16.4" height="15" rx="3"/><path d="M3.8 9.8h16.4M8 3.2v4M16 3.2v4"/>'),
    pen: svg('<path d="M4 20l1-4.5L16.2 4.3a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19 4 20Z"/><path d="m14.6 5.9 3.5 3.5"/>'),
    shield: svg('<path d="M12 3.5 5.5 6v5.2c0 4.1 2.7 7.4 6.5 9.3 3.8-1.9 6.5-5.2 6.5-9.3V6L12 3.5Z"/><path d="m9 12.2 2.1 2.1 3.9-4.2"/>'),
    shieldAlert: svg('<path d="M12 3.5 5.5 6v5.2c0 4.1 2.7 7.4 6.5 9.3 3.8-1.9 6.5-5.2 6.5-9.3V6L12 3.5Z"/><path d="M12 8.2v4.2M12 15.3v.2"/>'),
    export: svg('<path d="M12 15.5V4.5M8 8.3l4-4 4 4"/><path d="M5 13.5v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>'),
    import: svg('<path d="M12 4.5v11M8 11.5l4 4 4-4"/><path d="M5 13.5v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>'),
    lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7"/><path d="M12 14.5v2"/>')
  };

  const CATEGORY_ICONS = {
    food: svg('<path d="M4 11.5h16a8 8 0 0 1-16 0Z"/><path d="M3 20h18"/><path d="M9 8c0-1.4.9-1.4.9-2.8M14 8c0-1.4.9-1.4.9-2.8"/>'),
    transport: svg('<rect x="5" y="3.5" width="14" height="15" rx="3"/><path d="M5 11h14"/><path d="M8 18.5v2M16 18.5v2"/><circle cx="8.5" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="15.5" cy="14.5" r=".9" fill="currentColor" stroke="none"/>'),
    shopping: svg('<path d="M5.8 8.2h12.4l1 11.3H4.8l1-11.3Z"/><path d="M9 8.2V6.5a3 3 0 0 1 6 0v1.7"/>'),
    study: svg('<path d="M12 6.8C10.2 5.3 7.7 4.8 4.5 5.2v13c3.2-.4 5.7.1 7.5 1.6 1.8-1.5 4.3-2 7.5-1.6v-13c-3.2-.4-5.7.1-7.5 1.6Z"/><path d="M12 6.8v13"/>'),
    entertainment: svg('<path d="M4 8.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.8a1.9 1.9 0 0 0 0 3.4v1.8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.8a1.9 1.9 0 0 0 0-3.4V8.5Z"/><path d="M14.5 6.8v2M14.5 11v2M14.5 15.2v2"/>'),
    other: svg('<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="8.8" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="15.2" cy="12" r="1" fill="currentColor" stroke="none"/>')
  };

  const ILLOS = {
    emptyLedger: svg(
      '<rect x="14" y="7" width="28" height="40" rx="6"/>' +
      '<path d="M21 17h14M21 24h14M21 31h8"/>' +
      '<circle cx="36" cy="38" r="7" fill="var(--surface)"/>' +
      '<path d="M33.2 35.5 36 38.9l2.8-3.4M36 38.9v4M33.8 39.6h4.4M33.8 41.7h4.4"/>',
      '0 0 56 56'
    ),
    emptyDiary: svg(
      '<path d="M28 15c-4.2-3.2-9.5-4-15.5-3v29c6-1 11.3-.2 15.5 3 4.2-3.2 9.5-4 15.5-3V12c-6-1-11.3-.2-15.5 3Z"/>' +
      '<path d="M28 15v29"/>' +
      '<path d="M19.5 21.2c2.1.1 3.8.6 5 1.4M19.5 28c2.1.1 3.8.6 5 1.4M33 21.5c3.9-.5 7-.2 9.6.6M33 28c3.9-.5 7-.2 9.6.6"/>',
      '0 0 56 56'
    )
  };

  /* ============================================================
   * 状态与 DOM 引用
   * ============================================================ */

  const state = {
    ready: false,
    tab: 'ledger',
    ledgerMode: 'day',
    ledgerDate: L.todayStr(),
    diaryDate: L.todayStr(),
    today: L.todayStr(),
    expenses: [],
    diaries: [],
    meta: { firstUseAt: null, lastBackupAt: null }
  };

  const els = {};
  let db = null;
  let activeSheet = null;
  let sheetDraft = null;
  let dialogState = null;
  let lockCount = 0;
  let toastTimer = null;
  let exporting = false;
  let lastFocusedBeforeSheet = null;

  function cacheEls() {
    els.pageTitle = document.getElementById('pageTitle');
    els.pageSubtitle = document.getElementById('pageSubtitle');
    els.backupBtn = document.getElementById('backupBtn');
    els.backupDot = document.getElementById('backupDot');
    els.backupBanner = document.getElementById('backupBanner');
    els.ledgerView = document.getElementById('ledgerView');
    els.diaryView = document.getElementById('diaryView');
    els.ledgerContent = document.getElementById('ledgerContent');
    els.diaryContent = document.getElementById('diaryContent');
    els.tabLedger = document.getElementById('tabLedger');
    els.tabDiary = document.getElementById('tabDiary');
    els.segBtns = Array.from(document.querySelectorAll('.seg-btn'));
    els.importFile = document.getElementById('importFile');
    els.toast = document.getElementById('toast');
    els.sheetRoot = document.getElementById('sheetRoot');
    els.dialogRoot = document.getElementById('dialogRoot');
  }

  /* ============================================================
   * IndexedDB 封装
   * ============================================================ */

  function openDB() {
    return new Promise(function (resolve, reject) {
      let req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        reject(err);
        return;
      }
      req.onupgradeneeded = function () {
        const d = req.result;
        if (!d.objectStoreNames.contains('expenses')) {
          const s = d.createObjectStore('expenses', { keyPath: 'id' });
          s.createIndex('date', 'date', { unique: false });
          s.createIndex('createdAt', 'createdAt', { unique: false });
        }
        if (!d.objectStoreNames.contains('diaries')) {
          const s = d.createObjectStore('diaries', { keyPath: 'id' });
          s.createIndex('date', 'date', { unique: false });
          s.createIndex('createdAt', 'createdAt', { unique: false });
        }
        if (!d.objectStoreNames.contains('meta')) {
          d.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onsuccess = function () {
        db = req.result;
        db.onversionchange = function () {
          try { db.close(); } catch (e) { /* ignore */ }
        };
        resolve(db);
      };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
      req.onblocked = function () { reject(new Error('IndexedDB blocked')); };
    });
  }

  function idbGetAll(store) {
    return new Promise(function (resolve, reject) {
      let req;
      try { req = db.transaction(store, 'readonly').objectStore(store).getAll(); }
      catch (err) { reject(err); return; }
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function idbPut(store, record) {
    return new Promise(function (resolve, reject) {
      let tx;
      try {
        tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(record);
      } catch (err) { reject(err); return; }
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('写入失败')); };
      tx.onabort = function () { reject(tx.error || new Error('写入被中止')); };
    });
  }

  function idbDelete(store, id) {
    return new Promise(function (resolve, reject) {
      let tx;
      try {
        tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).delete(id);
      } catch (err) { reject(err); return; }
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('删除失败')); };
      tx.onabort = function () { reject(tx.error || new Error('删除被中止')); };
    });
  }

  function idbGetMeta(key) {
    return new Promise(function (resolve, reject) {
      let req;
      try { req = db.transaction('meta', 'readonly').objectStore('meta').get(key); }
      catch (err) { reject(err); return; }
      req.onsuccess = function () { resolve(req.result ? req.result.value : null); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function idbSetMeta(key, value) {
    return idbPut('meta', { key: key, value: value });
  }

  function idbReplaceAll(newExpenses, newDiaries, metaUpdates) {
    return new Promise(function (resolve, reject) {
      let tx;
      try { tx = db.transaction(['expenses', 'diaries', 'meta'], 'readwrite'); }
      catch (err) { reject(err); return; }
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('恢复失败')); };
      tx.onabort = function () { reject(tx.error || new Error('恢复被中止')); };
      try {
        const es = tx.objectStore('expenses');
        es.clear();
        newExpenses.forEach(function (e) { es.put(e); });
        const ds = tx.objectStore('diaries');
        ds.clear();
        newDiaries.forEach(function (d) { ds.put(d); });
        const ms = tx.objectStore('meta');
        Object.keys(metaUpdates || {}).forEach(function (k) { ms.put({ key: k, value: metaUpdates[k] }); });
      } catch (err) {
        try { tx.abort(); } catch (e) { /* ignore */ }
        reject(err);
      }
    });
  }

  async function loadAll() {
    const results = await Promise.all([
      idbGetAll('expenses'), idbGetAll('diaries'), idbGetMeta('firstUseAt'), idbGetMeta('lastBackupAt')
    ]);
    const now = Date.now();

    state.expenses = (results[0] || []).filter(function (e) {
      return e && typeof e.id === 'string' && Number.isInteger(e.amountCents) && e.amountCents > 0 &&
        CATEGORY_LABELS[e.category] && L.isValidDateStr(e.date) && typeof e.purpose === 'string' &&
        Number.isFinite(Number(e.createdAt));
    }).map(function (e) {
      return {
        id: e.id, amountCents: e.amountCents, purpose: e.purpose, category: e.category, date: e.date,
        createdAt: Number(e.createdAt),
        updatedAt: Number.isFinite(Number(e.updatedAt)) ? Number(e.updatedAt) : Number(e.createdAt)
      };
    });

    state.diaries = (results[1] || []).filter(function (d) {
      if (!d || typeof d.id !== 'string' || !Number.isFinite(Number(d.createdAt))) return false;
      const content = typeof d.content === 'string' ? d.content : '';
      return !!(content.trim() || normalizeDiaryAudio(d.audio));
    }).map(function (d) {
      const createdAt = Number(d.createdAt);
      return {
        id: d.id,
        content: typeof d.content === 'string' ? d.content : '',
        createdAt: createdAt,
        updatedAt: Number.isFinite(Number(d.updatedAt)) ? Number(d.updatedAt) : createdAt,
        date: L.isValidDateStr(d.date) ? d.date : L.dateStrFromTimestamp(createdAt),
        audio: normalizeDiaryAudio(d.audio)
      };
    });

    let firstUseAt = Number(results[2]);
    if (!Number.isFinite(firstUseAt) || firstUseAt <= 0) {
      firstUseAt = now;
      await idbSetMeta('firstUseAt', firstUseAt);
    }
    state.meta.firstUseAt = firstUseAt;

    const lastBackupAt = Number(results[3]);
    state.meta.lastBackupAt = Number.isFinite(lastBackupAt) && lastBackupAt > 0 ? lastBackupAt : null;
  }

  function requestPersistence() {
    try {
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(function () { /* 非关键，失败也不影响使用 */ });
      }
    } catch (err) { /* ignore */ }
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    const register = function () {
      navigator.serviceWorker.register('./sw.js').catch(function (err) {
        console.warn('离线缓存注册失败：', err);
      });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }

  /* ============================================================
   * 小工具
   * ============================================================ */

  function newId(prefix) {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    } catch (err) { /* ignore */ }
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function upsertInArray(arr, record) {
    const i = arr.findIndex(function (x) { return x.id === record.id; });
    if (i >= 0) arr[i] = record;
    else arr.push(record);
  }

  function findExpense(id) {
    return state.expenses.find(function (e) { return e.id === id; }) || null;
  }

  function findDiary(id) {
    return state.diaries.find(function (d) { return d.id === id; }) || null;
  }

  function catChipHTML(key, extraClass) {
    const k = CATEGORY_LABELS[key] ? key : 'other';
    return '<span class="cat-chip' + (extraClass ? ' ' + extraClass : '') + '" data-cat="' + k + '" aria-hidden="true">' + CATEGORY_ICONS[k] + '</span>';
  }

  function safetyCategory(key) {
    return CATEGORY_LABELS[key] ? key : 'other';
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add('is-show');
    toastTimer = window.setTimeout(function () { els.toast.classList.remove('is-show'); }, 2400);
  }

  function handleAsyncError(err) {
    console.error(err);
    showToast('操作失败，请重试');
  }

  /* ============================================================
   * 滚动锁定（面板 / 对话框叠加时使用计数）
   * ============================================================ */

  function lockBody() {
    lockCount++;
    document.documentElement.classList.add('no-scroll');
  }

  function unlockBody() {
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) document.documentElement.classList.remove('no-scroll');
  }

  /* ============================================================
   * 渲染：整体与顶部
   * ============================================================ */

  function refreshToday() {
    const t = L.todayStr();
    if (t !== state.today) {
      const old = state.today;
      state.today = t;
      if (state.ledgerDate === old) state.ledgerDate = t;
      if (state.diaryDate === old) state.diaryDate = t;
      return true;
    }
    return false;
  }

  function checkDayRollover(forceBanner) {
    if (!state.ready) return;
    const changed = refreshToday();
    if (changed) renderAll();
    else if (forceBanner) renderBackupBanner();
  }

  function renderAll() {
    if (!state.ready) return;
    const isLedger = state.tab === 'ledger';

    els.pageTitle.textContent = isLedger ? '记账' : '日记';
    els.pageSubtitle.textContent = SUBTITLES[state.tab];
    document.title = (isLedger ? '记账' : '日记') + ' · 朝夕记';
    document.body.dataset.tab = state.tab;

    els.ledgerView.hidden = !isLedger;
    els.diaryView.hidden = isLedger;

    els.tabLedger.classList.toggle('is-active', isLedger);
    els.tabDiary.classList.toggle('is-active', !isLedger);
    if (isLedger) els.tabLedger.setAttribute('aria-current', 'page');
    else els.tabLedger.removeAttribute('aria-current');
    if (!isLedger) els.tabDiary.setAttribute('aria-current', 'page');
    else els.tabDiary.removeAttribute('aria-current');

    els.segBtns.forEach(function (btn) {
      const active = btn.dataset.mode === state.ledgerMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    renderBackupBanner();
    renderLedger();
    renderDiary();
  }

  function getBackupStatus(now) {
    const hasData = state.expenses.length + state.diaries.length > 0;
    const st = L.computeBackupStatus({
      firstUseAt: state.meta.firstUseAt,
      lastBackupAt: state.meta.lastBackupAt,
      hasData: hasData,
      now: now || Date.now()
    });
    st.hasData = hasData;
    return st;
  }

  function renderBackupBanner() {
    const st = getBackupStatus();
    els.backupDot.hidden = !st.overdue;
    if (!st.overdue) {
      els.backupBanner.hidden = true;
      els.backupBanner.innerHTML = '';
      return;
    }
    els.backupBanner.hidden = false;
    els.backupBanner.innerHTML =
      '<span class="backup-banner-icon" aria-hidden="true">' + ICONS.alertTriangle + '</span>' +
      '<span class="backup-banner-text"><strong>已超过 7 天没有备份</strong><span>数据只存在这台手机上，建议现在备份</span></span>' +
      '<button class="backup-banner-btn" type="button" data-action="open-backup">去备份</button>';
  }

  /* ============================================================
   * 渲染：记账（每日 / 周 / 月 / 年）
   * ============================================================ */

  function dateNavHTML(opts) {
    return '<div class="date-nav">' +
      '<button class="nav-arrow" type="button" data-action="shift-period" data-scope="' + opts.scope + '" data-delta="-1" aria-label="' + escapeHtml(opts.prevLabel) + '">' + ICONS.chevronLeft + '</button>' +
      '<div class="date-pill' + (opts.long ? ' is-long' : '') + '">' +
        '<span class="date-primary">' + escapeHtml(opts.primary) + '</span>' +
        '<span class="date-secondary">' + escapeHtml(opts.secondary) + '</span>' +
        '<input class="date-native" type="date" value="' + opts.value + '" data-role="date-input" data-scope="' + opts.scope + '" aria-label="' + escapeHtml(opts.inputLabel) + '" autocomplete="off">' +
      '</div>' +
      '<button class="nav-arrow" type="button" data-action="shift-period" data-scope="' + opts.scope + '" data-delta="1" aria-label="' + escapeHtml(opts.nextLabel) + '"' + (opts.nextDisabled ? ' disabled' : '') + '>' + ICONS.chevronRight + '</button>' +
    '</div>';
  }

  function resetChipHTML(scope, label) {
    return '<div class="reset-row"><button class="reset-chip" type="button" data-action="goto-current" data-scope="' + scope + '">' + ICONS.rotateCcw + '<span>' + escapeHtml(label) + '</span></button></div>';
  }

  function renderLedger() {
    let html;
    if (state.ledgerMode === 'day') html = dayViewHTML();
    else html = summaryViewHTML(state.ledgerMode);
    els.ledgerContent.innerHTML = html;
  }

  function dayViewHTML() {
    const date = state.ledgerDate;
    const today = state.today;
    const isToday = date === today;
    const parts = date.split('-');
    const md = Number(parts[1]) + '月' + Number(parts[2]) + '日';

    const list = state.expenses.filter(function (e) { return e.date === date; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    const sum = L.summarize(list, L.getPeriodRange('day', date));
    const top = sum.topCategory;

    const nav = dateNavHTML({
      scope: 'ledger', value: date, primary: md,
      secondary: isToday ? ('今天 · ' + L.weekdayLabel(date)) : (L.weekdayLabel(date) + ' · ' + parts[0] + '年'),
      long: false, prevLabel: '前一天', nextLabel: '后一天',
      nextDisabled: L.addDays(date, 1) > today, inputLabel: '选择要查看的日期'
    });

    const number = L.formatNumber(sum.totalCents);
    const hero =
      '<article class="hero-card" aria-label="当日支出">' +
        '<span class="hero-mark" aria-hidden="true">日</span>' +
        '<div class="hero-top"><span class="hero-label">当日支出</span>' + (isToday ? '<span class="hero-tag">今天</span>' : '') + '</div>' +
        '<div class="hero-amount"><span class="hero-currency" aria-hidden="true">¥</span><span class="hero-number' + (number.length > 9 ? ' is-compact' : '') + '">' + number + '</span></div>' +
        '<div class="hero-foot">' +
          '<div class="hero-stat">' +
            '<span class="hero-stat-label">花得最多</span>' +
            (top
              ? '<span class="hero-stat-value">' + catChipHTML(top.key, 'cat-sm') + '<span class="hero-stat-name">' + top.label + '</span><span class="hero-stat-amount">' + L.formatMoney(top.amountCents) + '</span></span>'
              : '<span class="hero-stat-value hero-stat-empty">这一天还没有支出</span>') +
          '</div>' +
        '</div>' +
      '</article>';

    const quickActions =
      '<div class="quick-actions">' +
        '<button class="quick-btn quick-btn--primary" type="button" data-action="new-expense">' + ICONS.plus + '<span>记一笔</span></button>' +
        '<button class="quick-btn quick-btn--ghost" type="button" data-action="new-expense-shot">' + ICONS.image + '<span>截图记账</span></button>' +
      '</div>';

    let listHtml;
    if (list.length) {
      listHtml = '<div class="list-card">' + list.map(function (e) {
        const cat = safetyCategory(e.category);
        return '<button class="entry-row" type="button" data-action="edit-expense" data-id="' + escapeHtml(e.id) + '">' +
          catChipHTML(cat) +
          '<span class="entry-main"><span class="entry-title">' + escapeHtml(e.purpose || '未填写用途') + '</span>' +
          '<span class="entry-sub">' + CATEGORY_LABELS[cat] + ' · ' + L.formatTime(e.createdAt) + '</span></span>' +
          '<span class="entry-amount">−' + L.formatMoney(e.amountCents) + '</span>' +
          '<span class="entry-chevron" aria-hidden="true">' + ICONS.chevronRight + '</span>' +
        '</button>';
      }).join('') + '</div>';
    } else {
      listHtml = '<div class="empty-card">' +
        '<div class="empty-art" aria-hidden="true">' + ILLOS.emptyLedger + '</div>' +
        '<p class="empty-title">这一天还没有记账</p>' +
        '<p class="empty-sub">点上面的「记一笔」或「截图记账」，把第一笔记下来。可以直接打字、用话筒说，也可以选一张付款截图自动识别。</p>' +
      '</div>';
    }

    return nav +
      (isToday ? '' : resetChipHTML('ledger', '回到今天')) +
      hero +
      quickActions +
      '<section aria-labelledby="dayListTitle">' +
        '<div class="block-head"><h2 id="dayListTitle">当日明细</h2><span class="block-meta">' + (list.length ? '共 ' + list.length + ' 笔' : '暂无记录') + '</span></div>' +
        listHtml +
      '</section>';
  }

  function summaryViewHTML(mode) {
    const anchor = state.ledgerDate;
    const today = state.today;
    const info = L.getPeriodRange(mode, anchor);
    const sum = L.summarize(state.expenses, info);
    const current = L.isCurrentPeriod(mode, anchor, today);
    const nextDisabled = L.isNextPeriodInFuture(mode, anchor, today);
    const a = info.start.split('-');
    const b = info.end.split('-');

    const words = {
      week: { tag: '本周', reset: '回到本周', mark: '周', empty: '这一周', unit: '周' },
      month: { tag: '本月', reset: '回到本月', mark: '月', empty: '这个月', unit: '月' },
      year: { tag: '今年', reset: '回到今年', mark: '年', empty: '这一年', unit: '年' }
    }[mode];

    let primary, secondary, longLabel;
    if (mode === 'week') {
      const w = L.weekRangeLabels(info.start, info.end);
      primary = w.primary;
      secondary = w.secondary;
      longLabel = true;
    } else if (mode === 'month') {
      primary = a[0] + '年' + Number(a[1]) + '月';
      secondary = Number(a[1]) + '月' + Number(a[2]) + '日 – ' + Number(b[1]) + '月' + Number(b[2]) + '日';
      longLabel = false;
    } else {
      primary = a[0] + '年';
      secondary = '1月1日 – 12月31日';
      longLabel = false;
    }

    const nav = dateNavHTML({
      scope: 'ledger', value: anchor, primary: primary, secondary: secondary, long: longLabel,
      prevLabel: '上一' + words.unit, nextLabel: '下一' + words.unit,
      nextDisabled: nextDisabled, inputLabel: '选择日期，跳转到对应的' + words.unit
    });

    const number = L.formatNumber(sum.totalCents);
    const hero =
      '<article class="hero-card hero-summary" aria-label="总支出">' +
        '<span class="hero-mark" aria-hidden="true">' + words.mark + '</span>' +
        '<div class="hero-top"><span class="hero-label">总支出</span>' + (current ? '<span class="hero-tag">' + words.tag + '</span>' : '') + '</div>' +
        '<div class="hero-amount"><span class="hero-currency" aria-hidden="true">¥</span><span class="hero-number' + (number.length > 9 ? ' is-compact' : '') + '">' + number + '</span></div>' +
        '<div class="hero-foot"><span class="hero-count">共 ' + sum.count + ' 笔</span></div>' +
      '</article>';

    let content = '';
    if (!sum.count) {
      content = '<div class="empty-card">' +
        '<div class="empty-art" aria-hidden="true">' + ILLOS.emptyLedger + '</div>' +
        '<p class="empty-title">' + words.empty + '还没有支出</p>' +
        '<p class="empty-sub">切换到「每日」记一笔，这里会自动汇总总支出、分类占比和最大的几笔。</p>' +
        '<button class="btn btn-primary" type="button" data-action="quick-add-today">' + ICONS.plus + '<span>去记一笔</span></button>' +
      '</div>';
    } else {
      // 分段条按固定分类顺序绘制（颜色跟分类走，不跟排名走）；下方列表按金额从高到低
      const fixedOrder = CATEGORY_KEYS.map(function (key) {
        return sum.categories.find(function (c) { return c.key === key; });
      }).filter(Boolean);

      const barLabel = sum.categories.map(function (c) {
        return c.label + ' ' + L.formatPercent(c.share);
      }).join('，');

      const bar = '<div class="seg-bar" role="img" aria-label="' + escapeHtml(barLabel) + '">' +
        fixedOrder.map(function (c) {
          return '<span class="seg-part" data-cat="' + c.key + '" style="flex-grow:' + c.amountCents + '" title="' + c.label + ' ' + L.formatMoney(c.amountCents) + '（' + L.formatPercent(c.share) + '）"></span>';
        }).join('') +
      '</div>';

      const rows = sum.categories.map(function (c) {
        return '<div class="cat-row">' +
          catChipHTML(c.key, 'cat-sm') +
          '<span class="cat-name">' + c.label + '</span>' +
          '<span class="cat-amount">' + L.formatMoney(c.amountCents) + '</span>' +
          '<span class="cat-pct">' + L.formatPercent(c.share) + '</span>' +
        '</div>';
      }).join('');

      const breakdown =
        '<section class="card" aria-labelledby="catBreakdownTitle">' +
          '<div class="card-head"><h2 id="catBreakdownTitle">分类支出</h2><span class="card-hint">按金额从高到低</span></div>' +
          bar +
          '<div class="cat-list">' + rows + '</div>' +
        '</section>';

      const top3 = '<section class="card" aria-labelledby="top3Title">' +
        '<div class="card-head"><h2 id="top3Title">最大的 3 笔</h2><span class="card-hint">点按可修改</span></div>' +
        '<ol class="top-list">' + sum.top3.map(function (e, i) {
          const cat = safetyCategory(e.category);
          const dateLabel = mode === 'week'
            ? (L.formatMonthDay(e.date) + ' ' + L.weekdayLabel(e.date))
            : L.formatMonthDay(e.date);
          return '<li><button class="top-row" type="button" data-action="edit-expense" data-id="' + escapeHtml(e.id) + '">' +
            '<span class="rank rank-' + (i + 1) + '">' + (i + 1) + '</span>' +
            catChipHTML(cat) +
            '<span class="top-main"><span class="top-title">' + escapeHtml(e.purpose || '未填写用途') + '</span>' +
            '<span class="top-sub">' + CATEGORY_LABELS[cat] + ' · ' + dateLabel + '</span></span>' +
            '<span class="top-amount">' + L.formatMoney(e.amountCents) + '</span>' +
          '</button></li>';
        }).join('') + '</ol>' +
      '</section>';

      content = breakdown + top3;
    }

    return nav + (current ? '' : resetChipHTML('ledger', words.reset)) + hero + content;
  }

  /* ============================================================
   * 渲染：日记
   * ============================================================ */

  function renderDiary() {
    els.diaryContent.innerHTML = diaryViewHTML();
    // 日记页的“回到今天”等操作只与日记有关；记账内容不会出现在这里
  }

  function diaryViewHTML() {
    const date = state.diaryDate;
    const today = state.today;
    const isToday = date === today;
    const parts = date.split('-');
    const md = Number(parts[1]) + '月' + Number(parts[2]) + '日';

    const list = state.diaries.filter(function (d) { return d.date === date; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });

    const nav = dateNavHTML({
      scope: 'diary', value: date, primary: md,
      secondary: isToday ? ('今天 · ' + L.weekdayLabel(date)) : (L.weekdayLabel(date) + ' · ' + parts[0] + '年'),
      long: false, prevLabel: '前一天', nextLabel: '后一天',
      nextDisabled: L.addDays(date, 1) > today, inputLabel: '选择要查看的日期'
    });

    let body;
    if (list.length) {
      body = '<div class="diary-list">' + list.map(function (d) {
        const edited = Number(d.updatedAt) > Number(d.createdAt);
        const audio = normalizeDiaryAudio(d.audio);
        const hasText = !!(d.content && d.content.trim());
        const audioRow = audio
          ? '<div class="diary-audio-row"><audio class="diary-audio" controls preload="metadata" src="data:' + audio.mime + ';base64,' + audio.data + '"></audio></div>'
          : '';
        const textBlock = hasText
          ? '<span class="diary-text">' + escapeHtml(d.content) + '</span>'
          : '<span class="diary-text diary-text--voice">语音日记' + (audio ? ' · ' + formatDuration(audio.duration) : '') + '</span>';
        return '<article class="diary-card">' +
          '<button class="diary-card-btn" type="button" data-action="edit-diary" data-id="' + escapeHtml(d.id) + '">' +
            '<span class="diary-meta">' +
              '<span class="diary-stamp">' + L.formatDateTime(d.createdAt) + '</span>' +
              (edited ? '<span class="diary-edited">已编辑</span>' : '') +
              (audio && hasText ? '<span class="diary-edited">含录音</span>' : '') +
              '<span class="diary-edit-hint">' + ICONS.pen + '<span>编辑</span></span>' +
            '</span>' +
            textBlock +
          '</button>' +
          audioRow +
        '</article>';
      }).join('') + '</div>' +
      '<button class="fab" type="button" data-action="new-diary">' + ICONS.pen + '<span>写日记</span></button>';
    } else {
      body = '<div class="empty-card">' +
        '<div class="empty-art" aria-hidden="true">' + ILLOS.emptyDiary + '</div>' +
        '<p class="empty-title">这一天还没有日记</p>' +
        '<p class="empty-sub">想到什么就写点什么，保存时会自动记下日期和时间。</p>' +
        '<button class="btn btn-primary" type="button" data-action="new-diary">' + ICONS.pen + '<span>写日记</span></button>' +
      '</div>';
    }

    return nav +
      (isToday ? '' : resetChipHTML('diary', '回到今天')) +
      '<div class="diary-head"><h2>当日日记</h2><span class="block-meta">' + (list.length ? '共 ' + list.length + ' 篇' : '') + '</span></div>' +
      body;
  }

  /* ============================================================
   * 底部面板：公共逻辑
   * ============================================================ */

  function attachViewportFit(overlay) {
    const vv = window.visualViewport;
    function sync() {
      const height = vv ? vv.height : window.innerHeight;
      const top = vv ? Math.max(0, vv.offsetTop) : 0;
      overlay.style.top = top + 'px';
      overlay.style.height = height + 'px';
      overlay.style.bottom = 'auto';
      const keyboard = vv ? (window.innerHeight - vv.height > 120) : false;
      overlay.classList.toggle('keyboard-open', keyboard);
    }
    sync();
    if (vv) {
      vv.addEventListener('resize', sync);
      vv.addEventListener('scroll', sync);
    }
    window.addEventListener('resize', sync);
    return function cleanup() {
      if (vv) {
        vv.removeEventListener('resize', sync);
        vv.removeEventListener('scroll', sync);
      }
      window.removeEventListener('resize', sync);
    };
  }

  function createSheet(innerHtml, options) {
    options = options || {};
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.dataset.sheet = options.type || '';
    overlay.innerHTML = innerHtml;
    els.sheetRoot.appendChild(overlay);

    lockBody();
    const cleanupViewport = attachViewportFit(overlay);

    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) attemptCloseSheet();
    });

    void overlay.offsetWidth;
    window.requestAnimationFrame(function () {
      if (activeSheet && activeSheet.overlay === overlay) overlay.classList.add('is-open');
    });

    activeSheet = {
      overlay: overlay,
      type: options.type || '',
      cleanupViewport: cleanupViewport,
      cleanupExtra: typeof options.cleanupExtra === 'function' ? options.cleanupExtra : null,
      closing: false
    };
    return overlay;
  }

  function closeSheet(force, afterClose) {
    if (!activeSheet || activeSheet.closing) return;
    const cur = activeSheet;
    cur.closing = true;
    cur.overlay.classList.remove('is-open');
    cur.cleanupViewport();
    if (typeof cur.cleanupExtra === 'function') {
      try { cur.cleanupExtra(); } catch (err) { /* ignore */ }
    }
    window.setTimeout(function () {
      if (cur.overlay && cur.overlay.parentNode) cur.overlay.parentNode.removeChild(cur.overlay);
      if (activeSheet === cur) activeSheet = null;
      sheetDraft = null;
      unlockBody();
      if (lastFocusedBeforeSheet && document.contains(lastFocusedBeforeSheet)) {
        try { lastFocusedBeforeSheet.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
      lastFocusedBeforeSheet = null;
      if (typeof afterClose === 'function') {
        try { afterClose(); } catch (err) { handleAsyncError(err); }
      }
    }, 360);
  }

  function attemptCloseSheet() {
    if (!activeSheet || activeSheet.closing) return;
    if (activeSheet.type === 'backup') {
      closeSheet(true);
      return;
    }
    if (sheetDraft && typeof sheetDraft.beforeClose === 'function') {
      try { sheetDraft.beforeClose(); } catch (err) { /* ignore */ }
    }
    if (sheetDraft && sheetDraft.dirty) {
      openDialog({
        title: '放弃这次填写？',
        message: '已经填写的内容不会保存。',
        confirmLabel: '放弃',
        cancelLabel: '继续填写',
        danger: true,
        onConfirm: function () { closeSheet(true); }
      });
    } else {
      closeSheet(true);
    }
  }

  /* ============================================================
   * 确认对话框
   * ============================================================ */

  function openDialog(opts) {
    if (dialogState) closeDialog(true);
    const ae = document.activeElement;
    if (ae && typeof ae.blur === 'function' && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) {
      try { ae.blur(); } catch (err) { /* ignore */ }
    }
    const root = els.dialogRoot;
    root.innerHTML =
      '<div class="dialog-overlay" data-role="dialog-overlay">' +
        '<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialogTitle" aria-describedby="dialogMsg">' +
          '<h2 class="dialog-title" id="dialogTitle">' + escapeHtml(opts.title) + '</h2>' +
          '<p class="dialog-msg" id="dialogMsg">' + escapeHtml(opts.message) + '</p>' +
          '<div class="dialog-actions">' +
            (opts.alertOnly ? '' : '<button class="dialog-btn dialog-btn--cancel" type="button" data-dialog="cancel">' + escapeHtml(opts.cancelLabel || '取消') + '</button>') +
            '<button class="dialog-btn ' + (opts.danger ? 'dialog-btn--danger' : 'dialog-btn--primary') + '" type="button" data-dialog="confirm">' + escapeHtml(opts.confirmLabel || '确定') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    dialogState = opts;
    lockBody();

    const overlay = root.firstElementChild;
    const cancelBtn = overlay.querySelector('[data-dialog="cancel"]');
    const confirmBtn = overlay.querySelector('[data-dialog="confirm"]');

    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) closeDialog(false);
    });
    if (cancelBtn) cancelBtn.addEventListener('click', function () { closeDialog(false); });
    confirmBtn.addEventListener('click', function () {
      const cb = dialogState && dialogState.onConfirm;
      closeDialog(true);
      if (cb) {
        try {
          const r = cb();
          if (r && typeof r.catch === 'function') r.catch(handleAsyncError);
        } catch (err) { handleAsyncError(err); }
      }
    });

    try { (cancelBtn || confirmBtn).focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  }

  function closeDialog(skipCancel) {
    const d = dialogState;
    dialogState = null;
    els.dialogRoot.innerHTML = '';
    unlockBody();
    if (!skipCancel && d && typeof d.onCancel === 'function') {
      try { d.onCancel(); } catch (err) { console.error(err); }
    }
  }

  /* ============================================================
   * 记账面板
   * ============================================================ */

  function expenseSheetHTML(expense, defaults) {
    const editing = !!expense;
    const prefill = !editing && defaults && defaults.prefill ? defaults.prefill : null;
    const title = editing ? '编辑账目' : (prefill ? '截图记账' : '记一笔');
    const sub = editing ? ('记录于 ' + L.formatDateTime(expense.createdAt)) : (prefill ? '已从付款截图自动识别，请核对后保存' : '可说可打，确认后再保存');
    const dateVal = editing ? expense.date : defaults.date;
    const cat = editing ? safetyCategory(expense.category) : (prefill && CATEGORY_LABELS[prefill.category] ? prefill.category : '');
    const amountVal = editing ? L.formatCentsForInput(expense.amountCents) : (prefill && prefill.amountCents != null ? L.formatCentsForInput(prefill.amountCents) : '');
    const purposeVal = editing ? expense.purpose : (prefill && prefill.purpose ? prefill.purpose : '');

    let smartBlock = '';
    if (!editing) {
      if (prefill) {
        smartBlock = '<div class="smart-block ocr-block" id="ocrBlock">' +
          '<div class="field-label"><span class="label-with-icon">' + ICONS.image + '<span>截图识别结果</span></span><span class="field-optional">请核对</span></div>' +
          '<p class="smart-hint ' + (prefill.noteKind === 'ok' ? 'is-ok' : 'is-warn') + '" id="smartHint">' + (prefill.noteIcon || ICONS.info) + '<span>' + escapeHtml(prefill.note || '') + '</span></p>' +
        '</div>';
      } else {
        smartBlock = '<div class="smart-block" id="smartBlock">' +
          '<label class="field-label" for="smartInput"><span class="label-with-icon">' + ICONS.sparkle + '<span>一句话记账</span></span><span class="field-optional">可打字 · 可用话筒</span></label>' +
          '<input class="smart-input" id="smartInput" type="text" inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" maxlength="80" placeholder="例如：午饭 15 元" aria-describedby="smartHint">' +
          '<p class="smart-hint" id="smartHint">' + ICONS.mic + '<span>点输入框，再用键盘上的话筒说话；识别后请核对，确认后才会保存。</span></p>' +
        '</div>';
      }
    }

    const catButtons = CATEGORIES.map(function (c) {
      const on = cat === c.key;
      return '<button class="cat-opt' + (on ? ' is-selected' : '') + '" type="button" data-action="cat-select" data-cat="' + c.key + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + CATEGORY_ICONS[c.key] + '<span>' + c.label + '</span></button>';
    }).join('');

    return '<section class="sheet sheet--expense" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-grip" aria-hidden="true"></div>' +
      '<div class="sheet-head">' +
        '<div><h2 class="sheet-title" id="sheetTitle">' + title + '</h2><p class="sheet-sub">' + escapeHtml(sub) + '</p></div>' +
        '<button class="sheet-close" type="button" data-action="sheet-close" aria-label="关闭">' + ICONS.close + '</button>' +
      '</div>' +
      '<form id="expenseForm" novalidate autocomplete="off">' +
        '<div class="sheet-body">' +
          smartBlock +
          '<div class="field" id="fieldAmount">' +
            '<label class="field-label" for="amountInput">金额</label>' +
            '<div class="amount-box"><span class="amount-yen" aria-hidden="true">¥</span><input class="amount-input" id="amountInput" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" maxlength="11" placeholder="0.00" value="' + escapeHtml(amountVal) + '" aria-describedby="amountError"></div>' +
            '<p class="field-error" id="amountError" hidden></p>' +
          '</div>' +
          '<div class="field" id="fieldPurpose">' +
            '<label class="field-label" for="purposeInput">用途</label>' +
            '<input class="text-input" id="purposeInput" type="text" autocomplete="off" enterkeyhint="done" maxlength="' + PURPOSE_MAX_LEN + '" placeholder="比如：午饭、打车、买书" value="' + escapeHtml(purposeVal) + '" aria-describedby="purposeError">' +
            '<p class="field-error" id="purposeError" hidden></p>' +
          '</div>' +
          '<fieldset class="field field-category" id="fieldCategory">' +
            '<legend class="field-label">分类</legend>' +
            '<div class="cat-grid">' + catButtons + '</div>' +
            '<p class="field-error" id="categoryError" hidden></p>' +
          '</fieldset>' +
          '<div class="field" id="fieldDate">' +
            '<label class="field-label" for="dateInput">日期</label>' +
            '<div class="date-field-row">' +
              '<div class="native-field"><span class="native-field-icon" aria-hidden="true">' + ICONS.calendar + '</span><input class="date-input" id="dateInput" type="date" value="' + dateVal + '" aria-describedby="dateError" required></div>' +
              '<button class="quick-chip" type="button" data-action="quick-date" data-offset="0">今天</button>' +
              '<button class="quick-chip" type="button" data-action="quick-date" data-offset="-1">昨天</button>' +
            '</div>' +
            '<p class="field-error" id="dateError" hidden></p>' +
          '</div>' +
        '</div>' +
        '<div class="sheet-foot">' +
          (editing ? '<button class="btn btn-danger-ghost" type="button" data-action="sheet-delete-expense">' + ICONS.trash + '<span>删除</span></button>' : '') +
          '<button class="btn btn-primary" type="submit" id="saveExpenseBtn">' + (editing ? '保存修改' : '确认保存') + '</button>' +
        '</div>' +
      '</form>' +
    '</section>';
  }

  const FIELD_UI = {
    amount: { error: 'amountError' },
    purpose: { error: 'purposeError' },
    category: { error: 'categoryError' },
    date: { error: 'dateError' }
  };

  function clearFieldError(name) {
    const meta = FIELD_UI[name];
    if (!meta || !activeSheet) return;
    const err = activeSheet.overlay.querySelector('#' + meta.error);
    if (!err) return;
    err.hidden = true;
    err.textContent = '';
    const field = err.closest('.field');
    if (field) field.classList.remove('has-error');
    const inputName = name === 'date' ? 'dateInput' : name === 'amount' ? 'amountInput' : name === 'purpose' ? 'purposeInput' : null;
    if (inputName) {
      const input = activeSheet.overlay.querySelector('#' + inputName);
      if (input) input.removeAttribute('aria-invalid');
    }
  }

  function showFieldError(name, message) {
    const meta = FIELD_UI[name];
    if (!meta || !activeSheet) return;
    const err = activeSheet.overlay.querySelector('#' + meta.error);
    if (!err) return;
    err.textContent = message;
    err.hidden = false;
    const field = err.closest('.field');
    if (field) field.classList.add('has-error');
    const inputName = name === 'date' ? 'dateInput' : name === 'amount' ? 'amountInput' : name === 'purpose' ? 'purposeInput' : null;
    if (inputName) {
      const input = activeSheet.overlay.querySelector('#' + inputName);
      if (input) input.setAttribute('aria-invalid', 'true');
    }
  }

  function sanitizeAmountTyping(raw) {
    let s = String(raw == null ? '' : raw)
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xfee0); })
      .replace(/[，,．。]/g, '.')
      .replace(/[^\d.]/g, '');
    const dot = s.indexOf('.');
    if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
    if (s.charAt(0) === '.') s = '0' + s;
    const d = s.indexOf('.');
    const hasDot = d !== -1;
    let whole = hasDot ? s.slice(0, d) : s;
    let frac = hasDot ? s.slice(d + 1) : '';
    whole = whole.slice(0, 8);
    frac = frac.slice(0, 2);
    return hasDot ? whole + '.' + frac : whole;
  }

  function syncQuickDateChips() {
    if (!activeSheet || activeSheet.type !== 'expense') return;
    const dateInput = activeSheet.overlay.querySelector('#dateInput');
    if (!dateInput) return;
    activeSheet.overlay.querySelectorAll('.quick-chip').forEach(function (btn) {
      const d = L.addDays(state.today, Number(btn.dataset.offset));
      btn.classList.toggle('is-active', d === dateInput.value);
    });
  }

  function selectExpenseCategory(cat, byUser) {
    if (!activeSheet || activeSheet.type !== 'expense' || !sheetDraft) return;
    if (cat && !CATEGORY_LABELS[cat]) return;
    activeSheet.overlay.querySelectorAll('.cat-opt').forEach(function (btn) {
      const on = !!cat && btn.dataset.cat === cat;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    sheetDraft.category = cat || '';
    if (byUser) {
      sheetDraft.categoryTouched = true;
      sheetDraft.dirty = true;
      clearFieldError('category');
      if (sheetDraft.lastSmartApplied) markSmartNoteNeutral();
    }
  }

  function setSmartNote(kind, text, icon) {
    if (!activeSheet) return;
    const hint = activeSheet.overlay.querySelector('#smartHint');
    if (!hint) return;
    hint.className = 'smart-hint' + (kind === 'ok' ? ' is-ok' : kind === 'partial' ? ' is-partial' : kind === 'warn' ? ' is-warn' : '');
    hint.innerHTML = icon + '<span>' + escapeHtml(text) + '</span>';
  }

  function markSmartNoteNeutral() {
    if (!sheetDraft) return;
    sheetDraft.lastSmartApplied = false;
    setSmartNote('idle', '已按你的修改填写，核对无误后保存。', ICONS.info);
  }

  function applySmartParse() {
    if (!activeSheet || activeSheet.type !== 'expense' || !sheetDraft || sheetDraft.expenseId) return;
    const overlay = activeSheet.overlay;
    const smartInput = overlay.querySelector('#smartInput');
    const amountInput = overlay.querySelector('#amountInput');
    const purposeInput = overlay.querySelector('#purposeInput');
    const dateInput = overlay.querySelector('#dateInput');
    if (!smartInput || !amountInput || !purposeInput || !dateInput) return;

    const raw = smartInput.value;
    if (!raw.trim()) {
      if (!sheetDraft.amountTouched) { amountInput.value = ''; clearFieldError('amount'); }
      if (!sheetDraft.purposeTouched) { purposeInput.value = ''; clearFieldError('purpose'); }
      if (!sheetDraft.categoryTouched) { selectExpenseCategory('', false); clearFieldError('category'); }
      sheetDraft.lastSmartApplied = false;
      setSmartNote('idle', '点输入框，再用键盘上的话筒说话；识别后请核对，确认后才会保存。', ICONS.mic);
      return;
    }

    const res = P.parseExpenseText(raw, new Date());

    if (!sheetDraft.amountTouched) {
      amountInput.value = res.amountCents != null ? L.formatCentsForInput(res.amountCents) : '';
      if (res.amountCents != null) clearFieldError('amount');
    }
    if (!sheetDraft.purposeTouched) {
      purposeInput.value = res.purpose || '';
      if (res.purpose) clearFieldError('purpose');
    }
    if (res.category && !sheetDraft.categoryTouched) {
      selectExpenseCategory(res.category, false);
      clearFieldError('category');
    }
    if (res.date && !sheetDraft.dateTouched) {
      dateInput.value = res.date;
      clearFieldError('date');
      syncQuickDateChips();
    }

    sheetDraft.lastSmartApplied = res.amountCents != null || !!res.purpose || !!res.category;

    // 提示文案以表单里「此刻真正的内容」为准，避免手动改过的字段与提示不一致
    const centsNow = L.parseAmountToCents(amountInput.value);
    const hasValidAmount = centsNow != null && centsNow > 0;
    const purposeNow = purposeInput.value.trim();
    const catNow = sheetDraft.category;
    const catLabelNow = catNow ? CATEGORY_LABELS[catNow] : '';
    const manualKept = sheetDraft.amountTouched || sheetDraft.purposeTouched || sheetDraft.categoryTouched || sheetDraft.dateTouched;
    const prefix = manualKept ? '已更新' : '已识别';

    if (res.extraAmounts > 0) {
      setSmartNote('warn', '检测到 ' + (res.extraAmounts + 1) + ' 笔金额，一次只能记一笔，已填入第一笔，请核对后保存。', ICONS.alertTriangle);
    } else if (hasValidAmount && purposeNow) {
      const bits = ['¥' + L.formatNumber(centsNow), '「' + purposeNow + '」'];
      if (catLabelNow) bits.push(catLabelNow);
      setSmartNote('ok', prefix + '：' + bits.join(' · ') + '，请核对后保存。', ICONS.checkCircle);
    } else if (hasValidAmount) {
      setSmartNote('partial', '已填入金额 ¥' + L.formatNumber(centsNow) + '，请补充用途。', ICONS.info);
    } else if (purposeNow) {
      setSmartNote('partial', '已填入用途「' + purposeNow + '」' + (catLabelNow ? '（' + catLabelNow + '）' : '') + '，请补充金额。', ICONS.info);
    } else {
      setSmartNote('warn', '还没识别到金额，请补充，例如「午饭 15 元」。', ICONS.alertTriangle);
    }
  }

  function openExpenseSheet(expense, options) {
    if (activeSheet) return;
    options = options || {};
    const editing = !!expense;
    const prefill = !editing && options.prefill ? options.prefill : null;
    let defaultDate = editing ? expense.date : (prefill ? options.date : (options.date || (state.ledgerMode === 'day' ? state.ledgerDate : state.today)));
    if (!L.isValidDateStr(defaultDate)) defaultDate = state.today;
    const preCategory = prefill && CATEGORY_LABELS[prefill.category] ? prefill.category : '';

    lastFocusedBeforeSheet = document.activeElement;
    sheetDraft = {
      type: 'expense',
      expenseId: editing ? expense.id : null,
      category: editing ? safetyCategory(expense.category) : preCategory,
      categoryTouched: editing || !!prefill,
      dateTouched: editing || !!prefill,
      amountTouched: editing || !!prefill,
      purposeTouched: editing || !!prefill,
      lastSmartApplied: false,
      dirty: false,
      origin: { tab: state.tab, mode: state.ledgerMode, date: state.ledgerDate }
    };

    const overlay = createSheet(expenseSheetHTML(expense, { date: defaultDate, prefill: prefill }), { type: 'expense' });
    const form = overlay.querySelector('#expenseForm');
    const smartInput = overlay.querySelector('#smartInput');
    const amountInput = overlay.querySelector('#amountInput');
    const purposeInput = overlay.querySelector('#purposeInput');
    const dateInput = overlay.querySelector('#dateInput');

    syncQuickDateChips();

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      saveExpenseFromForm();
    });

    amountInput.addEventListener('input', function () {
      sheetDraft.dirty = true;
      sheetDraft.amountTouched = true;
      const cleaned = sanitizeAmountTyping(amountInput.value);
      if (cleaned !== amountInput.value) {
        amountInput.value = cleaned;
        try { amountInput.setSelectionRange(cleaned.length, cleaned.length); } catch (err) { /* ignore */ }
      }
      clearFieldError('amount');
      if (sheetDraft.lastSmartApplied) markSmartNoteNeutral();
    });

    purposeInput.addEventListener('input', function () {
      sheetDraft.dirty = true;
      sheetDraft.purposeTouched = true;
      clearFieldError('purpose');
      if (sheetDraft.lastSmartApplied) markSmartNoteNeutral();
    });

    dateInput.addEventListener('change', function () {
      sheetDraft.dirty = true;
      sheetDraft.dateTouched = true;
      clearFieldError('date');
      syncQuickDateChips();
    });

    if (smartInput) {
      let composing = false;
      let timer = null;
      const run = function () {
        if (timer) { window.clearTimeout(timer); timer = null; }
        applySmartParse();
      };
      smartInput.addEventListener('compositionstart', function () { composing = true; });
      smartInput.addEventListener('compositionend', function () { composing = false; run(); });
      smartInput.addEventListener('input', function () {
        sheetDraft.dirty = true;
        if (composing) return;
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(run, 130);
      });
      smartInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' && !ev.isComposing) {
          ev.preventDefault();
          run();
          smartInput.blur();
        }
      });
      smartInput.addEventListener('blur', function () {
        if (timer) run();
      });
      try { smartInput.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
  }

  function saveExpenseFromForm() {
    if (!activeSheet || activeSheet.type !== 'expense' || !sheetDraft) return;
    const overlay = activeSheet.overlay;
    const amountInput = overlay.querySelector('#amountInput');
    const purposeInput = overlay.querySelector('#purposeInput');
    const dateInput = overlay.querySelector('#dateInput');
    const saveBtn = overlay.querySelector('#saveExpenseBtn');

    ['amount', 'purpose', 'category', 'date'].forEach(clearFieldError);

    const rawAmount = amountInput.value;
    const cents = L.parseAmountToCents(rawAmount);
    const purpose = purposeInput.value.trim();
    const date = dateInput.value;
    const category = sheetDraft.category;
    let firstInvalid = null;

    if (!rawAmount.trim()) {
      showFieldError('amount', '请输入金额。');
      firstInvalid = firstInvalid || 'amountInput';
    } else if (cents == null) {
      showFieldError('amount', '金额格式不对：最多两位小数，且不能超过 99,999,999.99。');
      firstInvalid = firstInvalid || 'amountInput';
    } else if (cents <= 0) {
      showFieldError('amount', '金额要大于 0。');
      firstInvalid = firstInvalid || 'amountInput';
    }

    if (!purpose) {
      showFieldError('purpose', '请填写用途，比如「午饭」。');
      firstInvalid = firstInvalid || 'purposeInput';
    }
    if (!category || !CATEGORY_LABELS[category]) {
      showFieldError('category', '请选择一个分类。');
      firstInvalid = firstInvalid || 'catFirst';
    }
    if (!L.isValidDateStr(date)) {
      showFieldError('date', '请选择日期。');
      firstInvalid = firstInvalid || 'dateInput';
    }

    if (firstInvalid) {
      const target = firstInvalid === 'catFirst' ? overlay.querySelector('.cat-opt') : overlay.querySelector('#' + firstInvalid);
      if (target) {
        try { target.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
        if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      return;
    }

    if (saveBtn) saveBtn.disabled = true;

    const isEdit = !!sheetDraft.expenseId;
    const existing = isEdit ? findExpense(sheetDraft.expenseId) : null;
    const origin = sheetDraft.origin;
    const now = Date.now();
    const record = {
      id: existing ? existing.id : newId('e'),
      amountCents: cents,
      purpose: purpose.slice(0, PURPOSE_MAX_LEN),
      category: category,
      date: date,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };

    idbPut('expenses', record).then(function () {
      upsertInArray(state.expenses, record);
      closeSheet(true);
      if (isEdit && origin && origin.mode && origin.mode !== 'day') {
        state.ledgerMode = origin.mode;
        state.ledgerDate = origin.date;
      } else {
        state.ledgerMode = 'day';
        state.ledgerDate = record.date;
      }
      state.tab = 'ledger';
      renderAll();
      showToast(isEdit ? '修改已保存' : ('已记下 ' + L.formatMoney(record.amountCents)));
    }).catch(function (err) {
      console.error(err);
      if (saveBtn) saveBtn.disabled = false;
      showToast('保存失败，请重试');
    });
  }

  function askDeleteExpense() {
    if (!sheetDraft || !sheetDraft.expenseId) return;
    const id = sheetDraft.expenseId;
    const e = findExpense(id);
    if (!e) return;
    openDialog({
      title: '删除这笔账目？',
      message: '「' + (e.purpose || '未填写用途') + '」' + L.formatMoney(e.amountCents) + ' 将被永久删除，无法恢复。',
      confirmLabel: '删除',
      cancelLabel: '取消',
      danger: true,
      onConfirm: function () {
        return idbDelete('expenses', id).then(function () {
          state.expenses = state.expenses.filter(function (x) { return x.id !== id; });
          closeSheet(true);
          renderAll();
          showToast('已删除这笔账目');
        }).catch(function (err) {
          console.error(err);
          showToast('删除失败，请重试');
        });
      }
    });
  }

  /* ============================================================
   * 日记面板
   * ============================================================ */

  const REC_MAX_SECONDS = 300;

  function normalizeDiaryAudio(a) {
    if (!a || typeof a !== 'object') return null;
    if (typeof a.data !== 'string' || !a.data || typeof a.mime !== 'string' || !/^audio\/[a-z0-9.+-]+$/i.test(a.mime)) return null;
    const dur = Number(a.duration);
    return { mime: a.mime, data: a.data, duration: Number.isFinite(dur) && dur >= 0 ? dur : 0 };
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const s = String(reader.result || '');
        const i = s.indexOf(',');
        resolve(i >= 0 ? s.slice(i + 1) : s);
      };
      reader.onerror = function () { reject(new Error('录音读取失败')); };
      reader.readAsDataURL(blob);
    });
  }

  function pickRecorderMime() {
    const list = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    if (typeof window.MediaRecorder !== 'undefined' && typeof window.MediaRecorder.isTypeSupported === 'function') {
      for (let i = 0; i < list.length; i++) {
        try { if (window.MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (err) { /* ignore */ }
      }
    }
    return '';
  }

  function friendlyMicError(err) {
    const name = err && err.name ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') return '麦克风权限被拒绝。请到 iPhone「设置 → 隐私与安全性 → 麦克风」里允许朝夕记使用麦克风后再试。';
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return '没有检测到可用的麦克风。';
    if (name === 'NotReadableError' || name === 'TrackStartError') return '麦克风正被其他应用占用，请关掉占用麦克风的应用后再试。';
    return '无法开始录音，请重试。';
  }

  function openDiarySheet(diary) {
    if (activeSheet) return;
    const editing = !!diary;
    lastFocusedBeforeSheet = document.activeElement;
    const initialAudio = editing ? normalizeDiaryAudio(diary.audio) : null;
    const initialContent = editing ? (diary.content || '') : '';
    const startMode = (initialAudio && !initialContent.trim()) ? 'audio' : 'text';
    const recState = { recorder: null, stream: null, chunks: [], timer: null, startedAt: 0, recording: false, mime: '', token: 0 };

    sheetDraft = {
      type: 'diary',
      diaryId: editing ? diary.id : null,
      dirty: false,
      audio: initialAudio,
      mode: 'text',
      beforeClose: function () { if (recState.recording) stopRecording(); }
    };

    const edited = editing && Number(diary.updatedAt) > Number(diary.createdAt);
    const sub = editing
      ? ('记录于 ' + L.formatDateTime(diary.createdAt) + (edited ? ' · 已编辑' : ''))
      : '保存时会自动记下当前的日期和时间';

    const html = '<section class="sheet sheet--tall sheet--diary" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-grip" aria-hidden="true"></div>' +
      '<div class="sheet-head">' +
        '<div><h2 class="sheet-title" id="sheetTitle">' + (editing ? '编辑日记' : '写日记') + '</h2><p class="sheet-sub">' + escapeHtml(sub) + '</p></div>' +
        '<button class="sheet-close" type="button" data-action="sheet-close" aria-label="关闭">' + ICONS.close + '</button>' +
      '</div>' +
      '<div class="sheet-body sheet-body--editor">' +
        '<div class="diary-mode" role="tablist" aria-label="记录方式">' +
          '<button class="diary-mode-btn is-active" type="button" role="tab" aria-selected="true" data-dmode="text">' + ICONS.pen + '<span>文字</span></button>' +
          '<button class="diary-mode-btn" type="button" role="tab" aria-selected="false" data-dmode="audio">' + ICONS.mic + '<span>录音</span></button>' +
        '</div>' +
        '<p class="diary-both-note" id="diaryBothNote" hidden>本条日记会同时保存文字和录音</p>' +
        '<div class="diary-pane diary-pane--text" id="diaryTextPane">' +
          '<textarea class="diary-editor" id="diaryText" maxlength="' + DIARY_MAX_LEN + '" placeholder="今天发生了什么？想到了什么？&#10;直接打字，或点这里后用键盘上的话筒说；也可以切到「录音」录一段语音…" aria-label="日记内容" aria-describedby="diaryError" enterkeyhint="enter">' + escapeHtml(initialContent) + '</textarea>' +
          '<div class="editor-foot-meta"><p class="field-error" id="diaryError" hidden></p><span class="editor-count" id="diaryCount">0 字</span></div>' +
        '</div>' +
        '<div class="diary-pane diary-pane--audio" id="diaryAudioPane" hidden>' +
          '<p class="rec-status" id="recStatus">点下面的按钮开始录音</p>' +
          '<div class="rec-timer" id="recTimer">00:00</div>' +
          '<button class="rec-btn" type="button" id="recBtn" aria-label="开始录音"><span class="rec-icon" aria-hidden="true"></span></button>' +
          '<div class="rec-preview" id="recPreview" hidden>' +
            '<audio class="rec-audio" id="recAudio" controls preload="metadata"></audio>' +
            '<div class="rec-actions">' +
              '<button class="quick-chip" type="button" id="recReplaceBtn">重录</button>' +
              '<button class="quick-chip quick-chip--danger" type="button" id="recDeleteBtn">删除录音</button>' +
            '</div>' +
          '</div>' +
          '<p class="rec-hint" id="recHint">像语音备忘录一样录音，可回放、重录或删除；录音只保存在这台手机上。录音不会自动转成文字，需要文字时切到「文字」用键盘话筒或打字。</p>' +
          '<p class="field-error" id="recError" hidden></p>' +
        '</div>' +
      '</div>' +
      '<div class="sheet-foot">' +
        (editing ? '<button class="btn btn-danger-ghost" type="button" data-action="sheet-delete-diary">' + ICONS.trash + '<span>删除</span></button>' : '') +
        '<button class="btn btn-primary" type="button" id="saveDiaryBtn">' + (editing ? '保存修改' : '保存') + '</button>' +
      '</div>' +
    '</section>';

    const overlay = createSheet(html, {
      type: 'diary',
      cleanupExtra: function () { hardStopRecorder(); }
    });
    const ta = overlay.querySelector('#diaryText');
    const count = overlay.querySelector('#diaryCount');
    const errEl = overlay.querySelector('#diaryError');
    const recErr = overlay.querySelector('#recError');
    const saveBtn = overlay.querySelector('#saveDiaryBtn');
    const textPane = overlay.querySelector('#diaryTextPane');
    const audioPane = overlay.querySelector('#diaryAudioPane');
    const bothNote = overlay.querySelector('#diaryBothNote');
    const modeBtns = Array.from(overlay.querySelectorAll('.diary-mode-btn'));
    const recBtn = overlay.querySelector('#recBtn');
    const recPreview = overlay.querySelector('#recPreview');
    const recAudio = overlay.querySelector('#recAudio');
    const recStatus = overlay.querySelector('#recStatus');
    const recTimer = overlay.querySelector('#recTimer');
    const recReplaceBtn = overlay.querySelector('#recReplaceBtn');
    const recDeleteBtn = overlay.querySelector('#recDeleteBtn');

    function clearErrors() {
      errEl.hidden = true; errEl.textContent = '';
      recErr.hidden = true; recErr.textContent = '';
    }
    function showError(msg) {
      const target = sheetDraft.mode === 'audio' ? recErr : errEl;
      errEl.hidden = true; recErr.hidden = true;
      target.textContent = msg;
      target.hidden = false;
    }
    function updateCount() { count.textContent = ta.value.length + ' 字'; }
    function updateBothNote() {
      bothNote.hidden = !(normalizeDiaryAudio(sheetDraft.audio) && ta.value.trim());
    }

    function setMode(mode) {
      if (mode !== 'text' && mode !== 'audio') return;
      if (recState.recording) stopRecording();
      sheetDraft.mode = mode;
      textPane.hidden = mode !== 'text';
      audioPane.hidden = mode !== 'audio';
      modeBtns.forEach(function (b) {
        const on = b.dataset.dmode === mode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      clearErrors();
    }

    function updateRecUi() {
      const audio = normalizeDiaryAudio(sheetDraft.audio);
      if (recState.recording) {
        audioPane.classList.add('is-recording');
        recBtn.classList.add('is-recording');
        recBtn.setAttribute('aria-label', '停止录音');
        recBtn.hidden = false;
        recPreview.hidden = true;
        recStatus.textContent = '正在录音… 再次点按钮停止（最长 5 分钟）';
        recTimer.textContent = formatDuration((Date.now() - recState.startedAt) / 1000);
      } else if (audio) {
        audioPane.classList.remove('is-recording');
        recBtn.classList.remove('is-recording');
        recBtn.setAttribute('aria-label', '开始录音');
        recBtn.hidden = true;
        recPreview.hidden = false;
        const src = 'data:' + audio.mime + ';base64,' + audio.data;
        if (recAudio.getAttribute('src') !== src) recAudio.src = src;
        recTimer.textContent = formatDuration(audio.duration);
        recStatus.textContent = '录音已录好 · 时长 ' + formatDuration(audio.duration);
      } else {
        audioPane.classList.remove('is-recording');
        recBtn.classList.remove('is-recording');
        recBtn.setAttribute('aria-label', '开始录音');
        recBtn.hidden = false;
        recPreview.hidden = true;
        recTimer.textContent = '00:00';
        recStatus.textContent = '点下面的按钮开始录音';
        if (recAudio.getAttribute('src')) {
          try { recAudio.pause(); recAudio.removeAttribute('src'); recAudio.load(); } catch (err) { /* ignore */ }
        }
      }
      updateBothNote();
    }

    function hardStopRecorder() {
      recState.token++;
      if (recState.timer) { window.clearInterval(recState.timer); recState.timer = null; }
      recState.recording = false;
      if (recState.recorder) {
        const mr = recState.recorder;
        recState.recorder = null;
        try { mr.onstop = null; mr.ondataavailable = null; mr.onerror = null; if (mr.state !== 'inactive') mr.stop(); } catch (err) { /* ignore */ }
      }
      if (recState.stream) {
        try { recState.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (err) { /* ignore */ }
        recState.stream = null;
      }
      recState.chunks = [];
      try { recAudio.pause(); recAudio.removeAttribute('src'); recAudio.load(); } catch (err) { /* ignore */ }
    }

    async function startRecording() {
      if (recState.recording) return;
      clearErrors();
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function' || typeof window.MediaRecorder === 'undefined') {
        showError('这台设备或浏览器不支持录音，请改用「文字」模式。');
        return;
      }
      const token = ++recState.token;
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        if (token === recState.token) showError(friendlyMicError(err));
        return;
      }
      if (token !== recState.token || !activeSheet || activeSheet.type !== 'diary' || activeSheet.closing || sheetDraft.mode !== 'audio') {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (err) { /* ignore */ }
        return;
      }
      let recorder;
      const preferred = pickRecorderMime();
      try {
        recorder = preferred ? new window.MediaRecorder(stream, { mimeType: preferred }) : new window.MediaRecorder(stream);
      } catch (err) {
        try { recorder = new window.MediaRecorder(stream); }
        catch (err2) {
          try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
          showError('无法开始录音，请改用「文字」模式。');
          return;
        }
      }
      recState.stream = stream;
      recState.recorder = recorder;
      recState.chunks = [];
      recState.mime = preferred || recorder.mimeType || '';
      recState.startedAt = Date.now();
      recState.recording = true;
      recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size > 0) recState.chunks.push(ev.data); };
      recorder.onerror = function () { showError('录音出现错误，请重试。'); stopRecording(); };
      try { recorder.start(); }
      catch (err) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
        recState.recording = false; recState.recorder = null; recState.stream = null;
        showError('无法开始录音，请重试。');
        return;
      }
      sheetDraft.dirty = true;
      if (recState.timer) window.clearInterval(recState.timer);
      recState.timer = window.setInterval(function () {
        if (!recState.recording) return;
        const sec = (Date.now() - recState.startedAt) / 1000;
        recTimer.textContent = formatDuration(sec);
        if (sec >= REC_MAX_SECONDS) stopRecording();
      }, 200);
      updateRecUi();
    }

    function stopRecording() {
      if (!recState.recording || !recState.recorder) return Promise.resolve();
      const recorder = recState.recorder;
      const stream = recState.stream;
      const token = recState.token;
      recState.recording = false;
      if (recState.timer) { window.clearInterval(recState.timer); recState.timer = null; }
      recTimer.textContent = formatDuration((Date.now() - recState.startedAt) / 1000);
      return new Promise(function (resolve) {
        let done = false;
        async function finalize() {
          if (done) return;
          done = true;
          try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (err) { /* ignore */ }
          recState.recorder = null;
          recState.stream = null;
          if (token !== recState.token || !activeSheet || activeSheet.type !== 'diary' || activeSheet.closing) { resolve(); return; }
          const mime = String(recorder.mimeType || recState.mime || 'audio/mp4').split(';')[0] || 'audio/mp4';
          const blob = new Blob(recState.chunks, { type: mime });
          const duration = Math.max(1, Math.round((Date.now() - recState.startedAt) / 1000));
          recState.chunks = [];
          if (blob.size < 64) {
            recTimer.textContent = '00:00';
            updateRecUi();
            showError('录音太短了，请再录一次。');
            resolve();
            return;
          }
          try {
            const data = await blobToBase64(blob);
            if (token !== recState.token || !activeSheet || activeSheet.type !== 'diary' || activeSheet.closing) { resolve(); return; }
            sheetDraft.audio = { mime: mime, data: data, duration: duration };
            sheetDraft.dirty = true;
            clearErrors();
            updateRecUi();
            resolve();
          } catch (err) {
            console.warn('录音处理失败：', err);
            showError('录音处理失败，请重试。');
            updateRecUi();
            resolve();
          }
        }
        recorder.onstop = finalize;
        try { if (recorder.state !== 'inactive') recorder.stop(); else finalize(); } catch (err) { finalize(); }
      });
    }

    sheetDraft.beforeSave = async function () { if (recState.recording) await stopRecording(); };

    // —— 事件绑定 ——
    ta.addEventListener('input', function () {
      sheetDraft.dirty = true;
      clearErrors();
      updateCount();
      updateBothNote();
    });
    ta.addEventListener('keydown', function (ev) {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
        ev.preventDefault();
        saveDiaryFromForm();
      }
    });
    saveBtn.addEventListener('click', function () { saveDiaryFromForm(); });
    modeBtns.forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.dataset.dmode); });
    });
    recBtn.addEventListener('click', function () {
      if (recState.recording) stopRecording();
      else startRecording();
    });
    recReplaceBtn.addEventListener('click', function () {
      if (recState.recording) return;
      openDialog({
        title: '重新录一段？',
        message: '现有的这段录音会被新录音替换（保存日记后才生效）。',
        confirmLabel: '重新录',
        cancelLabel: '取消',
        onConfirm: function () {
          sheetDraft.audio = null;
          sheetDraft.dirty = true;
          clearErrors();
          updateRecUi();
          startRecording();
        }
      });
    });
    recDeleteBtn.addEventListener('click', function () {
      if (recState.recording) return;
      openDialog({
        title: '删除这段录音？',
        message: '录音会从这篇日记里移除（保存后生效）。',
        confirmLabel: '删除',
        cancelLabel: '取消',
        danger: true,
        onConfirm: function () {
          sheetDraft.audio = null;
          sheetDraft.dirty = true;
          clearErrors();
          updateRecUi();
        }
      });
    });

    updateCount();
    updateRecUi();
    if (startMode === 'audio') setMode('audio');

    if (!editing) {
      if (startMode === 'text') {
        try { ta.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
    }
  }

  async function saveDiaryFromForm() {
    if (!activeSheet || activeSheet.type !== 'diary' || !sheetDraft) return;
    const draft = sheetDraft;
    const overlay = activeSheet.overlay;
    const ta = overlay.querySelector('#diaryText');
    const errEl = overlay.querySelector('#diaryError');
    const recErr = overlay.querySelector('#recError');
    const saveBtn = overlay.querySelector('#saveDiaryBtn');

    if (typeof draft.beforeSave === 'function') {
      if (saveBtn) saveBtn.disabled = true;
      try { await draft.beforeSave(); }
      catch (err) { if (saveBtn) saveBtn.disabled = false; console.warn(err); }
      if (!activeSheet || activeSheet.type !== 'diary' || sheetDraft !== draft) return;
      if (saveBtn) saveBtn.disabled = false;
    }

    const text = ta.value.replace(/\r\n/g, '\n').trim();
    const audio = normalizeDiaryAudio(draft.audio);

    function showSaveError(msg) {
      errEl.hidden = true; recErr.hidden = true;
      const target = draft.mode === 'audio' ? recErr : errEl;
      target.textContent = msg;
      target.hidden = false;
    }

    if (!text && !audio) {
      showSaveError('写点什么，或录一段音再保存吧。');
      if (draft.mode === 'text') { try { ta.focus(); } catch (err) { /* ignore */ } }
      return;
    }
    if (text.length > DIARY_MAX_LEN) {
      showSaveError('日记最多 ' + DIARY_MAX_LEN + ' 字，当前 ' + text.length + ' 字。');
      return;
    }

    if (saveBtn) saveBtn.disabled = true;

    const isEdit = !!draft.diaryId;
    const existing = isEdit ? findDiary(draft.diaryId) : null;
    const now = Date.now();
    const createdAt = existing ? existing.createdAt : now;
    const record = {
      id: existing ? existing.id : newId('d'),
      content: text,
      date: L.dateStrFromTimestamp(createdAt),
      createdAt: createdAt,
      updatedAt: now,
      audio: audio
    };

    try {
      await idbPut('diaries', record);
      upsertInArray(state.diaries, record);
      closeSheet(true);
      state.tab = 'diary';
      state.diaryDate = record.date;
      renderAll();
      showToast(isEdit ? '日记已更新' : '日记已保存');
    } catch (err) {
      console.error(err);
      if (saveBtn) saveBtn.disabled = false;
      showSaveError('保存失败，请重试。');
      showToast('保存失败，请重试');
    }
  }

  function askDeleteDiary() {
    if (!sheetDraft || !sheetDraft.diaryId) return;
    const id = sheetDraft.diaryId;
    const d = findDiary(id);
    if (!d) return;
    const audio = normalizeDiaryAudio(d.audio);
    const textPreview = d.content
      ? (d.content.length > 36 ? d.content.slice(0, 36).replace(/\s+/g, ' ') + '…' : d.content.replace(/\s+/g, ' '))
      : '';
    const preview = textPreview || (audio ? '语音日记 ' + formatDuration(audio.duration) : '');
    openDialog({
      title: '删除这篇日记？',
      message: '「' + preview + '」将被永久删除，无法恢复。',
      confirmLabel: '删除',
      cancelLabel: '取消',
      danger: true,
      onConfirm: function () {
        return idbDelete('diaries', id).then(function () {
          state.diaries = state.diaries.filter(function (x) { return x.id !== id; });
          closeSheet(true);
          renderAll();
          showToast('已删除这篇日记');
        }).catch(function (err) {
          console.error(err);
          showToast('删除失败，请重试');
        });
      }
    });
  }

  /* ============================================================
   * 截图记账（本地离线 OCR）
   * ============================================================ */

  const OCR_VENDOR_BASE = 'vendor/tesseract/';
  const OCR_CACHE_NAME = 'zhixi-v5'; // 必须与 sw.js 的 CACHE_VERSION 保持一致
  const OCR_ASSET_FILES = [
    'tesseract.min.js',
    'worker.min.js',
    'core/tesseract-core-relaxedsimd-lstm.wasm.js',
    'core/tesseract-core-simd-lstm.wasm.js',
    'core/tesseract-core-lstm.wasm.js',
    'lang/chi_sim.traineddata.gz',
    'lang/eng.traineddata.gz'
  ];

  let tesseractScriptPromise = null;
  let ocrWorkerPromise = null;
  let ocrProgressHandler = null;
  let ocrWarmStarted = false;
  let shotDraft = null;

  function loadTesseractScript() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractScriptPromise) return tesseractScriptPromise;
    tesseractScriptPromise = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = new URL(OCR_VENDOR_BASE + 'tesseract.min.js', document.baseURI).href;
      s.async = true;
      s.onload = function () {
        if (window.Tesseract) resolve(window.Tesseract);
        else { tesseractScriptPromise = null; reject(new Error('识别组件未能初始化')); }
      };
      s.onerror = function () {
        tesseractScriptPromise = null;
        reject(new Error('识别组件加载失败'));
      };
      document.head.appendChild(s);
    });
    return tesseractScriptPromise;
  }

  function getOcrWorker() {
    if (ocrWorkerPromise) return ocrWorkerPromise;
    ocrWorkerPromise = (async function () {
      const T = await loadTesseractScript();
      const base = new URL(OCR_VENDOR_BASE, document.baseURI).href;
      const worker = await T.createWorker('chi_sim+eng', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base + 'core',
        langPath: base + 'lang',
        workerBlobURL: false,
        logger: function (m) {
          if (typeof ocrProgressHandler === 'function') {
            try { ocrProgressHandler(m); } catch (err) { /* ignore */ }
          }
        },
        errorHandler: function (e) { console.warn('OCR worker:', e); }
      });
      return worker;
    })();
    ocrWorkerPromise.catch(function () { ocrWorkerPromise = null; });
    return ocrWorkerPromise;
  }

  /** 首次识别成功后，把识别组件写入与 Service Worker 共用的缓存，保证之后断网也能识别 */
  function warmOcrOfflineCache() {
    if (ocrWarmStarted || !('caches' in window)) return;
    ocrWarmStarted = true;
    let urls;
    try {
      const base = new URL(OCR_VENDOR_BASE, document.baseURI).href;
      urls = OCR_ASSET_FILES.map(function (f) { return base + f; });
    } catch (err) { ocrWarmStarted = false; return; }
    if (navigator.onLine === false) { ocrWarmStarted = false; return; }
    caches.open(OCR_CACHE_NAME).then(function (cache) {
      return Promise.all(urls.map(function (u) {
        return cache.match(u).then(function (hit) {
          if (hit) return true;
          return cache.add(u).then(function () { return true; }).catch(function () { return false; });
        }).catch(function () { return false; });
      }));
    }).then(function (results) {
      if (results.indexOf(false) !== -1) ocrWarmStarted = false;
    }).catch(function () { ocrWarmStarted = false; });
  }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('图片无法读取')); };
      img.src = url;
    });
  }

  /** 缩放到合适大小并做灰度 / 自动对比度（深色截图会反色），提升手机截图识别率 */
  function prepareOcrCanvas(img) {
    const w0 = img.naturalWidth || img.width || 0;
    const h0 = img.naturalHeight || img.height || 0;
    if (!w0 || !h0) throw new Error('图片尺寸无效');
    const scale = Math.min(1, 1800 / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return canvas;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    try {
      const imageData = ctx.getImageData(0, 0, w, h);
      const d = imageData.data;
      const n = w * h;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) {
        const g = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
        d[i] = d[i + 1] = d[i + 2] = g;
        sum += g;
      }
      // 深色模式截图（深底浅字）反色；浅色截图只做灰度。强调对比度会损伤细笔画汉字的识别，因此不做拉伸
      const invert = (sum / n) < 110;
      if (invert) {
        for (let i = 0; i < d.length; i += 4) {
          const g = 255 - d[i];
          d[i] = d[i + 1] = d[i + 2] = g;
        }
      }
      ctx.putImageData(imageData, 0, 0);
    } catch (err) { /* 用原图继续识别 */ }
    return canvas;
  }

  function buildOcrPrefill(parsed) {
    const catLabel = CATEGORY_LABELS[parsed.category] || '其他';
    const purpose = parsed.purpose || (catLabel + '消费');
    if (parsed.amountCents != null) {
      return {
        amountCents: parsed.amountCents,
        purpose: purpose,
        category: parsed.category,
        noteKind: 'ok',
        noteIcon: ICONS.checkCircle,
        note: '已识别：¥' + L.formatNumber(parsed.amountCents) + ' · 「' + purpose + '」 · ' + catLabel + '，请核对后保存。'
      };
    }
    return {
      amountCents: null,
      purpose: purpose,
      category: parsed.category,
      noteKind: 'warn',
      noteIcon: ICONS.alertTriangle,
      note: '没能从这张截图里识别出金额，已填入能识别的信息，请手动补充金额后保存。'
    };
  }

  function screenshotSheetHTML() {
    return '<section class="sheet sheet--shot" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-grip" aria-hidden="true"></div>' +
      '<div class="sheet-head">' +
        '<div><h2 class="sheet-title" id="sheetTitle">截图记账</h2><p class="sheet-sub">选择付款截图，自动识别金额、商户、日期和分类</p></div>' +
        '<button class="sheet-close" type="button" data-action="sheet-close" aria-label="关闭">' + ICONS.close + '</button>' +
      '</div>' +
      '<div class="sheet-body">' +
        '<input type="file" id="shotFile" class="shot-file" accept="image/*" aria-label="选择付款截图">' +
        '<div class="shot-stage" id="shotStageIdle">' +
          '<label class="shot-pick" for="shotFile">' +
            '<span class="shot-pick-icon" aria-hidden="true">' + ICONS.image + '</span>' +
            '<span class="shot-pick-title">选择付款截图</span>' +
            '<span class="shot-pick-sub">支持微信、支付宝、银行 App 的「账单详情」或「支付成功」页面截图</span>' +
            '<span class="shot-pick-btn" aria-hidden="true">从相册选择</span>' +
          '</label>' +
        '</div>' +
        '<div class="shot-stage" id="shotStageBusy" hidden>' +
          '<div class="shot-preview-wrap"><img id="shotPreview" class="shot-preview" alt="付款截图预览"></div>' +
          '<div class="shot-progress-box">' +
            '<div class="shot-progress-row"><span class="shot-spinner" aria-hidden="true"></span><span id="shotStatus">正在准备…</span></div>' +
            '<div class="shot-bar-track"><div class="shot-bar" id="shotBar"></div></div>' +
            '<p class="shot-hint">首次使用需要联网加载一次识别组件（约 16MB），之后断网也能识别。</p>' +
          '</div>' +
        '</div>' +
        '<div class="shot-stage" id="shotStageError" hidden>' +
          '<div class="shot-error-icon" aria-hidden="true">' + ICONS.alertTriangle + '</div>' +
          '<p class="shot-error-title" id="shotErrorTitle">识别失败</p>' +
          '<p class="shot-error-text" id="shotErrorText"></p>' +
          '<label class="btn btn-primary btn-block" for="shotFile">重新选择截图</label>' +
        '</div>' +
        '<div class="shot-tips">' +
          '<p>' + ICONS.sparkle + '<span>截图越清晰、只截「账单详情」或「支付成功」页面，识别越准确；识别后还可以在下一步修改。</span></p>' +
          '<p>' + ICONS.lock + '<span>图片只在这台设备上识别，不会上传到任何服务器，也不会保存原图。</span></p>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function isActiveShot(token) {
    return !!(activeSheet && activeSheet.type === 'shot' && !activeSheet.closing && shotDraft && shotDraft.token === token);
  }

  function showShotStage(name) {
    if (!activeSheet || activeSheet.type !== 'shot') return;
    const map = { idle: 'shotStageIdle', busy: 'shotStageBusy', error: 'shotStageError' };
    Object.keys(map).forEach(function (k) {
      const el = activeSheet.overlay.querySelector('#' + map[k]);
      if (el) el.hidden = k !== name;
    });
  }

  function setShotStatus(text, pct) {
    if (!activeSheet || activeSheet.type !== 'shot') return;
    const s = activeSheet.overlay.querySelector('#shotStatus');
    if (s) s.textContent = text;
    const b = activeSheet.overlay.querySelector('#shotBar');
    if (b) b.style.width = Math.max(4, Math.min(100, Math.round(pct))) + '%';
  }

  function showShotError(title, text) {
    if (!activeSheet || activeSheet.type !== 'shot') return;
    const t = activeSheet.overlay.querySelector('#shotErrorTitle');
    const x = activeSheet.overlay.querySelector('#shotErrorText');
    if (t) t.textContent = title;
    if (x) x.textContent = text;
    showShotStage('error');
  }

  function openScreenshotSheet(options) {
    if (activeSheet) return;
    options = options || {};
    lastFocusedBeforeSheet = document.activeElement;
    sheetDraft = null;
    shotDraft = { token: 0, busy: false, previewUrl: null };
    const overlay = createSheet(screenshotSheetHTML(), {
      type: 'shot',
      cleanupExtra: function () {
        if (shotDraft) {
          shotDraft.token++;
          shotDraft.busy = false;
          if (shotDraft.previewUrl) {
            URL.revokeObjectURL(shotDraft.previewUrl);
            shotDraft.previewUrl = null;
          }
        }
        ocrProgressHandler = null;
      }
    });
    const input = overlay.querySelector('#shotFile');
    input.addEventListener('change', function () {
      const file = input.files && input.files[0];
      input.value = '';
      if (file) handleScreenshotFile(file);
    });
    // 从首页点「截图记账」时，直接在本次点击事件里打开系统相册（少点一次「从相册选择」）；
    // 如果系统拦截了自动弹出，面板仍会显示「从相册选择」按钮可以手动点。
    if (options.autoPick) {
      try { input.click(); } catch (err) { /* ignore */ }
    }
  }

  async function handleScreenshotFile(file) {
    if (!activeSheet || activeSheet.type !== 'shot' || !shotDraft || shotDraft.busy) return;
    if (file.size > 25 * 1024 * 1024) {
      showShotError('图片太大', '请选择 25MB 以内的付款截图。');
      return;
    }
    const typeOk = /^image\//i.test(file.type || '') || /\.(png|jpe?g|webp|bmp|heic|heif)$/i.test(file.name || '');
    if (!typeOk) {
      showShotError('不是图片文件', '请选择一张付款截图（PNG / JPG 图片）。');
      return;
    }

    shotDraft.busy = true;
    const token = ++shotDraft.token;
    try {
      if (shotDraft.previewUrl) URL.revokeObjectURL(shotDraft.previewUrl);
      shotDraft.previewUrl = URL.createObjectURL(file);
      const preview = activeSheet.overlay.querySelector('#shotPreview');
      if (preview) preview.src = shotDraft.previewUrl;
      showShotStage('busy');
      setShotStatus('正在准备图片…', 4);

      const loaded = await loadImageFromFile(file);
      let canvas;
      try { canvas = prepareOcrCanvas(loaded.img); }
      finally { URL.revokeObjectURL(loaded.url); }
      if (!isActiveShot(token)) return;

      setShotStatus('正在加载识别组件…', 8);
      ocrProgressHandler = function (m) {
        if (!isActiveShot(token)) return;
        const p = Math.max(0, Math.min(1, Number(m && m.progress) || 0));
        const st = String((m && m.status) || '');
        if (/recognizing text/i.test(st)) {
          setShotStatus('正在识别截图中的文字… ' + Math.round(p * 100) + '%', 30 + p * 65);
        } else if (/loading|initializing/i.test(st)) {
          setShotStatus('正在加载识别组件… ' + Math.round(p * 100) + '%', Math.min(28, 8 + p * 20));
        }
      };

      const worker = await getOcrWorker();
      if (!isActiveShot(token)) return;
      setShotStatus('正在识别截图中的文字…', 30);
      const result = await worker.recognize(canvas);
      ocrProgressHandler = null;
      if (!isActiveShot(token)) return;

      const rawText = (result && result.data && result.data.text) || '';
      const parsed = window.ZhixiOcr.parseReceiptText(rawText, new Date());
      warmOcrOfflineCache();

      shotDraft.busy = false;
      const prefill = buildOcrPrefill(parsed);
      const targetDate = parsed.date || state.today;
      closeSheet(true, function () {
        openExpenseSheet(null, { prefill: prefill, date: targetDate });
      });
    } catch (err) {
      ocrProgressHandler = null;
      if (!isActiveShot(token)) return;
      shotDraft.busy = false;
      console.warn('截图识别失败：', err);
      const offline = (typeof navigator.onLine === 'boolean' && !navigator.onLine);
      showShotError('识别失败', offline
        ? '识别组件还没有在这台设备上加载过，需要先联网一次（约 16MB）。联网后再试，之后断网也能识别。'
        : '没能完成这次识别，请重新选择截图再试；如果一直失败，可以改用「记一笔」。');
    }
  }

  /* ============================================================
   * 备份面板
   * ============================================================ */

  function openBackupSheet() {
    if (activeSheet) return;
    lastFocusedBeforeSheet = document.activeElement;
    sheetDraft = null;
    exporting = false;
    const html = '<section class="sheet sheet--backup" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-grip" aria-hidden="true"></div>' +
      '<div class="sheet-head">' +
        '<div><h2 class="sheet-title" id="sheetTitle">数据备份</h2><p class="sheet-sub">账目和日记只保存在这台手机上</p></div>' +
        '<button class="sheet-close" type="button" data-action="sheet-close" aria-label="关闭">' + ICONS.close + '</button>' +
      '</div>' +
      '<div class="sheet-body" id="backupBody">' + backupBodyHTML() + '</div>' +
    '</section>';
    createSheet(html, { type: 'backup' });
  }

  function backupBodyHTML() {
    const st = getBackupStatus();
    let title, desc, icon;

    if (!st.hasBackup && !st.hasData) {
      title = '还没有需要备份的记录';
      desc = '记账或写日记之后，记得定期导出一份备份。';
      icon = ICONS.shield;
    } else if (!st.hasBackup) {
      title = '还没有备份过';
      desc = st.overdue
        ? '首次使用至今 ' + st.days + ' 天，还没有备份过，建议立即导出。'
        : '建议至少每 7 天备份一次，避免数据丢失。';
      icon = st.overdue ? ICONS.shieldAlert : ICONS.shield;
    } else {
      title = '上次备份：' + L.formatDateTime(st.lastBackupAt);
      desc = st.overdue
        ? '已超过 7 天没备份（' + st.days + ' 天前），建议立即导出。'
        : (st.days === 0 ? '今天备份过，数据是安全的。' : st.days + ' 天前备份过，数据是安全的。');
      icon = st.overdue ? ICONS.shieldAlert : ICONS.shield;
    }

    const counts = '<div class="backup-counts">' +
      '<div class="count-tile"><span class="count-num">' + state.expenses.length + '</span><span class="count-label">笔账目</span></div>' +
      '<div class="count-tile"><span class="count-num">' + state.diaries.length + '</span><span class="count-label">篇日记</span></div>' +
    '</div>';

    const exportLabel = exporting ? '正在准备备份…' : '导出全部数据';
    const exportBtn = '<button class="btn btn-primary btn-block" type="button" data-action="backup-export" id="exportBtn"' + (exporting ? ' disabled' : '') + '>' + ICONS.export + '<span>' + exportLabel + '</span></button>';
    const importBtn = '<button class="btn btn-outline btn-block" type="button" data-action="backup-import" id="importBtn"' + (exporting ? ' disabled' : '') + '>' + ICONS.import + '<span>从备份文件恢复</span></button>';

    return '<div class="backup-status' + (st.overdue ? ' is-warn' : '') + '">' +
        '<span class="backup-status-icon" aria-hidden="true">' + icon + '</span>' +
        '<div><p class="backup-status-title">' + escapeHtml(title) + '</p><p class="backup-status-desc">' + escapeHtml(desc) + '</p></div>' +
      '</div>' +
      counts +
      '<div class="backup-actions">' +
        exportBtn +
        '<p class="helper-text">生成一个 JSON 备份文件，包含全部账目和日记。在 iPhone 上会弹出分享面板，可选择「存储到文件」、iCloud 云盘或隔空投送。</p>' +
      '</div>' +
      '<div class="backup-actions">' +
        importBtn +
        '<p class="helper-text">选择之前导出的备份文件来恢复。导入会覆盖本机现有的全部数据，选择文件后还会再次确认。</p>' +
      '</div>' +
      '<div class="note-box">' + ICONS.lock + '<span>数据只保存在这台手机的本地存储里。删除主屏幕上的应用、清除 Safari 网站数据，都会清空本机记录，请定期把备份文件存到安全的地方。</span></div>';
  }

  function refreshBackupSheet() {
    if (!activeSheet || activeSheet.type !== 'backup') return;
    const body = activeSheet.overlay.querySelector('#backupBody');
    if (!body) return;
    const scrollTop = body.scrollTop;
    body.innerHTML = backupBodyHTML();
    body.scrollTop = scrollTop;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 30000);
  }

  function handleExport() {
    if (exporting) return;
    if (!activeSheet || activeSheet.type !== 'backup') return;
    exporting = true;
    refreshBackupSheet();

    const run = async function () {
      let shared = false;
      let done = false;
      let cancelled = false;
      try {
        const exportedAt = Date.now();
        const payload = L.buildBackup({ expenses: state.expenses, diaries: state.diaries, exportedAt: exportedAt });
        const json = JSON.stringify(payload, null, 2);
        const d = new Date(exportedAt);
        const filename = '朝夕记-备份-' + L.formatDateStr(d) + '-' + L.pad2(d.getHours()) + L.pad2(d.getMinutes()) + '.json';

        if (IS_IOS && navigator.canShare && navigator.share) {
          const file = new File([json], filename, { type: 'application/json' });
          let can = false;
          try { can = navigator.canShare({ files: [file] }); } catch (err) { can = false; }
          if (can) {
            try {
              await navigator.share({ files: [file], title: '朝夕记 数据备份', text: '朝夕记的账目与日记备份文件' });
              shared = true;
              done = true;
            } catch (err) {
              if (err && err.name === 'AbortError') cancelled = true;
              else console.warn('系统分享不可用，改用文件下载：', err);
            }
          }
        }

        if (!cancelled && !done) {
          downloadBlob(new Blob([json], { type: 'application/json' }), filename);
          done = true;
        }

        if (done) {
          state.meta.lastBackupAt = exportedAt;
          try { await idbSetMeta('lastBackupAt', exportedAt); }
          catch (err) { console.error('保存备份时间失败', err); }
          renderBackupBanner();
          showToast(shared ? '备份已导出，请妥善保存' : '备份文件已生成');
        } else if (cancelled) {
          showToast('已取消导出');
        }
      } catch (err) {
        console.error(err);
        showToast('导出失败，请重试');
      } finally {
        exporting = false;
        refreshBackupSheet();
      }
    };
    run();
  }

  function triggerImport() {
    if (exporting) return;
    els.importFile.value = '';
    els.importFile.click();
  }

  async function handleImportFilePicked() {
    const file = els.importFile.files && els.importFile.files[0];
    els.importFile.value = '';
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      openDialog({ title: '无法导入', message: '这个文件太大了（超过 25 MB），不像是朝夕记的备份文件。', alertOnly: true, confirmLabel: '知道了' });
      return;
    }

    let text;
    try { text = await file.text(); }
    catch (err) {
      console.error(err);
      openDialog({ title: '无法读取文件', message: '读取文件失败，请重新选择备份文件再试一次。', alertOnly: true, confirmLabel: '知道了' });
      return;
    }

    const res = L.parseBackupText(text);
    if (!res.ok) {
      openDialog({ title: '无法导入这个备份', message: res.error, alertOnly: true, confirmLabel: '知道了' });
      return;
    }

    const backupTime = res.exportedAtMs ? L.formatDateTime(res.exportedAtMs) : '未知时间';
    openDialog({
      title: '用备份覆盖当前数据？',
      message: '备份时间：' + backupTime + '\n' +
        '将导入 ' + res.expenses.length + ' 笔账目、' + res.diaries.length + ' 篇日记，并覆盖本机现有的 ' +
        state.expenses.length + ' 笔账目、' + state.diaries.length + ' 篇日记。\n' +
        '此操作无法撤销，建议先导出一份当前备份。',
      confirmLabel: '覆盖并恢复',
      cancelLabel: '取消',
      danger: true,
      onConfirm: function () { return restoreBackup(res); }
    });
  }

  async function restoreBackup(res) {
    try {
      const now = Date.now();
      const lastBackup = res.exportedAtMs && res.exportedAtMs > 0 ? Math.min(res.exportedAtMs, now) : now;
      const firstUseAt = state.meta.firstUseAt || now;
      await idbReplaceAll(res.expenses, res.diaries, { firstUseAt: firstUseAt, lastBackupAt: lastBackup });

      state.expenses = res.expenses.slice();
      state.diaries = res.diaries.slice();
      state.meta.firstUseAt = firstUseAt;
      state.meta.lastBackupAt = lastBackup;
      state.today = L.todayStr();
      state.tab = 'ledger';
      state.ledgerMode = 'day';
      state.ledgerDate = state.today;
      state.diaryDate = state.today;

      renderAll();
      refreshBackupSheet();
      showToast('已恢复 ' + res.expenses.length + ' 笔账目、' + res.diaries.length + ' 篇日记');
    } catch (err) {
      console.error(err);
      showToast('恢复失败，原有数据未改动');
    }
  }

  /* ============================================================
   * 操作：切换、翻页
   * ============================================================ */

  function setTab(tab) {
    if (tab !== 'ledger' && tab !== 'diary') return;
    if (state.tab === tab) return;
    state.tab = tab;
    renderAll();
    window.scrollTo(0, 0);
  }

  function setLedgerMode(mode) {
    if (['day', 'week', 'month', 'year'].indexOf(mode) === -1) return;
    if (state.ledgerMode === mode) return;
    // 从「每日」切到总结时，如果查看的那天在未来，则回到今天作为锚点
    if (state.ledgerDate > state.today) state.ledgerDate = state.today;
    state.ledgerMode = mode;
    renderAll();
  }

  function shiftScope(scope, delta) {
    delta = delta < 0 ? -1 : 1;
    if (scope === 'ledger') {
      const mode = state.ledgerMode;
      if (delta > 0 && L.isNextPeriodInFuture(mode, state.ledgerDate, state.today)) return;
      const next = L.shiftPeriod(mode, state.ledgerDate, delta);
      if (mode === 'day' && next > state.today) return;
      state.ledgerDate = next;
      renderAll();
    } else if (scope === 'diary') {
      const next = L.addDays(state.diaryDate, delta);
      if (delta > 0 && next > state.today) return;
      state.diaryDate = next;
      renderAll();
    }
  }

  function gotoCurrent(scope) {
    if (scope === 'ledger') state.ledgerDate = state.today;
    else if (scope === 'diary') state.diaryDate = state.today;
    else return;
    renderAll();
  }

  function setExpenseDateQuick(offset) {
    if (!activeSheet || activeSheet.type !== 'expense' || !sheetDraft) return;
    const dateInput = activeSheet.overlay.querySelector('#dateInput');
    if (!dateInput) return;
    dateInput.value = L.addDays(state.today, offset);
    sheetDraft.dateTouched = true;
    sheetDraft.dirty = true;
    clearFieldError('date');
    syncQuickDateChips();
  }

  /* ============================================================
   * 事件绑定
   * ============================================================ */

  function handleClick(ev) {
    const el = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!el || el.disabled) return;
    const action = el.dataset.action;

    switch (action) {
      case 'set-tab':
        setTab(el.dataset.tab);
        break;
      case 'set-mode':
        setLedgerMode(el.dataset.mode);
        break;
      case 'shift-period':
        shiftScope(el.dataset.scope, Number(el.dataset.delta));
        break;
      case 'goto-current':
        gotoCurrent(el.dataset.scope);
        break;
      case 'new-expense':
        openExpenseSheet(null, { date: state.ledgerMode === 'day' ? state.ledgerDate : state.today });
        break;
      case 'new-expense-shot':
        openScreenshotSheet({ autoPick: true });
        break;
      case 'quick-add-today':
        state.ledgerMode = 'day';
        state.ledgerDate = state.today;
        renderAll();
        openExpenseSheet(null, { date: state.today });
        break;
      case 'edit-expense': {
        const e = findExpense(el.dataset.id);
        if (e) openExpenseSheet(e);
        break;
      }
      case 'new-diary':
        openDiarySheet(null);
        break;
      case 'edit-diary': {
        const d = findDiary(el.dataset.id);
        if (d) openDiarySheet(d);
        break;
      }
      case 'open-backup':
        openBackupSheet();
        break;
      case 'sheet-close':
        attemptCloseSheet();
        break;
      case 'sheet-delete-expense':
        askDeleteExpense();
        break;
      case 'sheet-delete-diary':
        askDeleteDiary();
        break;
      case 'backup-export':
        handleExport();
        break;
      case 'backup-import':
        triggerImport();
        break;
      case 'quick-date':
        setExpenseDateQuick(Number(el.dataset.offset));
        break;
      case 'cat-select':
        selectExpenseCategory(el.dataset.cat, true);
        break;
      case 'reload-app':
        location.reload();
        break;
      default:
        break;
    }
  }

  function handleChange(ev) {
    const t = ev.target;
    if (!t || !t.matches) return;
    if (t.matches('input[data-role="date-input"]')) {
      const scope = t.dataset.scope;
      const val = t.value;
      if (!L.isValidDateStr(val)) { renderAll(); return; }
      if (scope === 'ledger') state.ledgerDate = val;
      else if (scope === 'diary') state.diaryDate = val;
      else return;
      renderAll();
    }
  }

  function handleKeydown(ev) {
    if (ev.key !== 'Escape' || ev.isComposing) return;
    if (dialogState) {
      ev.preventDefault();
      closeDialog(false);
    } else if (activeSheet) {
      ev.preventDefault();
      attemptCloseSheet();
    }
  }

  function handleVisibility() {
    if (document.visibilityState !== 'visible') return;
    checkDayRollover(true);
  }

  function bindEvents() {
    document.addEventListener('click', handleClick);
    document.addEventListener('change', handleChange);
    document.addEventListener('keydown', handleKeydown);
    document.addEventListener('visibilitychange', handleVisibility);
    els.importFile.addEventListener('change', handleImportFilePicked);
  }

  /* ============================================================
   * 启动
   * ============================================================ */

  function renderFatalError() {
    state.ready = false;
    els.pageTitle.textContent = '朝夕记';
    els.pageSubtitle.textContent = '记账与日记';
    els.backupBanner.hidden = true;
    els.backupDot.hidden = true;
    els.ledgerView.hidden = false;
    els.diaryView.hidden = true;
    const card = '<div class="fatal-card">' +
      '<div class="empty-art" aria-hidden="true">' + ICONS.alertTriangle + '</div>' +
      '<h2>无法打开本地存储</h2>' +
      '<p>朝夕记需要使用浏览器的本地数据库来保存记录。请关闭无痕浏览，确认没有禁用网站数据，并留出足够的存储空间后再试。</p>' +
      '<button class="btn btn-primary" type="button" data-action="reload-app">重新加载</button>' +
    '</div>';
    els.ledgerContent.innerHTML = card;
    els.diaryContent.innerHTML = card;
  }

  async function init() {
    cacheEls();
    bindEvents();
    try {
      await openDB();
      await loadAll();
      state.ready = true;
      state.today = L.todayStr();
      state.ledgerDate = state.today;
      state.diaryDate = state.today;
      renderAll();
      requestPersistence();
      registerServiceWorker();
      window.setInterval(function () { checkDayRollover(false); }, 30000);
    } catch (err) {
      console.error('初始化失败：', err);
      renderFatalError();
    }
  }

  init();
})();
