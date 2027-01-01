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
    CATEGORIES, CATEGORY_LABELS, CATEGORY_KEYS, PURPOSE_MAX_LEN, DIARY_MAX_LEN, DAY_MS,
    INCOME_CATEGORIES, INCOME_CATEGORY_LABELS, INCOME_CATEGORY_KEYS
  } = L;
  const escapeHtml = L.escapeHtml;

  const DB_NAME = 'zhixi-db';
  const DB_VERSION = 2;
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
    lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7"/><path d="M12 14.5v2"/>'),
    trendUp: svg('<path d="M4 16.5 9.5 11l3.5 3.5L20 7.5"/><path d="M15 7.5h5v5"/>'),
    transcribe: svg('<path d="M5 6.2h14M5 10.6h8.5M5 15h5.5"/><path d="M17.2 11.6c.3 2 1.2 2.9 3.2 3.2-2 .3-2.9 1.2-3.2 3.2-.3-2-1.2-2.9-3.2-3.2 2-.3 2.9-1.2 3.2-3.2Z"/>')
  };

  const CATEGORY_ICONS = {
    food: svg('<path d="M4 11.5h16a8 8 0 0 1-16 0Z"/><path d="M3 20h18"/><path d="M9 8c0-1.4.9-1.4.9-2.8M14 8c0-1.4.9-1.4.9-2.8"/>'),
    transport: svg('<rect x="5" y="3.5" width="14" height="15" rx="3"/><path d="M5 11h14"/><path d="M8 18.5v2M16 18.5v2"/><circle cx="8.5" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="15.5" cy="14.5" r=".9" fill="currentColor" stroke="none"/>'),
    shopping: svg('<path d="M5.8 8.2h12.4l1 11.3H4.8l1-11.3Z"/><path d="M9 8.2V6.5a3 3 0 0 1 6 0v1.7"/>'),
    housing: svg('<path d="M3.8 10.8 12 3.9l8.2 6.9"/><path d="M5.8 9.4V19a1.2 1.2 0 0 0 1.2 1.2h10a1.2 1.2 0 0 0 1.2-1.2V9.4"/><path d="M13 10.6 10.6 14.4h2.8L11 18.2"/>'),
    gas: svg('<path d="M12 3.6c.7 3 4.6 4.8 4.6 9.2a4.6 4.6 0 0 1-9.2 0c0-2 .9-3.3 2-4.4.3 1.2.9 1.9 1.6 2.2-.2-2.5.5-4.8 1-7Z"/><path d="M12 17.4a2 2 0 0 1-2-2c0-1.1 1-1.8 2-3.2 1 1.4 2 2.1 2 3.2a2 2 0 0 1-2 2Z"/>'),
    telecom: svg('<rect x="8" y="3.5" width="9.5" height="17" rx="2.6"/><path d="M11.2 6.6h3.1M11.6 17.5h2.2"/><path d="M5.6 8.6a4.6 4.6 0 0 0 0 6.8M3.2 6.6a7.8 7.8 0 0 0 0 10.8"/>'),
    medical: svg('<rect x="3.8" y="7" width="16.4" height="12.6" rx="3"/><path d="M9 7V5.6A1.7 1.7 0 0 1 10.7 4h2.6A1.7 1.7 0 0 1 15 5.6V7"/><path d="M12 10.3v5.2M9.4 12.9h5.2"/>'),
    study: svg('<path d="M12 6.8C10.2 5.3 7.7 4.8 4.5 5.2v13c3.2-.4 5.7.1 7.5 1.6 1.8-1.5 4.3-2 7.5-1.6v-13c-3.2-.4-5.7.1-7.5 1.6Z"/><path d="M12 6.8v13"/>'),
    entertainment: svg('<path d="M4 8.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.8a1.9 1.9 0 0 0 0 3.4v1.8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.8a1.9 1.9 0 0 0 0-3.4V8.5Z"/><path d="M14.5 6.8v2M14.5 11v2M14.5 15.2v2"/>'),
    social: svg('<rect x="4" y="8.3" width="16" height="4.2" rx="1.1"/><path d="M5.6 12.5v6a1.4 1.4 0 0 0 1.4 1.4h10a1.4 1.4 0 0 0 1.4-1.4v-6M12 8.3v11.6"/><path d="M12 8.3c-1.2-2.6-4.5-3-4.5-.9 0 1.3 1.8 1.3 4.5.9Zm0 0c1.2-2.6 4.5-3 4.5-.9 0 1.3-1.8 1.3-4.5.9Z"/>'),
    other: svg('<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="8.8" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="15.2" cy="12" r="1" fill="currentColor" stroke="none"/>')
  };

  const INCOME_CATEGORY_ICONS = {
    salary: svg('<rect x="3.5" y="6" width="17" height="13.5" rx="3"/><path d="M3.5 10h17M15.5 14.2h2"/>'),
    bonus: svg('<circle cx="12" cy="9" r="4.6"/><path d="m9.1 13.2-1.3 6.6 4.2-2.4 4.2 2.4-1.3-6.6"/>'),
    parttime: svg('<circle cx="12" cy="12" r="8"/><path d="M12 7.4V12l3 2"/>'),
    invest: svg('<path d="M4 17l5-5 3.5 3.5L20 8"/><path d="M15 8h5v5"/>'),
    reimburse: svg('<path d="M6 3.8h12v16.4l-2.4-1.6-2.4 1.6-2.4-1.6-2.4 1.6-2.4-1.6V3.8Z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>'),
    redpacket: svg('<rect x="4" y="5.8" width="16" height="13.2" rx="3"/><path d="m4.8 8 7.2 5.2L19.2 8"/><circle cx="12" cy="12.2" r="1.8"/>'),
    refund: svg('<path d="M4.5 9.5A8 8 0 1 1 4 14"/><path d="M4.5 4.5v5h5"/>'),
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
    incomes: [],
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
        if (!d.objectStoreNames.contains('incomes')) {
          const s = d.createObjectStore('incomes', { keyPath: 'id' });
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

  function idbPutMany(store, records) {
    return new Promise(function (resolve, reject) {
      let tx;
      try {
        tx = db.transaction(store, 'readwrite');
        const os = tx.objectStore(store);
        records.forEach(function (r) { os.put(r); });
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

  function idbReplaceAll(newExpenses, newIncomes, newDiaries, metaUpdates) {
    return new Promise(function (resolve, reject) {
      let tx;
      try { tx = db.transaction(['expenses', 'incomes', 'diaries', 'meta'], 'readwrite'); }
      catch (err) { reject(err); return; }
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('恢复失败')); };
      tx.onabort = function () { reject(tx.error || new Error('恢复被中止')); };
      try {
        const es = tx.objectStore('expenses');
        es.clear();
        (newExpenses || []).forEach(function (e) { es.put(e); });
        const is = tx.objectStore('incomes');
        is.clear();
        (newIncomes || []).forEach(function (e) { is.put(e); });
        const ds = tx.objectStore('diaries');
        ds.clear();
        (newDiaries || []).forEach(function (d) { ds.put(d); });
        const ms = tx.objectStore('meta');
        Object.keys(metaUpdates || {}).forEach(function (k) { ms.put({ key: k, value: metaUpdates[k] }); });
      } catch (err) {
        try { tx.abort(); } catch (e) { /* ignore */ }
        reject(err);
      }
    });
  }

  function normalizeLedgerList(list, labels) {
    return (list || []).filter(function (e) {
      return e && typeof e.id === 'string' && Number.isInteger(e.amountCents) && e.amountCents > 0 &&
        labels[e.category] && L.isValidDateStr(e.date) && typeof e.purpose === 'string' &&
        Number.isFinite(Number(e.createdAt));
    }).map(function (e) {
      return {
        id: e.id, amountCents: e.amountCents, purpose: e.purpose, category: e.category, date: e.date,
        createdAt: Number(e.createdAt),
        updatedAt: Number.isFinite(Number(e.updatedAt)) ? Number(e.updatedAt) : Number(e.createdAt)
      };
    });
  }

  async function loadAll() {
    const results = await Promise.all([
      idbGetAll('expenses'), idbGetAll('incomes'), idbGetAll('diaries'), idbGetMeta('firstUseAt'), idbGetMeta('lastBackupAt')
    ]);
    const now = Date.now();

    state.expenses = normalizeLedgerList(results[0], CATEGORY_LABELS);
    state.incomes = normalizeLedgerList(results[1], INCOME_CATEGORY_LABELS);

    state.diaries = (results[2] || []).filter(function (d) {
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

    let firstUseAt = Number(results[3]);
    if (!Number.isFinite(firstUseAt) || firstUseAt <= 0) {
      firstUseAt = now;
      await idbSetMeta('firstUseAt', firstUseAt);
    }
    state.meta.firstUseAt = firstUseAt;

    const lastBackupAt = Number(results[4]);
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

  function categoryLabelsFor(kind) {
    return kind === 'income' ? INCOME_CATEGORY_LABELS : CATEGORY_LABELS;
  }

  function categoryIconsFor(kind) {
    return kind === 'income' ? INCOME_CATEGORY_ICONS : CATEGORY_ICONS;
  }

  function catChipHTML(key, extraClass) {
    const isExpense = !!CATEGORY_LABELS[key];
    const isIncome = !!INCOME_CATEGORY_LABELS[key];
    const k = isExpense || isIncome ? key : 'other';
    const icon = INCOME_CATEGORY_ICONS[k] || CATEGORY_ICONS[k] || CATEGORY_ICONS.other;
    return '<span class="cat-chip' + (extraClass ? ' ' + extraClass : '') + '" data-cat="' + k + '" aria-hidden="true">' + icon + '</span>';
  }

  function safetyCategory(key, kind) {
    return categoryLabelsFor(kind)[key] ? key : 'other';
  }

  function categoryLabel(key, kind) {
    return categoryLabelsFor(kind)[key] || '其他';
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
    const hasData = state.expenses.length + state.incomes.length + state.diaries.length > 0;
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

  function heroMoneyHTML(incomeSum, balance) {
    return '<div class="hero-money">' +
      '<span class="hero-money-item"><span class="hero-money-label">收入</span><span class="hero-money-value hero-income-value">' + L.formatMoney(incomeSum.totalCents) + '</span></span>' +
      '<span class="hero-money-item"><span class="hero-money-label">结余</span><span class="hero-money-value hero-balance-value">' + (balance > 0 ? '+' : '') + L.formatMoney(balance) + '</span></span>' +
    '</div>';
  }

  function dayViewHTML() {
    const date = state.ledgerDate;
    const today = state.today;
    const isToday = date === today;
    const parts = date.split('-');
    const md = Number(parts[1]) + '月' + Number(parts[2]) + '日';

    const expenseList = state.expenses.filter(function (e) { return e.date === date; });
    const incomeList = state.incomes.filter(function (e) { return e.date === date; });
    const range = L.getPeriodRange('day', date);
    const sum = L.summarize(expenseList, range);
    const incomeSum = L.summarizeIncomes(incomeList, range);
    const balance = incomeSum.totalCents - sum.totalCents;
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
          heroMoneyHTML(incomeSum, balance) +
        '</div>' +
      '</article>';

    const quickActions =
      '<div class="quick-actions quick-actions--3">' +
        '<button class="quick-btn quick-btn--primary" type="button" data-action="new-expense">' + ICONS.plus + '<span>记一笔</span></button>' +
        '<button class="quick-btn quick-btn--income" type="button" data-action="new-income">' + ICONS.trendUp + '<span>记收入</span></button>' +
        '<button class="quick-btn quick-btn--ghost" type="button" data-action="new-expense-shot">' + ICONS.image + '<span>截图记账</span></button>' +
      '</div>';

    const items = expenseList.map(function (e) { return { kind: 'expense', rec: e }; })
      .concat(incomeList.map(function (e) { return { kind: 'income', rec: e }; }))
      .sort(function (a, b) { return (b.rec.createdAt || 0) - (a.rec.createdAt || 0); });

    let listHtml;
    if (items.length) {
      listHtml = '<div class="list-card">' + items.map(function (item) {
        const rec = item.rec;
        if (item.kind === 'income') {
          const cat = safetyCategory(rec.category, 'income');
          return '<button class="entry-row entry-row--income" type="button" data-action="edit-income" data-id="' + escapeHtml(rec.id) + '">' +
            catChipHTML(cat) +
            '<span class="entry-main"><span class="entry-title">' + escapeHtml(rec.purpose || '未填写用途') + '</span>' +
            '<span class="entry-sub">收入 · ' + INCOME_CATEGORY_LABELS[cat] + ' · ' + L.formatTime(rec.createdAt) + '</span></span>' +
            '<span class="entry-amount entry-amount--income">+' + L.formatMoney(rec.amountCents) + '</span>' +
            '<span class="entry-chevron" aria-hidden="true">' + ICONS.chevronRight + '</span>' +
          '</button>';
        }
        const cat = safetyCategory(rec.category, 'expense');
        return '<button class="entry-row" type="button" data-action="edit-expense" data-id="' + escapeHtml(rec.id) + '">' +
          catChipHTML(cat) +
          '<span class="entry-main"><span class="entry-title">' + escapeHtml(rec.purpose || '未填写用途') + '</span>' +
          '<span class="entry-sub">' + CATEGORY_LABELS[cat] + ' · ' + L.formatTime(rec.createdAt) + '</span></span>' +
          '<span class="entry-amount">−' + L.formatMoney(rec.amountCents) + '</span>' +
          '<span class="entry-chevron" aria-hidden="true">' + ICONS.chevronRight + '</span>' +
        '</button>';
      }).join('') + '</div>';
    } else {
      listHtml = '<div class="empty-card">' +
        '<div class="empty-art" aria-hidden="true">' + ILLOS.emptyLedger + '</div>' +
        '<p class="empty-title">这一天还没有记账</p>' +
        '<p class="empty-sub">点上面的「记一笔」「记收入」或「截图记账」，把第一笔记下来。可以直接打字、用话筒说，也可以选付款截图自动识别（支持一次选多张）。</p>' +
      '</div>';
    }

    return nav +
      (isToday ? '' : resetChipHTML('ledger', '回到今天')) +
      hero +
      quickActions +
      '<section aria-labelledby="dayListTitle">' +
        '<div class="block-head"><h2 id="dayListTitle">当日明细</h2><span class="block-meta">' + (items.length ? '共 ' + items.length + ' 笔' : '暂无记录') + '</span></div>' +
        listHtml +
      '</section>';
  }

  function summaryViewHTML(mode) {
    const anchor = state.ledgerDate;
    const today = state.today;
    const info = L.getPeriodRange(mode, anchor);
    const sum = L.summarize(state.expenses, info);
    const incomeSum = L.summarizeIncomes(state.incomes, info);
    const balance = incomeSum.totalCents - sum.totalCents;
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
        '<div class="hero-foot"><span class="hero-count">共 ' + sum.count + ' 笔</span>' + heroMoneyHTML(incomeSum, balance) + '</div>' +
      '</article>';

    let content = '';
    if (!sum.count && !incomeSum.count) {
      content = '<div class="empty-card">' +
        '<div class="empty-art" aria-hidden="true">' + ILLOS.emptyLedger + '</div>' +
        '<p class="empty-title">' + words.empty + '还没有支出</p>' +
        '<p class="empty-sub">切换到「每日」记一笔，这里会自动汇总总支出、分类占比和最大的几笔；记了收入也会一起汇总。</p>' +
        '<button class="btn btn-primary" type="button" data-action="quick-add-today">' + ICONS.plus + '<span>去记一笔</span></button>' +
      '</div>';
    } else {
      let blocks = '';
      if (sum.count) {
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
            const cat = safetyCategory(e.category, 'expense');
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

        blocks += breakdown + top3;
      }

      if (incomeSum.count) {
        const fixedIncomeOrder = INCOME_CATEGORY_KEYS.map(function (key) {
          return incomeSum.categories.find(function (c) { return c.key === key; });
        }).filter(Boolean);
        const incomeBarLabel = incomeSum.categories.map(function (c) {
          return c.label + ' ' + L.formatPercent(c.share);
        }).join('，');
        const incomeBar = '<div class="seg-bar" role="img" aria-label="' + escapeHtml(incomeBarLabel) + '">' +
          fixedIncomeOrder.map(function (c) {
            return '<span class="seg-part" data-cat="' + c.key + '" style="flex-grow:' + c.amountCents + '" title="' + c.label + ' ' + L.formatMoney(c.amountCents) + '（' + L.formatPercent(c.share) + '）"></span>';
          }).join('') +
        '</div>';
        const incomeRows = incomeSum.categories.map(function (c) {
          return '<div class="cat-row">' +
            catChipHTML(c.key, 'cat-sm') +
            '<span class="cat-name">' + c.label + '</span>' +
            '<span class="cat-amount cat-amount--income">+' + L.formatMoney(c.amountCents) + '</span>' +
            '<span class="cat-pct">' + L.formatPercent(c.share) + '</span>' +
          '</div>';
        }).join('');
        blocks += '<section class="card card--income" aria-labelledby="incomeBreakdownTitle">' +
          '<div class="card-head"><h2 id="incomeBreakdownTitle">收入分类</h2><span class="card-hint">共 ' + incomeSum.count + ' 笔 · 合计 ' + L.formatMoney(incomeSum.totalCents) + '</span></div>' +
          incomeBar +
          '<div class="cat-list">' + incomeRows + '</div>' +
        '</section>';
      }

      content = blocks;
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
          '<div class="dialog-actions' + (opts.altLabel ? ' dialog-actions--stack' : '') + '">' +
            (opts.alertOnly ? '' : '<button class="dialog-btn dialog-btn--cancel" type="button" data-dialog="cancel">' + escapeHtml(opts.cancelLabel || '取消') + '</button>') +
            (opts.altLabel ? '<button class="dialog-btn ' + (opts.altDanger ? 'dialog-btn--danger' : 'dialog-btn--outline') + '" type="button" data-dialog="alt">' + escapeHtml(opts.altLabel) + '</button>' : '') +
            '<button class="dialog-btn ' + (opts.danger ? 'dialog-btn--danger' : 'dialog-btn--primary') + '" type="button" data-dialog="confirm">' + escapeHtml(opts.confirmLabel || '确定') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    dialogState = opts;
    lockBody();

    const overlay = root.firstElementChild;
    const cancelBtn = overlay.querySelector('[data-dialog="cancel"]');
    const altBtn = overlay.querySelector('[data-dialog="alt"]');
    const confirmBtn = overlay.querySelector('[data-dialog="confirm"]');

    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) closeDialog(false);
    });
    if (cancelBtn) cancelBtn.addEventListener('click', function () { closeDialog(false); });
    function runDialogCallback(key) {
      const cb = dialogState && dialogState[key];
      closeDialog(true);
      if (cb) {
        try {
          const r = cb();
          if (r && typeof r.catch === 'function') r.catch(handleAsyncError);
        } catch (err) { handleAsyncError(err); }
      }
    }
    if (altBtn) altBtn.addEventListener('click', function () { runDialogCallback('onAlt'); });
    confirmBtn.addEventListener('click', function () { runDialogCallback('onConfirm'); });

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
    const isIncome = defaults && defaults.kind === 'income';
    const labels = categoryLabelsFor(isIncome ? 'income' : 'expense');
    const icons = categoryIconsFor(isIncome ? 'income' : 'expense');
    const catList = isIncome ? INCOME_CATEGORIES : CATEGORIES;
    const prefill = !editing && defaults && defaults.prefill ? defaults.prefill : null;
    const title = editing ? (isIncome ? '编辑收入' : '编辑账目') : (prefill ? '截图记账' : (isIncome ? '记收入' : '记一笔'));
    const sub = editing
      ? ('记录于 ' + L.formatDateTime(expense.createdAt))
      : (prefill ? '已从付款截图自动识别，请核对后保存' : (isIncome ? '工资、奖金、报销、红包……说一句或手动填，确认后再保存' : '可说可打，确认后再保存'));
    const dateVal = editing ? expense.date : defaults.date;
    const cat = editing ? safetyCategory(expense.category, isIncome ? 'income' : 'expense') : (prefill && labels[prefill.category] ? prefill.category : '');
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
        smartBlock = '<div class="smart-block' + (isIncome ? ' smart-block--income' : '') + '" id="smartBlock">' +
          '<label class="field-label" for="smartInput"><span class="label-with-icon">' + ICONS.sparkle + '<span>' + (isIncome ? '一句话记收入' : '一句话记账') + '</span></span><span class="field-optional">可打字 · 可用话筒</span></label>' +
          '<input class="smart-input" id="smartInput" type="text" inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" maxlength="80" placeholder="' + (isIncome ? '例如：工资 8000 元' : '例如：午饭 15 元') + '" aria-describedby="smartHint">' +
          '<p class="smart-hint" id="smartHint">' + ICONS.mic + '<span>点输入框，再用键盘上的话筒说话；识别后请核对，确认后才会保存。</span></p>' +
        '</div>';
      }
    }

    const catButtons = catList.map(function (c) {
      const on = cat === c.key;
      return '<button class="cat-opt' + (on ? ' is-selected' : '') + '" type="button" data-action="cat-select" data-cat="' + c.key + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + icons[c.key] + '<span>' + c.label + '</span></button>';
    }).join('');

    return '<section class="sheet sheet--expense' + (isIncome ? ' sheet--income' : '') + '" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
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
            '<label class="field-label" for="purposeInput">' + (isIncome ? '来源 / 用途' : '用途') + '</label>' +
            '<input class="text-input" id="purposeInput" type="text" autocomplete="off" enterkeyhint="done" maxlength="' + PURPOSE_MAX_LEN + '" placeholder="' + (isIncome ? '比如：工资、奖金、报销、红包' : '比如：午饭、打车、房租、燃气费') + '" value="' + escapeHtml(purposeVal) + '" aria-describedby="purposeError">' +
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
    if (cat && !categoryLabelsFor(sheetDraft.kind)[cat]) return;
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

    const isIncomeSheet = sheetDraft.kind === 'income';
    const res = isIncomeSheet ? P.parseIncomeText(raw, new Date()) : P.parseExpenseText(raw, new Date());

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
    const catLabelNow = catNow ? categoryLabel(catNow, sheetDraft.kind) : '';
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
      setSmartNote('warn', isIncomeSheet ? '还没识别到金额，请补充，例如「工资 8000 元」。' : '还没识别到金额，请补充，例如「午饭 15 元」。', ICONS.alertTriangle);
    }
  }

  function findIncome(id) {
    return state.incomes.find(function (e) { return e.id === id; }) || null;
  }

  function openExpenseSheet(expense, options) {
    openRecordSheet('expense', expense, options);
  }

  function openIncomeSheet(income, options) {
    openRecordSheet('income', income, options);
  }

  function openRecordSheet(kind, record, options) {
    if (activeSheet) return;
    options = options || {};
    const isIncome = kind === 'income';
    const labels = categoryLabelsFor(kind);
    const editing = !!record;
    const prefill = !editing && options.prefill ? options.prefill : null;
    let defaultDate = editing ? record.date : (prefill ? options.date : (options.date || (state.ledgerMode === 'day' ? state.ledgerDate : state.today)));
    if (!L.isValidDateStr(defaultDate)) defaultDate = state.today;
    const preCategory = prefill && labels[prefill.category] ? prefill.category : '';

    lastFocusedBeforeSheet = document.activeElement;
    sheetDraft = {
      type: 'expense',
      kind: kind,
      expenseId: editing ? record.id : null,
      category: editing ? safetyCategory(record.category, kind) : preCategory,
      categoryTouched: editing || !!prefill,
      dateTouched: editing || !!prefill,
      amountTouched: editing || !!prefill,
      purposeTouched: editing || !!prefill,
      lastSmartApplied: false,
      dirty: false,
      origin: { tab: state.tab, mode: state.ledgerMode, date: state.ledgerDate }
    };

    const overlay = createSheet(expenseSheetHTML(record, { date: defaultDate, prefill: prefill, kind: kind }), { type: 'expense' });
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

    const kind = sheetDraft.kind === 'income' ? 'income' : 'expense';
    const isIncome = kind === 'income';
    const labels = categoryLabelsFor(kind);
    const store = isIncome ? 'incomes' : 'expenses';
    const list = isIncome ? state.incomes : state.expenses;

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
      showFieldError('purpose', isIncome ? '请填写来源或用途，比如「工资」。' : '请填写用途，比如「午饭」。');
      firstInvalid = firstInvalid || 'purposeInput';
    }
    if (!category || !labels[category]) {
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
    const existing = isEdit ? (isIncome ? findIncome(sheetDraft.expenseId) : findExpense(sheetDraft.expenseId)) : null;
    const origin = sheetDraft.origin;
    const now = Date.now();
    const record = {
      id: existing ? existing.id : newId(isIncome ? 'i' : 'e'),
      amountCents: cents,
      purpose: purpose.slice(0, PURPOSE_MAX_LEN),
      category: category,
      date: date,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };

    idbPut(store, record).then(function () {
      upsertInArray(list, record);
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
      showToast(isEdit ? '修改已保存' : (isIncome ? ('已记下收入 ' + L.formatMoney(record.amountCents)) : ('已记下 ' + L.formatMoney(record.amountCents))));
    }).catch(function (err) {
      console.error(err);
      if (saveBtn) saveBtn.disabled = false;
      showToast('保存失败，请重试');
    });
  }

  function askDeleteExpense() {
    if (!sheetDraft || !sheetDraft.expenseId) return;
    const kind = sheetDraft.kind === 'income' ? 'income' : 'expense';
    const isIncome = kind === 'income';
    const store = isIncome ? 'incomes' : 'expenses';
    const id = sheetDraft.expenseId;
    const e = isIncome ? findIncome(id) : findExpense(id);
    if (!e) return;
    openDialog({
      title: isIncome ? '删除这笔收入？' : '删除这笔账目？',
      message: '「' + (e.purpose || '未填写用途') + '」' + L.formatMoney(e.amountCents) + ' 将被永久删除，无法恢复。',
      confirmLabel: '删除',
      cancelLabel: '取消',
      danger: true,
      onConfirm: function () {
        return idbDelete(store, id).then(function () {
          if (isIncome) state.incomes = state.incomes.filter(function (x) { return x.id !== id; });
          else state.expenses = state.expenses.filter(function (x) { return x.id !== id; });
          closeSheet(true);
          renderAll();
          showToast(isIncome ? '已删除这笔收入' : '已删除这笔账目');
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

  /* 麦克风申请一次、整个应用使用期间复用：iPhone 上每次重新调用 getUserMedia 都可能再次弹权限，
     所以第一次点「允许」后保留这条音频流，之后录音 / 重录直接复用它，不再重复申请。离开页面时自动释放。 */
  let sharedMicStream = null;

  function getSharedMicStream() {
    if (sharedMicStream) {
      let alive = false;
      try { alive = sharedMicStream.getTracks().some(function (t) { return t.readyState === 'live'; }); } catch (err) { alive = false; }
      if (alive) return Promise.resolve(sharedMicStream);
      sharedMicStream = null;
    }
    return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      sharedMicStream = stream;
      try {
        stream.getTracks().forEach(function (t) {
          t.addEventListener('ended', function () { if (sharedMicStream === stream) sharedMicStream = null; });
        });
      } catch (err) { /* ignore */ }
      return stream;
    });
  }

  function releaseSharedMicStream() {
    const s = sharedMicStream;
    sharedMicStream = null;
    if (s) { try { s.getTracks().forEach(function (t) { t.stop(); }); } catch (err) { /* ignore */ } }
  }

  window.addEventListener('pagehide', releaseSharedMicStream);
  window.addEventListener('beforeunload', releaseSharedMicStream);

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
      transcript: '',
      autoTranscript: null,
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
          '<p class="rec-live" id="recLiveText" hidden></p>' +
          '<button class="rec-btn" type="button" id="recBtn" aria-label="开始录音"><span class="rec-icon" aria-hidden="true"></span></button>' +
          '<div class="rec-preview" id="recPreview" hidden>' +
            '<audio class="rec-audio" id="recAudio" controls preload="metadata"></audio>' +
            '<div class="rec-actions">' +
              '<button class="quick-chip quick-chip--accent" type="button" id="recTranscribeBtn">' + ICONS.transcribe + '<span>转文字</span></button>' +
              '<button class="quick-chip quick-chip--soft" type="button" id="recDictateBtn">' + ICONS.mic + '<span>重说一遍</span></button>' +
              '<button class="quick-chip" type="button" id="recReplaceBtn">重录</button>' +
              '<button class="quick-chip quick-chip--danger" type="button" id="recDeleteBtn">删除录音</button>' +
            '</div>' +
            '<div class="rec-transcript" id="recTranscript" hidden>' +
              '<p class="rec-transcript-label" id="recTranscriptLabel">转文字结果</p>' +
              '<p class="rec-transcript-text" id="recTranscriptText"></p>' +
              '<p class="rec-transcript-note" id="recTranscriptNote"></p>' +
            '</div>' +
            '<p class="rec-transcribe-msg" id="recTranscribeMsg" hidden></p>' +
          '</div>' +
          '<p class="rec-hint" id="recHint">录好后点「转文字」，像微信语音一样把说的话转成文字并写入这篇日记（外放时请调大音量、保持安静）；转得不准时点「重说一遍」，对着手机说一遍会识别得更准。也可以回放、重录或删除；录音只保存在这台手机上。</p>' +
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
      cleanupExtra: function () { hardStopRecorder(); hardStopSpeech(); }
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
    const recLiveText = overlay.querySelector('#recLiveText');
    const recTranscribeBtn = overlay.querySelector('#recTranscribeBtn');
    const recDictateBtn = overlay.querySelector('#recDictateBtn');
    const recTranscript = overlay.querySelector('#recTranscript');
    const recTranscriptLabel = overlay.querySelector('#recTranscriptLabel');
    const recTranscriptText = overlay.querySelector('#recTranscriptText');
    const recTranscriptNote = overlay.querySelector('#recTranscriptNote');
    const recTranscribeMsg = overlay.querySelector('#recTranscribeMsg');

    /* —— 语音转文字（优先使用浏览器内置语音识别，失败时外放录音再识别一遍） —— */
    const speech = {
      token: 0,
      mode: '',            // 'live' 录音时同步听写 | 'replay' 外放已录好的录音再识别 | 'dictate' 对着手机重说一遍
      wantLive: false,
      replayActive: false,
      converting: false,
      dictating: false,
      fatal: false,
      rec: null,
      doneText: '',
      sessionFinal: '',
      sessionInterim: '',
      error: '',
      msg: '',
      pendingLive: '',     // 最近一次录音时同步听写到的文字，等用户点「转文字」再展示
      restartTimer: null,
      watchdog: null,
      fallbackTimer: null,
      onRecStarted: null,
      playback: null       // 外放录音用的 Web Audio（避开 iOS 上 <audio> 播放后语音识别失灵的问题，还能把音量放大）
    };

    function getSpeechCtor() {
      try { return window.SpeechRecognition || window.webkitSpeechRecognition || null; }
      catch (err) { return null; }
    }

    function joinSpeechParts(parts) {
      let out = '';
      parts.forEach(function (p) {
        const t = String(p || '').replace(/\s+/g, ' ').trim();
        if (!t) return;
        if (!out) { out = t; return; }
        const lastCh = out.charAt(out.length - 1);
        const firstCh = t.charAt(0);
        const needSpace = /[A-Za-z0-9.,!?]/.test(lastCh) && /[A-Za-z0-9]/.test(firstCh);
        out += (needSpace ? ' ' : '') + t;
      });
      return out;
    }

    function speechTextNow() {
      return joinSpeechParts([speech.doneText, speech.sessionFinal, speech.sessionInterim]).slice(0, DIARY_MAX_LEN);
    }

    function foldSessionFinal() {
      // 有的浏览器（如 iOS 上的 WebKit）只给最终结果，有的只来得及给临时结果；结束这一轮时把两者中可用的那段收好
      let piece = speech.sessionFinal;
      if (!piece && speech.sessionInterim) piece = speech.sessionInterim;
      if (piece) speech.doneText = joinSpeechParts([speech.doneText, piece]);
      speech.sessionFinal = '';
      speech.sessionInterim = '';
    }

    function clearSpeechTimers() {
      if (speech.restartTimer) { window.clearTimeout(speech.restartTimer); speech.restartTimer = null; }
      if (speech.watchdog) { window.clearTimeout(speech.watchdog); speech.watchdog = null; }
      if (speech.fallbackTimer) { window.clearTimeout(speech.fallbackTimer); speech.fallbackTimer = null; }
    }

    function detachRecognition(abort) {
      const rec = speech.rec;
      speech.rec = null;
      if (!rec) return;
      try { rec.onresult = null; rec.onerror = null; rec.onend = null; rec.onstart = null; } catch (err) { /* ignore */ }
      try {
        if (abort) { if (typeof rec.abort === 'function') rec.abort(); else rec.stop(); }
      } catch (err) { try { rec.stop(); } catch (e) { /* ignore */ } }
    }

    function cleanupPlayback() {
      const pb = speech.playback;
      speech.playback = null;
      if (!pb) return;
      try { if (pb.source) { pb.source.onended = null; try { pb.source.stop(); } catch (e) { /* already ended */ } } } catch (err) { /* ignore */ }
      try { if (pb.ctx && pb.ctx.state !== 'closed' && typeof pb.ctx.close === 'function') pb.ctx.close(); } catch (err) { /* ignore */ }
    }

    function base64ToArrayBuffer(b64) {
      const bin = atob(String(b64 || ''));
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    }

    function decodeAudioBuffer(ctx, arrayBuffer) {
      return new Promise(function (resolve, reject) {
        let settled = false;
        function ok(buf) { if (!settled) { settled = true; resolve(buf); } }
        function bad(err) { if (!settled) { settled = true; reject(err || new Error('录音解码失败')); } }
        try {
          const p = ctx.decodeAudioData(arrayBuffer, ok, bad);
          if (p && typeof p.then === 'function') p.then(ok, bad);
        } catch (err) { bad(err); }
      });
    }

    /** 用 Web Audio 外放录音（归一化放大 + 压缩器 + 播放模式走扬声器；不用 <audio> 元素，避免 iOS 上语音识别在媒体元素播放后失灵） */
    async function playRecordedForRecognition(token) {
      if (token !== speech.token || !speech.converting) return;
      const audio = normalizeDiaryAudio(sheetDraft && sheetDraft.audio);
      if (!audio) { speech.error = 'play-failed'; finishReplay(token); return; }
      const pb = speech.playback;
      if (pb && pb.ctx && pb.ctx.state !== 'closed') {
        try {
          const buf = await decodeAudioBuffer(pb.ctx, base64ToArrayBuffer(audio.data));
          if (token !== speech.token || !speech.converting) return;
          if (speech.playback !== pb) return;
          // 语音识别开始监听后，系统可能把音频切回「录音」模式（声音从听筒出、很小）；外放前再切回「播放」模式走扬声器
          try { if (navigator.audioSession && 'type' in navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (err) { /* ignore */ }
          if (pb.ctx.state === 'suspended' && typeof pb.ctx.resume === 'function') {
            try { await pb.ctx.resume(); } catch (err) { /* ignore */ }
          }
          const source = pb.ctx.createBufferSource();
          source.buffer = buf;
          let peak = 0;
          for (let ch = 0; ch < buf.numberOfChannels; ch++) {
            const chData = buf.getChannelData(ch);
            for (let i = 0; i < chData.length; i += 16) {
              const v = Math.abs(chData[i]);
              if (v > peak) peak = v;
            }
          }
          // 让外放更清楚：归一化放大（最多 6 倍）+ 压缩器稳住音量 + 高通去掉低频杂音
          let gainValue = 1;
          if (peak > 0.0005) gainValue = Math.max(1, Math.min(6, 0.98 / peak));
          let node = source;
          try {
            const hp = pb.ctx.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.value = 70;
            node.connect(hp);
            node = hp;
          } catch (err) { /* 不支持滤镜就跳过 */ }
          try {
            const comp = pb.ctx.createDynamicsCompressor();
            comp.threshold.value = -22;
            comp.knee.value = 24;
            comp.ratio.value = 4;
            comp.attack.value = 0.004;
            comp.release.value = 0.25;
            node.connect(comp);
            node = comp;
          } catch (err) { /* 不支持压缩器就跳过 */ }
          const gain = pb.ctx.createGain();
          gain.gain.value = gainValue;
          node.connect(gain);
          gain.connect(pb.ctx.destination);
          pb.source = source;
          pb.gain = gain;
          source.onended = function () {
            if (token !== speech.token || !speech.converting) return;
            if (speech.replayActive) {
              speech.replayActive = false;
              stopReplayRecognition(token);
            }
          };
          if (token !== speech.token || !speech.converting || speech.playback !== pb) return;
          source.start(0);
          return;
        } catch (err) {
          console.warn('Web Audio 外放失败，改用播放器外放：', err);
          cleanupPlayback();
          if (token !== speech.token || !speech.converting) return;
        }
      }
      // 兜底：没有 Web Audio 或解码失败时，用 <audio> 元素外放
      if (!speech.playback) {
        try { recAudio.pause(); recAudio.currentTime = 0; recAudio.volume = 1; } catch (err) { /* ignore */ }
        let playResult = null;
        try { playResult = recAudio.play(); } catch (err) { playResult = null; }
        if (playResult && typeof playResult.catch === 'function') {
          playResult.catch(function () {
            if (token !== speech.token || !speech.converting) return;
            speech.error = 'play-failed';
            finishReplay(token);
          });
        }
      }
    }

    function hardStopSpeech() {
      speech.token++;
      speech.wantLive = false;
      speech.replayActive = false;
      speech.converting = false;
      speech.dictating = false;
      speech.mode = '';
      speech.onRecStarted = null;
      clearSpeechTimers();
      detachRecognition(true);
      cleanupPlayback();
      try { recAudio.pause(); } catch (err) { /* ignore */ }
    }

    function transcribeErrorText(code) {
      if (code === 'not-allowed' || code === 'service-not-allowed') return '没有麦克风或语音识别权限。请到 iPhone「设置 → 隐私与安全性」里允许朝夕记使用麦克风和语音识别后再试。';
      if (code === 'network') return '语音转文字需要联网：当前网络连不上系统的语音识别服务，请检查网络后再试，或切到「文字」用键盘上的话筒说。';
      if (code === 'language-not-supported') return '当前浏览器不支持中文语音识别，请用 iPhone 的 Safari 打开朝夕记再试。';
      if (code === 'audio-capture') return '没有检测到可用的麦克风，无法转文字。';
      if (code === 'unsupported') return '当前浏览器不支持语音转文字，请用 iPhone 的 Safari 打开朝夕记再试，或切到「文字」用键盘上的话筒说。';
      if (code === 'play-failed') return '无法外放录音进行转文字，请点一下播放按钮后再试，或切到「文字」输入。';
      if (code === 'timeout') return '转文字超时了，请重试，或切到「文字」用键盘上的话筒说。';
      if (code === 'start-failed') return '语音识别启动失败，请重试。';
      return '没有听清录音里的内容，请靠近手机、调高音量后再试，或改用「文字」输入。';
    }

    function updateLiveText() {
      const text = recState.recording ? speechTextNow() : '';
      if (text) {
        recLiveText.textContent = text;
        recLiveText.hidden = false;
      } else {
        recLiveText.textContent = '';
        recLiveText.hidden = true;
      }
    }

    function updateTranscribeUi() {
      const audio = normalizeDiaryAudio(sheetDraft && sheetDraft.audio);
      const busy = speech.converting || speech.dictating;
      recTranscribeBtn.disabled = !audio || recState.recording || speech.dictating;
      recTranscribeBtn.classList.toggle('is-working', speech.converting);
      const label = recTranscribeBtn.querySelector('span');
      if (label) label.textContent = speech.converting ? '停止转文字' : '转文字';
      recTranscribeBtn.setAttribute('aria-label', speech.converting ? '停止转文字' : '把录音转成文字');
      recDictateBtn.disabled = !audio || recState.recording || speech.converting;
      recDictateBtn.classList.toggle('is-working', speech.dictating);
      const dictateLabel = recDictateBtn.querySelector('span');
      if (dictateLabel) dictateLabel.textContent = speech.dictating ? '停止听写' : '重说一遍';
      recDictateBtn.setAttribute('aria-label', speech.dictating ? '停止听写' : '对着手机重新说一遍，直接转成文字');
      recReplaceBtn.disabled = busy;
      recDeleteBtn.disabled = busy;
      const t = sheetDraft && sheetDraft.transcript;
      if (speech.dictating) {
        recTranscript.hidden = false;
        recTranscriptLabel.textContent = '正在听写（直接对着手机说）';
        recTranscriptText.textContent = speechTextNow() || '请对着手机清楚地说一遍…';
        recTranscriptNote.textContent = '说完点「停止听写」，会用这次说的话替换刚才转出的文字';
      } else if (t) {
        recTranscript.hidden = false;
        recTranscriptLabel.textContent = '转文字结果';
        recTranscriptText.textContent = t;
        recTranscriptNote.textContent = '已写入日记文字，可切到「文字」里修改';
      } else {
        recTranscript.hidden = true;
        recTranscriptLabel.textContent = '转文字结果';
        recTranscriptText.textContent = '';
        recTranscriptNote.textContent = '';
      }
      if (speech.msg) {
        recTranscribeMsg.textContent = speech.msg;
        recTranscribeMsg.hidden = false;
      } else {
        recTranscribeMsg.textContent = '';
        recTranscribeMsg.hidden = true;
      }
    }

    function removeAutoTranscript() {
      const a = sheetDraft && sheetDraft.autoTranscript;
      if (!a) return;
      if (ta.value === a.after) {
        ta.value = a.before;
        updateCount();
        updateBothNote();
      }
      sheetDraft.autoTranscript = null;
    }

    function applyTranscript(rawText) {
      const text = String(rawText || '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim().slice(0, DIARY_MAX_LEN);
      if (!text) return false;
      sheetDraft.transcript = text;
      speech.msg = '';
      const before = ta.value;
      let after = before;
      if (!before.trim()) {
        after = text;
      } else if (before.indexOf(text) === -1) {
        after = before.replace(/\s+$/, '') + '\n' + text;
      }
      if (after !== before) {
        sheetDraft.autoTranscript = { before: before, after: after };
        ta.value = after.slice(0, DIARY_MAX_LEN);
        sheetDraft.dirty = true;
      }
      updateCount();
      updateBothNote();
      updateTranscribeUi();
      return true;
    }

    function resetTranscriptForNewAudio() {
      removeAutoTranscript();
      sheetDraft.transcript = '';
      speech.pendingLive = '';
      speech.msg = '';
      updateTranscribeUi();
    }

    function finishReplay(token, silent) {
      if (token !== speech.token || !speech.converting) return;
      speech.converting = false;
      speech.replayActive = false;
      speech.mode = '';
      speech.onRecStarted = null;
      speech.token++;
      clearSpeechTimers();
      detachRecognition(true);
      cleanupPlayback();
      try { if (navigator.audioSession && navigator.audioSession.type === 'playback') navigator.audioSession.type = 'auto'; } catch (err) { /* ignore */ }
      try { recAudio.pause(); } catch (err) { /* ignore */ }
      try { if (recAudio.currentTime) recAudio.currentTime = 0; } catch (err) { /* ignore */ }
      foldSessionFinal();
      const text = speechTextNow();
      if (text) {
        applyTranscript(text);
      } else if (!silent) {
        speech.msg = transcribeErrorText(speech.error);
      }
      updateTranscribeUi();
      updateRecStatus();
    }

    function spawnRecognition(token, mode) {
      if (token !== speech.token) return;
      const Ctor = getSpeechCtor();
      if (!Ctor) { speech.error = 'unsupported'; return; }
      let rec;
      try { rec = new Ctor(); }
      catch (err) { speech.error = 'start-failed'; return; }
      speech.rec = rec;
      speech.sessionFinal = '';
      speech.sessionInterim = '';
      try {
        rec.lang = 'zh-CN';
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
      } catch (err) { /* 使用默认设置 */ }

      rec.onstart = function () {
        if (token !== speech.token) return;
        if (mode === 'replay' && typeof speech.onRecStarted === 'function') {
          const fn = speech.onRecStarted;
          speech.onRecStarted = null;
          try { fn(); } catch (err) { /* ignore */ }
        }
      };

      rec.onresult = function (ev) {
        if (token !== speech.token) return;
        let finals = '';
        let interim = '';
        try {
          const results = (ev && ev.results) || [];
          for (let i = 0; i < results.length; i++) {
            const r = results[i];
            const txt = r && r[0] ? String(r[0].transcript || '') : '';
            if (r && r.isFinal) finals += txt;
            else interim += txt;
          }
        } catch (err) { return; }
        speech.sessionFinal = finals;
        speech.sessionInterim = interim;
        if (mode === 'live') updateLiveText();
        else if (mode === 'dictate') updateTranscribeUi();
      };

      rec.onerror = function (ev) {
        if (token !== speech.token) return;
        const code = ev && ev.error ? String(ev.error) : 'error';
        if (code === 'no-speech' || code === 'aborted') return; // 会自动触发 onend，按正常流程重启或结束
        speech.error = code;
        if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'language-not-supported' || code === 'audio-capture' || code === 'network') {
          speech.fatal = true;
          if (mode === 'replay' && speech.converting) finishReplay(token);
          else if (mode === 'dictate' && speech.dictating) { speech.dictating = false; finalizeDictation(token); }
        }
      };

      rec.onend = function () {
        if (token !== speech.token) return;
        if (speech.rec === rec) speech.rec = null;
        foldSessionFinal();
        if (mode === 'live') {
          if (speech.wantLive && recState.recording && !speech.fatal) {
            speech.restartTimer = window.setTimeout(function () { spawnRecognition(token, 'live'); }, 200);
          }
        } else if (mode === 'replay') {
          if (speech.replayActive && speech.converting && !speech.fatal) {
            speech.restartTimer = window.setTimeout(function () { spawnRecognition(token, 'replay'); }, 180);
          }
        } else if (mode === 'dictate') {
          if (speech.dictating && !speech.fatal) {
            speech.restartTimer = window.setTimeout(function () { spawnRecognition(token, 'dictate'); }, 180);
          }
        }
      };

      try { rec.start(); }
      catch (err) {
        speech.error = 'start-failed';
        if (speech.rec === rec) speech.rec = null;
        if (mode === 'replay' && speech.converting) finishReplay(token);
      }
    }

    function startLiveSpeech() {
      speech.pendingLive = '';
      speech.doneText = '';
      speech.sessionFinal = '';
      speech.sessionInterim = '';
      speech.error = '';
      speech.fatal = false;
      speech.mode = 'live';
      const Ctor = getSpeechCtor();
      if (!Ctor) { speech.wantLive = false; speech.error = 'unsupported'; return; }
      speech.wantLive = true;
      const token = ++speech.token;
      spawnRecognition(token, 'live');
    }

    function stopLiveSpeech() {
      speech.wantLive = false;
      if (speech.restartTimer) { window.clearTimeout(speech.restartTimer); speech.restartTimer = null; }
      const rec = speech.rec;
      if (!rec || speech.fatal) {
        speech.token++;
        detachRecognition(true);
        foldSessionFinal();
        return Promise.resolve(speechTextNow());
      }
      return new Promise(function (resolve) {
        let settled = false;
        function done() {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          foldSessionFinal();
          speech.token++;
          detachRecognition(true);
          resolve(speechTextNow());
        }
        const timer = window.setTimeout(done, 800);
        const prevOnEnd = rec.onend;
        rec.onend = function (ev) {
          try { if (typeof prevOnEnd === 'function') prevOnEnd(ev); } catch (err) { /* ignore */ }
          done();
        };
        try { rec.stop(); } catch (err) { done(); }
      });
    }

    function stopReplayRecognition(token) {
      const rec = speech.rec;
      if (!rec || speech.fatal) { finishReplay(token); return; }
      let settled = false;
      function done() {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (token === speech.token) finishReplay(token);
      }
      const timer = window.setTimeout(done, 700);
      const prevOnEnd = rec.onend;
      rec.onend = function (ev) {
        try { if (typeof prevOnEnd === 'function') prevOnEnd(ev); } catch (err) { /* ignore */ }
        done();
      };
      try { rec.stop(); } catch (err) { done(); }
    }

    /* —— 「重说一遍」：不用外放，直接对着手机说，让系统语音识别听麦克风，准确度更高 —— */

    function startDictation() {
      if (recState.recording || speech.converting || speech.dictating) return;
      clearErrors();
      speech.msg = '';
      const Ctor = getSpeechCtor();
      if (!Ctor) {
        speech.msg = transcribeErrorText('unsupported');
        updateTranscribeUi();
        return;
      }
      // 让出录音用的麦克风流，语音识别需要独占麦克风；下次录音时会自动重新获取
      releaseSharedMicStream();
      const token = ++speech.token;
      clearSpeechTimers();
      speech.mode = 'dictate';
      speech.dictating = true;
      speech.fatal = false;
      speech.error = '';
      speech.doneText = '';
      speech.sessionFinal = '';
      speech.sessionInterim = '';
      updateTranscribeUi();
      updateRecStatus();
      spawnRecognition(token, 'dictate');
      speech.watchdog = window.setTimeout(function () {
        if (token === speech.token && speech.dictating) stopDictation();
      }, 60000);
    }

    function finalizeDictation(token) {
      if (token !== speech.token) return;
      speech.dictating = false;
      speech.mode = '';
      speech.onRecStarted = null;
      speech.token++;
      clearSpeechTimers();
      detachRecognition(true);
      cleanupPlayback();
      foldSessionFinal();
      const text = speechTextNow();
      // 替换掉之前（外放）转出的文字：先撤回自动写入的旧文字，再写入这次听写的结果
      removeAutoTranscript();
      sheetDraft.transcript = '';
      if (text) {
        applyTranscript(text);
      } else {
        speech.msg = transcribeErrorText(speech.error || '');
      }
      updateTranscribeUi();
      updateRecStatus();
    }

    function stopDictation() {
      if (!speech.dictating) return;
      const token = speech.token;
      speech.dictating = false;
      if (speech.restartTimer) { window.clearTimeout(speech.restartTimer); speech.restartTimer = null; }
      const rec = speech.rec;
      if (!rec || speech.fatal) { finalizeDictation(token); return; }
      let settled = false;
      function done() {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (token === speech.token) finalizeDictation(token);
      }
      const timer = window.setTimeout(done, 800);
      const prevOnEnd = rec.onend;
      rec.onend = function (ev) {
        try { if (typeof prevOnEnd === 'function') prevOnEnd(ev); } catch (err) { /* ignore */ }
        done();
      };
      try { rec.stop(); } catch (err) { done(); }
    }

    function startReplayTranscription() {
      const audio = normalizeDiaryAudio(sheetDraft.audio);
      if (!audio || speech.converting || speech.dictating) return;
      speech.msg = '';
      const Ctor = getSpeechCtor();
      if (!Ctor) {
        speech.msg = transcribeErrorText('unsupported');
        updateTranscribeUi();
        return;
      }
      const token = ++speech.token;
      clearSpeechTimers();
      speech.mode = 'replay';
      speech.converting = true;
      speech.replayActive = true;
      speech.fatal = false;
      speech.error = '';
      speech.doneText = '';
      speech.sessionFinal = '';
      speech.sessionInterim = '';
      speech.onRecStarted = null;
      cleanupPlayback();
      // 在点击事件里同步创建并唤醒 AudioContext（iOS 要求用户手势内启动音频），并切到播放模式（不受静音开关影响）
      try { if (navigator.audioSession && 'type' in navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (err) { /* ignore */ }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        try {
          const ctx = new Ctx();
          speech.playback = { ctx: ctx, source: null, gain: null };
          if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
            const r = ctx.resume();
            if (r && typeof r.catch === 'function') r.catch(function () { /* ignore */ });
          }
        } catch (err) { speech.playback = null; }
      }
      // iPhone 上麦克风同一时间只能给一个功能用：外放转文字前先释放录音用的音频流，让语音识别能独占麦克风
      if (IS_IOS) releaseSharedMicStream();
      updateTranscribeUi();
      updateRecStatus();
      // 等语音识别准备开始监听后再外放录音（避免漏掉开头几个字）；识别迟迟没开始也在 0.7 秒后外放
      let playbackStarted = false;
      const beginPlayback = function () {
        if (playbackStarted || token !== speech.token || !speech.converting) return;
        playbackStarted = true;
        playRecordedForRecognition(token);
      };
      speech.onRecStarted = beginPlayback;
      spawnRecognition(token, 'replay');
      if (!speech.converting || token !== speech.token) return;
      speech.fallbackTimer = window.setTimeout(beginPlayback, 700);
      const secs = Math.max(1, Number(audio.duration) || 1);
      speech.watchdog = window.setTimeout(function () {
        if (token !== speech.token || !speech.converting) return;
        if (!speech.error) speech.error = 'timeout';
        finishReplay(token);
      }, secs * 1000 + 20000);
    }

    function cancelReplayTranscription() {
      const token = speech.token;
      speech.replayActive = false;
      speech.error = '';
      finishReplay(token, true);
      if (!sheetDraft.transcript) {
        speech.msg = '已停止转文字。';
        updateTranscribeUi();
      }
    }

    recAudio.addEventListener('ended', function () {
      if (!speech.converting || speech.mode !== 'replay' || !speech.replayActive) return;
      speech.replayActive = false;
      stopReplayRecognition(speech.token);
    });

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
      if (speech.converting) cancelReplayTranscription();
      if (speech.dictating) stopDictation();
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

    function updateRecStatus() {
      const audio = normalizeDiaryAudio(sheetDraft && sheetDraft.audio);
      if (recState.recording) {
        recStatus.textContent = '正在录音… 再次点按钮停止（最长 5 分钟）';
      } else if (speech.dictating) {
        recStatus.textContent = '正在听你说话… 请对着手机清楚地说，说完点「停止听写」';
      } else if (audio) {
        recStatus.textContent = speech.converting
          ? ('正在转文字…正在外放录音（约 ' + formatDuration(audio.duration) + '），请调高音量并保持安静')
          : ('录音已录好 · 时长 ' + formatDuration(audio.duration));
      } else {
        recStatus.textContent = '点下面的按钮开始录音';
      }
    }

    function updateRecUi() {
      const audio = normalizeDiaryAudio(sheetDraft.audio);
      if (recState.recording) {
        audioPane.classList.add('is-recording');
        recBtn.classList.add('is-recording');
        recBtn.setAttribute('aria-label', '停止录音');
        recBtn.hidden = false;
        recPreview.hidden = true;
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
      } else {
        audioPane.classList.remove('is-recording');
        recBtn.classList.remove('is-recording');
        recBtn.setAttribute('aria-label', '开始录音');
        recBtn.hidden = false;
        recPreview.hidden = true;
        recTimer.textContent = '00:00';
        if (recAudio.getAttribute('src')) {
          try { recAudio.pause(); recAudio.removeAttribute('src'); recAudio.load(); } catch (err) { /* ignore */ }
        }
      }
      updateRecStatus();
      updateLiveText();
      updateTranscribeUi();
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
      recState.stream = null;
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
      // 只在桌面 / 安卓上尝试「录音时同步听写」；iPhone 的 Safari 同一时间只能让一个功能占用麦克风，
      // 同时开语音识别会把录音弄得断断续续、声音发糊，所以 iPhone 上只干净地录音，点「转文字」时再外放识别。
      if (!IS_IOS) {
        startLiveSpeech();
      } else {
        speech.wantLive = false;
      }
      const token = ++recState.token;
      let stream;
      try {
        // 麦克风权限只申请一次：第一次点「允许」后复用这条音频流，后续录音 / 重录不再弹权限
        stream = await getSharedMicStream();
      } catch (err) {
        if (speech.wantLive || speech.rec) stopLiveSpeech();
        if (token === recState.token) showError(friendlyMicError(err));
        return;
      }
      if (token !== recState.token || !activeSheet || activeSheet.type !== 'diary' || activeSheet.closing || sheetDraft.mode !== 'audio') {
        releaseSharedMicStream();
        if (speech.wantLive || speech.rec) stopLiveSpeech();
        return;
      }
      let recorder;
      const preferred = pickRecorderMime();
      // 尽量用较高码率录音，回放/外放转文字时声音更清楚（浏览器不支持这个参数时自动退回默认）
      const bitrate = 192000;
      try {
        recorder = preferred
          ? new window.MediaRecorder(stream, { mimeType: preferred, audioBitsPerSecond: bitrate })
          : new window.MediaRecorder(stream, { audioBitsPerSecond: bitrate });
      } catch (err) {
        try {
          recorder = preferred ? new window.MediaRecorder(stream, { mimeType: preferred }) : new window.MediaRecorder(stream);
        } catch (err2) {
          try { recorder = new window.MediaRecorder(stream); }
          catch (err3) {
            releaseSharedMicStream();
            if (speech.wantLive || speech.rec) stopLiveSpeech();
            showError('无法开始录音，请改用「文字」模式。');
            return;
          }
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
        releaseSharedMicStream();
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
      // 结束同步听写并等它把最后几个字吐出来（最多 0.8 秒）
      const livePromise = stopLiveSpeech();
      return new Promise(function (resolve) {
        let done = false;
        async function finalize() {
          if (done) return;
          done = true;
          // 不关闭麦克风音频流：保留给下一次录音复用，避免每次录音都重新弹出权限申请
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
            const liveText = await livePromise;
            if (token !== recState.token || !activeSheet || activeSheet.type !== 'diary' || activeSheet.closing) { resolve(); return; }
            resetTranscriptForNewAudio();
            sheetDraft.audio = { mime: mime, data: data, duration: duration };
            speech.pendingLive = liveText || '';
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
      if (sheetDraft.autoTranscript) sheetDraft.autoTranscript = null;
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
    recTranscribeBtn.addEventListener('click', function () {
      if (recState.recording || !sheetDraft || speech.dictating) return;
      if (!normalizeDiaryAudio(sheetDraft.audio)) return;
      if (speech.converting) { cancelReplayTranscription(); return; }
      clearErrors();
      if (sheetDraft.transcript) {
        speech.msg = '这段录音已经转成文字了，可在下方查看，或切到「文字」里修改；如果转得不准，点「重说一遍」对着手机说，识别会更准。';
        updateTranscribeUi();
        return;
      }
      if (speech.pendingLive) {
        const live = speech.pendingLive;
        speech.pendingLive = '';
        applyTranscript(live);
        return;
      }
      startReplayTranscription();
    });
    recDictateBtn.addEventListener('click', function () {
      if (recState.recording || !sheetDraft || speech.converting) return;
      if (!normalizeDiaryAudio(sheetDraft.audio)) return;
      if (speech.dictating) { stopDictation(); return; }
      startDictation();
    });
    recReplaceBtn.addEventListener('click', function () {
      if (recState.recording) return;
      openDialog({
        title: '重新录一段？',
        message: '现有的这段录音会被新录音替换（保存日记后才生效）。',
        confirmLabel: '重新录',
        cancelLabel: '取消',
        onConfirm: function () {
          resetTranscriptForNewAudio();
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
          resetTranscriptForNewAudio();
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
  const OCR_CACHE_NAME = 'zhixi-v9'; // 必须与 sw.js 的 CACHE_VERSION 保持一致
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
      // 用「稀疏文本」模式（PSM 11）：账单截图文字分散、金额大号居中，默认的整页版面分析会把大号金额整行漏掉，
      // 稀疏文本模式在微信/支付宝/支付成功页上都能完整识别到金额行
      try { await worker.setParameters({ tessedit_pageseg_mode: '11' }); } catch (err) { console.warn('设置 OCR 模式失败：', err); }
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

  /** 按当前浏览器的 CPU 能力挑出 Tesseract 实际会用到的识别核心（另外两个核心不用下载，省约 8MB） */
  function detectOcrCoreFile() {
    try {
      const relaxed = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]));
      if (relaxed) return 'core/tesseract-core-relaxedsimd-lstm.wasm.js';
      const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
      if (simd) return 'core/tesseract-core-simd-lstm.wasm.js';
    } catch (err) { /* 退回通用版 */ }
    return 'core/tesseract-core-lstm.wasm.js';
  }

  /**
   * 自己把识别组件（脚本 + 语言包 + 一个核心，共约 9MB）逐个下载并写入离线缓存：
   * 有进度、每个文件 40 秒超时并自动重试，网络差时不会一直卡在 0%；成功下载一次后断网也能识别。
   */
  async function preloadOcrAssets(token, onProgress) {
    const base = new URL(OCR_VENDOR_BASE, document.baseURI).href;
    const files = ['tesseract.min.js', 'worker.min.js', detectOcrCoreFile(), 'lang/chi_sim.traineddata.gz', 'lang/eng.traineddata.gz'];
    const urls = files.map(function (f) { return base + f; });
    let cache = null;
    if ('caches' in window) {
      try { cache = await caches.open(OCR_CACHE_NAME); } catch (err) { cache = null; }
    }
    let done = 0;
    for (let i = 0; i < urls.length; i++) {
      if (!isActiveShot(token)) return false;
      const url = urls[i];
      let have = false;
      if (cache) {
        try { have = !!(await cache.match(url, { ignoreSearch: true })); } catch (err) { have = false; }
      }
      if (!have) {
        let lastErr = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          if (!isActiveShot(token)) return false;
          try {
            const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = ctrl ? window.setTimeout(function () { try { ctrl.abort(); } catch (e) { /* ignore */ } }, 40000) : null;
            let resp;
            try { resp = await fetch(url, ctrl ? { signal: ctrl.signal, cache: 'no-store' } : {}); }
            finally { if (timer) window.clearTimeout(timer); }
            if (!resp || !resp.ok) throw new Error('HTTP ' + (resp ? resp.status : 'error'));
            // 读完整个文件再写缓存：下载到一半断网也能发现，不会把残缺文件当成下载成功
            const buf = await resp.arrayBuffer();
            if (!buf || buf.byteLength < 100) throw new Error('内容不完整');
            if (cache) {
              const headers = {};
              try { const ct = resp.headers.get('Content-Type'); if (ct) headers['Content-Type'] = ct; } catch (e) { /* ignore */ }
              await cache.put(url, new Response(buf, { status: 200, headers: headers }));
            }
            lastErr = null;
            break;
          } catch (err) {
            lastErr = err;
            await new Promise(function (r) { window.setTimeout(r, 900 * (attempt + 1)); });
          }
        }
        if (lastErr) {
          const e = new Error('识别组件下载失败：' + (lastErr.message || lastErr));
          e.ocrDownload = true;
          throw e;
        }
      }
      done++;
      if (typeof onProgress === 'function') onProgress(done, urls.length, files[i]);
    }
    return true;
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
        '<input type="file" id="shotFile" class="shot-file" accept="image/*" multiple aria-label="选择付款截图，可多选">' +
        '<div class="shot-stage" id="shotStageIdle">' +
          '<label class="shot-pick" for="shotFile">' +
            '<span class="shot-pick-icon" aria-hidden="true">' + ICONS.image + '</span>' +
            '<span class="shot-pick-title">选择付款截图</span>' +
            '<span class="shot-pick-sub">可同时选择多张，逐张识别后一起核对保存；支持微信、支付宝、银行 App 的「账单详情」或「支付成功」页面截图</span>' +
            '<span class="shot-pick-btn" aria-hidden="true">从相册选择（可多选）</span>' +
          '</label>' +
        '</div>' +
        '<div class="shot-stage" id="shotStageBusy" hidden>' +
          '<div class="shot-preview-wrap"><img id="shotPreview" class="shot-preview" alt="付款截图预览"></div>' +
          '<div class="shot-progress-box">' +
            '<div class="shot-progress-row"><span class="shot-spinner" aria-hidden="true"></span><span id="shotStatus">正在准备…</span></div>' +
            '<div class="shot-bar-track"><div class="shot-bar" id="shotBar"></div></div>' +
            '<p class="shot-hint">首次使用需要联网下载一次识别组件（约 9MB，按当前设备只下需要的部分），之后断网也能识别。</p>' +
          '</div>' +
        '</div>' +
        '<div class="shot-stage" id="shotStageError" hidden>' +
          '<div class="shot-error-icon" aria-hidden="true">' + ICONS.alertTriangle + '</div>' +
          '<p class="shot-error-title" id="shotErrorTitle">识别失败</p>' +
          '<p class="shot-error-text" id="shotErrorText"></p>' +
          '<label class="btn btn-primary btn-block" for="shotFile">重新选择截图</label>' +
        '</div>' +
        '<div class="shot-tips">' +
          '<p>' + ICONS.sparkle + '<span>截图越清晰、只截「账单详情」或「支付成功」页面，识别越准确；多张一起选时会逐张识别，再统一核对保存；识别后还可以修改。</span></p>' +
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
      const files = input.files ? Array.from(input.files) : [];
      input.value = '';
      if (!files.length) return;
      if (files.length === 1) handleScreenshotFile(files[0]);
      else handleScreenshotFiles(files);
    });
    // 从首页点「截图记账」时，直接在本次点击事件里打开系统相册（少点一次「从相册选择」）；
    // 如果系统拦截了自动弹出，面板仍会显示「从相册选择」按钮可以手动点。
    if (options.autoPick) {
      try { input.click(); } catch (err) { /* ignore */ }
    }
  }

  const SHOT_BATCH_MAX = 20;

  function shotFileError(file) {
    if (!file) return { title: '没有选择图片', text: '请选择一张付款截图（PNG / JPG 图片）。' };
    if (file.size > 25 * 1024 * 1024) return { title: '图片太大', text: '请选择 25MB 以内的付款截图。' };
    const typeOk = /^image\//i.test(file.type || '') || /\.(png|jpe?g|webp|bmp|heic|heif)$/i.test(file.name || '');
    if (!typeOk) return { title: '不是图片文件', text: '请选择付款截图（PNG / JPG 图片）。' };
    return null;
  }

  function showShotRecognitionError() {
    const offline = (typeof navigator.onLine === 'boolean' && !navigator.onLine);
    showShotError('识别失败', offline
      ? '识别组件还没有在这台设备上加载过，需要先联网一次（约 9MB）。联网后再试，之后断网也能识别。'
      : '没能完成这次识别，请重新选择截图再试；如果一直失败，可以改用「记一笔」。');
  }

  function showOcrDownloadError() {
    const offline = (typeof navigator.onLine === 'boolean' && !navigator.onLine);
    showShotError(offline ? '识别组件还没下载过' : '识别组件下载失败', offline
      ? '识别组件还没有在这台设备上下载过，需要先联网一次（约 9MB）。联网后再点「截图记账」试一次，下载成功后断网也能识别。'
      : '第一次使用需要联网下载约 9MB 的识别组件，刚才没有下载成功。请确认网络畅通（或用 Wi-Fi）后再点「截图记账」重试；下载成功一次后，之后断网也能识别。');
  }

  /** 识别单张截图，返回 parseReceiptText 的结果；onProgress(文字, 百分比 0~100) 用于刷新进度条 */
  async function recognizeScreenshot(file, token, onProgress) {
    if (shotDraft.previewUrl) URL.revokeObjectURL(shotDraft.previewUrl);
    shotDraft.previewUrl = URL.createObjectURL(file);
    const preview = activeSheet.overlay.querySelector('#shotPreview');
    if (preview) preview.src = shotDraft.previewUrl;
    showShotStage('busy');
    onProgress('正在准备图片…', 4);

    const loaded = await loadImageFromFile(file);
    let canvas;
    try { canvas = prepareOcrCanvas(loaded.img); }
    finally { URL.revokeObjectURL(loaded.url); }
    if (!isActiveShot(token)) return null;

    onProgress('正在准备识别组件…', 6);
    try {
      await preloadOcrAssets(token, function (done, total) {
        if (!isActiveShot(token)) return;
        onProgress('正在下载识别组件 ' + done + ' / ' + total + '（首次使用需联网一次）', 6 + Math.round((done / total) * 16));
      });
    } catch (err) {
      ocrProgressHandler = null;
      throw err;
    }
    if (!isActiveShot(token)) return null;
    onProgress('正在加载识别组件…', 22);
    ocrProgressHandler = function (m) {
      if (!isActiveShot(token)) return;
      const p = Math.max(0, Math.min(1, Number(m && m.progress) || 0));
      const st = String((m && m.status) || '');
      if (/recognizing text/i.test(st)) {
        onProgress('正在识别截图中的文字… ' + Math.round(p * 100) + '%', 30 + p * 65);
      } else if (/loading|initializing/i.test(st)) {
        onProgress('正在加载识别组件… ' + Math.round(p * 100) + '%', Math.min(29, 22 + p * 7));
      }
    };

    const worker = await getOcrWorker();
    if (!isActiveShot(token)) return null;
    onProgress('正在识别截图中的文字…', 30);
    async function recognizeWithMode(psm) {
      try { await worker.setParameters({ tessedit_pageseg_mode: psm }); } catch (err) { /* ignore */ }
      const result = await worker.recognize(canvas);
      return (result && result.data && result.data.text) || '';
    }

    const rawText = await recognizeWithMode('11');
    if (!isActiveShot(token)) { ocrProgressHandler = null; return null; }
    let parsed = window.ZhixiOcr.parseReceiptText(rawText, new Date());

    // 稀疏文本模式仍没识别到金额时，再换两种版面模式补识别一次（有些版式的账单只有某一种模式能读到金额行）
    if (parsed.amountCents == null) {
      for (let i = 0; i < 2; i++) {
        const psm = i === 0 ? '6' : '4';
        onProgress('正在再次识别截图中的文字… ' + (i + 1) + ' / 2', 45 + i * 15);
        let more = '';
        try { more = await recognizeWithMode(psm); } catch (err) { console.warn('补充识别失败（PSM ' + psm + '）：', err); continue; }
        if (!isActiveShot(token)) { ocrProgressHandler = null; return null; }
        if (!more.trim()) continue;
        const alone = window.ZhixiOcr.parseReceiptText(more, new Date());
        const merged = window.ZhixiOcr.parseReceiptText(rawText + '\n' + more, new Date());
        const cand = alone.amountCents != null ? alone : (merged.amountCents != null ? merged : null);
        if (cand) {
          // 这次识别没给出像样的用途时，用第一次识别到的用途（如商品名）兜底
          const poorPurpose = !cand.purpose || cand.purpose === '其他消费' || /^[a-zA-Z0-9=+/._()-]{1,6}$/.test(cand.purpose);
          if (poorPurpose && parsed.purpose && parsed.purpose !== '其他消费' && parsed.purposeSource !== 'none') {
            cand.purpose = parsed.purpose;
            cand.category = parsed.category;
          }
          parsed = cand;
          break;
        }
      }
      try { await worker.setParameters({ tessedit_pageseg_mode: '11' }); } catch (err) { /* ignore */ }
    }
    ocrProgressHandler = null;
    if (!isActiveShot(token)) return null;
    warmOcrOfflineCache();
    return parsed;
  }

  async function handleScreenshotFile(file) {
    if (!activeSheet || activeSheet.type !== 'shot' || !shotDraft || shotDraft.busy) return;
    const bad = shotFileError(file);
    if (bad) {
      showShotError(bad.title, bad.text);
      return;
    }

    shotDraft.busy = true;
    const token = ++shotDraft.token;
    try {
      const parsed = await recognizeScreenshot(file, token, setShotStatus);
      if (!isActiveShot(token)) return;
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
      if (err && err.ocrDownload) showOcrDownloadError();
      else showShotRecognitionError();
    }
  }

  /** 多张截图：逐张识别，全部完成后打开批量核对面板 */
  async function handleScreenshotFiles(files) {
    if (!activeSheet || activeSheet.type !== 'shot' || !shotDraft || shotDraft.busy) return;
    const valid = [];
    let skipped = 0;
    files.forEach(function (f) { if (shotFileError(f)) skipped++; else valid.push(f); });
    if (!valid.length) {
      const firstBad = shotFileError(files[0]);
      showShotError(firstBad ? firstBad.title : '无法读取图片', firstBad ? firstBad.text : '请选择付款截图（PNG / JPG 图片，25MB 以内）。');
      return;
    }
    if (valid.length > SHOT_BATCH_MAX) {
      showShotError('一次选太多了', '一次最多同时识别 ' + SHOT_BATCH_MAX + ' 张截图，请分几次选择。');
      return;
    }

    shotDraft.busy = true;
    const token = ++shotDraft.token;
    const entries = [];
    try {
      for (let i = 0; i < valid.length; i++) {
        const file = valid[i];
        const label = '第 ' + (i + 1) + ' / ' + valid.length + ' 张：';
        let parsed = null;
        let failed = false;
        try {
          parsed = await recognizeScreenshot(file, token, function (text, pct) {
            const share = Math.max(0, Math.min(1, Number(pct) / 100));
            setShotStatus(label + text, Math.round(((i + share) / valid.length) * 100));
          });
        } catch (err) {
          if (!isActiveShot(token)) return;
          ocrProgressHandler = null;
          // 识别组件没下载成功 / 连第一张都识别不了：直接提示错误
          if ((err && err.ocrDownload) || (i === 0 && !entries.length)) throw err;
          failed = true;
          console.warn('截图识别失败（第 ' + (i + 1) + ' 张）：', err);
        }
        if (!isActiveShot(token)) return;
        entries.push(buildBatchEntry(file, failed ? null : parsed));
      }
      if (!entries.length) return;
      shotDraft.busy = false;
      const opts = { skipped: skipped };
      closeSheet(true, function () { openBatchExpenseSheet(entries, opts); });
    } catch (err) {
      ocrProgressHandler = null;
      if (!isActiveShot(token)) return;
      entries.forEach(function (en) { try { if (en.previewUrl) URL.revokeObjectURL(en.previewUrl); } catch (e2) { /* ignore */ } });
      shotDraft.busy = false;
      console.warn('截图识别失败：', err);
      if (err && err.ocrDownload) showOcrDownloadError();
      else showShotRecognitionError();
    }
  }

  /* ---------- 批量核对面板（一次识别多张截图后统一确认） ---------- */

  function buildBatchEntry(file, parsed) {
    const prefill = parsed
      ? buildOcrPrefill(parsed)
      : { amountCents: null, purpose: '', category: '', noteKind: 'warn', note: '' };
    const cat = CATEGORY_LABELS[prefill.category] ? prefill.category : '';
    let status = 'ok';
    if (!parsed) status = 'failed';
    else if (prefill.amountCents == null) status = 'no-amount';
    return {
      previewUrl: URL.createObjectURL(file),
      amount: prefill.amountCents != null ? L.formatCentsForInput(prefill.amountCents) : '',
      recognizedCents: prefill.amountCents != null ? prefill.amountCents : null,
      purpose: prefill.purpose || '',
      category: cat,
      date: parsed && parsed.date ? parsed.date : state.today,
      status: status
    };
  }

  function batchBadgeHTML(entry) {
    if (entry.status === 'ok') {
      return '<span class="batch-badge is-ok">' + ICONS.checkCircle + '<span>已识别 ¥' + L.formatNumber(entry.recognizedCents) + '</span></span>';
    }
    if (entry.status === 'failed') {
      return '<span class="batch-badge is-warn">' + ICONS.alertTriangle + '<span>识别失败，请手动填写</span></span>';
    }
    return '<span class="batch-badge is-warn">' + ICONS.alertTriangle + '<span>未识别出金额，请补充</span></span>';
  }

  function batchItemsHTML(entries) {
    return entries.map(function (entry, i) {
      const catOptions = (entry.category ? '' : '<option value="" selected>请选择</option>') +
        CATEGORIES.map(function (c) {
          return '<option value="' + c.key + '"' + (entry.category === c.key ? ' selected' : '') + '>' + c.label + '</option>';
        }).join('');
      return '<article class="batch-item" data-index="' + i + '">' +
        '<div class="batch-item-head">' +
          '<img class="batch-thumb" src="' + entry.previewUrl + '" alt="第 ' + (i + 1) + ' 张截图">' +
          '<div class="batch-item-info"><span class="batch-item-name">第 ' + (i + 1) + ' 张</span>' + batchBadgeHTML(entry) + '</div>' +
          '<button class="batch-remove" type="button" data-batch-remove="' + i + '" aria-label="移除第 ' + (i + 1) + ' 张">' + ICONS.trash + '</button>' +
        '</div>' +
        '<div class="batch-amount-row">' +
          '<label class="batch-label" for="batchAmount' + i + '">金额</label>' +
          '<div class="amount-box batch-amount-box"><span class="amount-yen" aria-hidden="true">¥</span><input class="amount-input batch-amount" id="batchAmount' + i + '" data-field="amount" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" maxlength="11" placeholder="0.00" value="' + escapeHtml(entry.amount) + '"></div>' +
        '</div>' +
        '<div class="batch-grid">' +
          '<div class="batch-cell batch-cell--wide"><label class="batch-label" for="batchPurpose' + i + '">用途</label><input class="text-input batch-input" id="batchPurpose' + i + '" data-field="purpose" type="text" autocomplete="off" enterkeyhint="done" maxlength="' + PURPOSE_MAX_LEN + '" placeholder="比如：午饭、房租、燃气费" value="' + escapeHtml(entry.purpose) + '"></div>' +
          '<div class="batch-cell"><label class="batch-label" for="batchCat' + i + '">分类</label><div class="select-field"><select class="batch-select" id="batchCat' + i + '" data-field="category">' + catOptions + '</select></div></div>' +
          '<div class="batch-cell"><label class="batch-label" for="batchDate' + i + '">日期</label><div class="native-field batch-date"><input class="date-input" id="batchDate' + i + '" data-field="date" type="date" value="' + entry.date + '"></div></div>' +
        '</div>' +
        '<p class="field-error batch-error" data-error hidden></p>' +
      '</article>';
    }).join('');
  }

  function batchExpenseSheetHTML(entries, opts) {
    const n = entries.length;
    const skippedNote = opts && opts.skipped
      ? '<p class="batch-skipped">已跳过 ' + opts.skipped + ' 张无法读取或超过 25MB 的图片，其余 ' + n + ' 张已识别。</p>'
      : '';
    return '<section class="sheet sheet--tall sheet--batch" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-grip" aria-hidden="true"></div>' +
      '<div class="sheet-head">' +
        '<div><h2 class="sheet-title" id="sheetTitle">截图记账 · 共 ' + n + ' 张</h2><p class="sheet-sub" id="batchSub">已从 ' + n + ' 张截图识别，请核对后一起保存</p></div>' +
        '<button class="sheet-close" type="button" data-action="sheet-close" aria-label="关闭">' + ICONS.close + '</button>' +
      '</div>' +
      '<form id="batchForm" novalidate autocomplete="off">' +
        '<div class="sheet-body">' +
          skippedNote +
          '<div class="batch-list" id="batchList">' + batchItemsHTML(entries) + '</div>' +
          '<p class="batch-tip">' + ICONS.lock + '<span>图片只在这台设备上识别，不会上传到任何服务器，也不会保存原图。</span></p>' +
        '</div>' +
        '<div class="sheet-foot">' +
          '<button class="btn btn-outline" type="button" data-action="sheet-close">取消</button>' +
          '<button class="btn btn-primary" type="submit" id="saveBatchBtn">全部保存（' + n + ' 笔）</button>' +
        '</div>' +
      '</form>' +
    '</section>';
  }

  function clearBatchCardError(card) {
    if (!card) return;
    card.classList.remove('has-error');
    const err = card.querySelector('[data-error]');
    if (err) { err.hidden = true; err.textContent = ''; }
  }

  function syncBatchEntriesFromDom(overlay) {
    const cards = Array.from(overlay.querySelectorAll('.batch-item'));
    const next = [];
    cards.forEach(function (card) {
      const entry = sheetDraft.entries[Number(card.dataset.index)];
      if (!entry) return;
      const amountEl = card.querySelector('[data-field="amount"]');
      const purposeEl = card.querySelector('[data-field="purpose"]');
      const catEl = card.querySelector('[data-field="category"]');
      const dateEl = card.querySelector('[data-field="date"]');
      if (amountEl) entry.amount = amountEl.value;
      if (purposeEl) entry.purpose = purposeEl.value;
      if (catEl) entry.category = catEl.value;
      if (dateEl) entry.date = dateEl.value;
      next.push(entry);
    });
    sheetDraft.entries = next;
  }

  function refreshBatchChrome(overlay) {
    const n = sheetDraft.entries.length;
    const title = overlay.querySelector('#sheetTitle');
    if (title) title.textContent = '截图记账 · 共 ' + n + ' 张';
    const sub = overlay.querySelector('#batchSub');
    if (sub) sub.textContent = '已从 ' + n + ' 张截图识别，请核对后一起保存';
    const saveBtn = overlay.querySelector('#saveBatchBtn');
    if (saveBtn) saveBtn.textContent = '全部保存（' + n + ' 笔）';
  }

  function removeBatchItem(index) {
    if (!activeSheet || activeSheet.type !== 'batch' || !sheetDraft) return;
    const overlay = activeSheet.overlay;
    syncBatchEntriesFromDom(overlay);
    if (sheetDraft.entries.length <= 1) {
      showToast('至少保留一张截图；不想保存可以直接点「取消」关闭');
      return;
    }
    const removed = sheetDraft.entries.splice(index, 1)[0];
    if (removed && removed.previewUrl) {
      try { URL.revokeObjectURL(removed.previewUrl); } catch (err) { /* ignore */ }
      removed.previewUrl = '';
    }
    sheetDraft.dirty = true;
    const listEl = overlay.querySelector('#batchList');
    if (listEl) listEl.innerHTML = batchItemsHTML(sheetDraft.entries);
    refreshBatchChrome(overlay);
  }

  function openBatchExpenseSheet(entries, opts) {
    if (activeSheet || !entries || !entries.length) return;
    lastFocusedBeforeSheet = document.activeElement;
    opts = opts || {};
    sheetDraft = {
      type: 'batch',
      dirty: false,
      entries: entries,
      origin: { mode: state.ledgerMode, date: state.ledgerDate }
    };
    const overlay = createSheet(batchExpenseSheetHTML(entries, opts), {
      type: 'batch',
      cleanupExtra: function () {
        entries.forEach(function (en) {
          if (en.previewUrl) {
            try { URL.revokeObjectURL(en.previewUrl); } catch (err) { /* ignore */ }
            en.previewUrl = '';
          }
        });
      }
    });
    const form = overlay.querySelector('#batchForm');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      saveBatchFromForm();
    });
    overlay.addEventListener('input', function (ev) {
      const t = ev.target;
      if (!t || !t.dataset || !t.dataset.field || !sheetDraft) return;
      sheetDraft.dirty = true;
      if (t.dataset.field === 'amount') {
        const cleaned = sanitizeAmountTyping(t.value);
        if (cleaned !== t.value) {
          t.value = cleaned;
          try { t.setSelectionRange(cleaned.length, cleaned.length); } catch (err) { /* ignore */ }
        }
      }
      clearBatchCardError(t.closest ? t.closest('.batch-item') : null);
    });
    overlay.addEventListener('change', function (ev) {
      const t = ev.target;
      if (!t || !t.dataset || !t.dataset.field || !sheetDraft) return;
      sheetDraft.dirty = true;
      clearBatchCardError(t.closest ? t.closest('.batch-item') : null);
    });
    overlay.addEventListener('click', function (ev) {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-batch-remove]') : null;
      if (!btn) return;
      ev.preventDefault();
      removeBatchItem(Number(btn.dataset.batchRemove));
    });
  }

  function saveBatchFromForm() {
    if (!activeSheet || activeSheet.type !== 'batch' || !sheetDraft) return;
    const overlay = activeSheet.overlay;
    const cards = Array.from(overlay.querySelectorAll('.batch-item'));
    if (!cards.length) return;
    const now = Date.now();
    const records = [];
    let firstBad = null;
    let badCount = 0;
    cards.forEach(function (card, i) {
      clearBatchCardError(card);
      const amountEl = card.querySelector('[data-field="amount"]');
      const purposeEl = card.querySelector('[data-field="purpose"]');
      const catEl = card.querySelector('[data-field="category"]');
      const dateEl = card.querySelector('[data-field="date"]');
      const raw = amountEl ? amountEl.value.trim() : '';
      const cents = L.parseAmountToCents(raw);
      const purpose = purposeEl ? purposeEl.value.trim() : '';
      const category = catEl ? catEl.value : '';
      const date = dateEl ? dateEl.value : '';
      let msg = '';
      let focusEl = null;
      if (!raw) { msg = '请填写金额。'; focusEl = amountEl; }
      else if (cents == null) { msg = '金额格式不对：最多两位小数，且不能超过 99,999,999.99。'; focusEl = amountEl; }
      else if (cents <= 0) { msg = '金额要大于 0。'; focusEl = amountEl; }
      else if (!purpose) { msg = '请填写用途。'; focusEl = purposeEl; }
      else if (!CATEGORY_LABELS[category]) { msg = '请选择分类。'; focusEl = catEl; }
      else if (!L.isValidDateStr(date)) { msg = '请选择日期。'; focusEl = dateEl; }
      if (msg) {
        badCount++;
        card.classList.add('has-error');
        const errEl = card.querySelector('[data-error]');
        if (errEl) { errEl.textContent = '第 ' + (i + 1) + ' 张：' + msg; errEl.hidden = false; }
        if (!firstBad) firstBad = { card: card, el: focusEl };
        return;
      }
      records.push({
        id: newId('e'),
        amountCents: cents,
        purpose: purpose.slice(0, PURPOSE_MAX_LEN),
        category: category,
        date: date,
        createdAt: now - i,
        updatedAt: now
      });
    });
    if (firstBad) {
      if (firstBad.card && typeof firstBad.card.scrollIntoView === 'function') {
        try { firstBad.card.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) { /* ignore */ }
      }
      if (firstBad.el) {
        try { firstBad.el.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
      showToast('还有 ' + badCount + ' 张没填完整，请检查标红的地方');
      return;
    }
    const saveBtn = overlay.querySelector('#saveBatchBtn');
    if (saveBtn) saveBtn.disabled = true;
    const totalCents = records.reduce(function (s, r) { return s + r.amountCents; }, 0);
    const targetDate = records[0].date;
    idbPutMany('expenses', records).then(function () {
      records.forEach(function (r) { upsertInArray(state.expenses, r); });
      closeSheet(true);
      state.ledgerMode = 'day';
      state.ledgerDate = targetDate;
      state.tab = 'ledger';
      renderAll();
      showToast('已记下 ' + records.length + ' 笔，共 ' + L.formatMoney(totalCents));
    }).catch(function (err) {
      console.error(err);
      if (saveBtn) saveBtn.disabled = false;
      showToast('保存失败，请重试');
    });
  }

  /* ============================================================
   * 备份面板
   * ============================================================ */

  let migrateState = { url: '', busy: false, error: '', cleanup: null };

  function cancelMigration() {
    if (migrateState.cleanup) {
      try { migrateState.cleanup(); } catch (err) { /* ignore */ }
    }
    migrateState.cleanup = null;
    migrateState.busy = false;
  }

  function openBackupSheet() {
    if (activeSheet) return;
    lastFocusedBeforeSheet = document.activeElement;
    sheetDraft = null;
    exporting = false;
    cancelMigration();
    migrateState = { url: '', busy: false, error: '', cleanup: null };
    const html = '<section class="sheet sheet--backup" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-grip" aria-hidden="true"></div>' +
      '<div class="sheet-head">' +
        '<div><h2 class="sheet-title" id="sheetTitle">数据备份</h2><p class="sheet-sub">账目和日记只保存在这台手机上</p></div>' +
        '<button class="sheet-close" type="button" data-action="sheet-close" aria-label="关闭">' + ICONS.close + '</button>' +
      '</div>' +
      '<div class="sheet-body" id="backupBody">' + backupBodyHTML() + '</div>' +
    '</section>';
    createSheet(html, { type: 'backup', cleanupExtra: cancelMigration });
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

    const counts = '<div class="backup-counts backup-counts--3">' +
      '<div class="count-tile"><span class="count-num">' + state.expenses.length + '</span><span class="count-label">笔支出</span></div>' +
      '<div class="count-tile"><span class="count-num">' + state.incomes.length + '</span><span class="count-label">笔收入</span></div>' +
      '<div class="count-tile"><span class="count-num">' + state.diaries.length + '</span><span class="count-label">篇日记</span></div>' +
    '</div>';

    const exportLabel = exporting ? '正在准备备份…' : '导出全部数据';
    const exportBtn = '<button class="btn btn-primary btn-block" type="button" data-action="backup-export" id="exportBtn"' + (exporting ? ' disabled' : '') + '>' + ICONS.export + '<span>' + exportLabel + '</span></button>';
    const importBtn = '<button class="btn btn-outline btn-block" type="button" data-action="backup-import" id="importBtn"' + (exporting ? ' disabled' : '') + '>' + ICONS.import + '<span>从备份文件导入</span></button>';

    const migrateHtml = '<div class="migrate-box" id="migrateBox">' +
        '<p class="migrate-title">' + ICONS.shield + '<span>从旧版网址导入全部数据</span></p>' +
        '<p class="helper-text">更新应用文件不会清空本机记录：账目和日记保存在浏览器本地数据库里，不在应用文件中。如果你之前在另一个网址用过朝夕记（比如换了新网址），在下面填入旧网址，可以一键把旧版本里的账目、日记（含录音）全部读过来，再选择合并或覆盖。</p>' +
        '<div class="migrate-row">' +
          '<input class="text-input migrate-input" id="migrateUrlInput" type="url" inputmode="url" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://旧网址/zhixi/" value="' + escapeHtml(migrateState.url) + '" aria-label="旧版本的网址">' +
          '<button class="btn btn-primary migrate-btn" type="button" data-action="backup-migrate" id="migrateBtn"' + (migrateState.busy ? ' disabled' : '') + '>' + (migrateState.busy ? '读取中…' : '一键导入') + '</button>' +
        '</div>' +
        (migrateState.busy ? '<p class="migrate-progress" id="migrateProgress">正在连接旧版本并读取数据…请保持这个页面打开</p>' : '') +
        (migrateState.error ? '<p class="migrate-error" id="migrateError" role="alert">' + escapeHtml(migrateState.error) + '</p>' : '') +
      '</div>';

    return '<div class="backup-status' + (st.overdue ? ' is-warn' : '') + '">' +
        '<span class="backup-status-icon" aria-hidden="true">' + icon + '</span>' +
        '<div><p class="backup-status-title">' + escapeHtml(title) + '</p><p class="backup-status-desc">' + escapeHtml(desc) + '</p></div>' +
      '</div>' +
      counts +
      '<div class="backup-actions">' +
        exportBtn +
        '<p class="helper-text">生成一个 JSON 备份文件，包含全部支出、收入账目和日记（含录音）。在 iPhone 上会弹出分享面板，可选择「存储到文件」、iCloud 云盘或隔空投送。</p>' +
      '</div>' +
      '<div class="backup-actions">' +
        importBtn +
        '<p class="helper-text">选择之前导出的备份文件（包括旧版本导出的文件）来导入。本机已有数据时可以选择「合并导入」（保留本机记录、补充旧数据）或「覆盖恢复」；选择文件后还会再次确认。</p>' +
      '</div>' +
      migrateHtml +
      '<div class="note-box">' + ICONS.lock + '<span>数据只保存在这台手机的本地存储里。删除主屏幕上的应用、清除 Safari 网站数据、换到另一个网址，都会看不到原来的记录；请定期导出备份，或用上面的旧版导入找回数据。</span></div>';
  }

  function refreshBackupSheet() {
    if (!activeSheet || activeSheet.type !== 'backup') return;
    const body = activeSheet.overlay.querySelector('#backupBody');
    if (!body) return;
    const urlInput = body.querySelector('#migrateUrlInput');
    if (urlInput) migrateState.url = urlInput.value;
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
        const payload = L.buildBackup({ expenses: state.expenses, incomes: state.incomes, diaries: state.diaries, exportedAt: exportedAt });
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

    confirmImportData(res, '');
  }

  /**
   * 展示导入确认：本机已有数据时提供「合并导入」（默认）与「覆盖并恢复」两种方式；
   * 本机还是空的时直接导入即可。
   */
  /** 「X 笔账目、Y 笔收入、Z 篇日记」；收入为 0 时省略，和旧文案保持兼容 */
  function ledgerBriefText(expensesN, incomesN, diariesN) {
    const parts = [expensesN + ' 笔账目'];
    if (incomesN > 0) parts.push(incomesN + ' 笔收入');
    parts.push(diariesN + ' 篇日记');
    return parts.join('、');
  }

  function confirmImportData(res, sourceLabel) {
    const backupTime = res.exportedAtMs ? L.formatDateTime(res.exportedAtMs) : '未知时间';
    const incomingIncomes = res.incomes || [];
    const localCount = state.expenses.length + state.incomes.length + state.diaries.length;
    const items = [];
    if (res.expenses.length) items.push(res.expenses.length + ' 笔账目');
    if (incomingIncomes.length) items.push(incomingIncomes.length + ' 笔收入');
    if (res.diaries.length) items.push(res.diaries.length + ' 篇日记');
    const incomingBrief = items.length ? items.join('、') : '0 条记录';

    if (!localCount) {
      openDialog({
        title: sourceLabel ? '导入旧版本的数据？' : '导入这份备份？',
        message: (sourceLabel ? '来源：' + sourceLabel + '\n' : '') +
          '导出时间：' + backupTime + '\n' +
          '将导入 ' + incomingBrief + '，本机目前还没有记录。',
        confirmLabel: '导入',
        cancelLabel: '取消',
        onConfirm: function () { return applyImport(res, 'overwrite', sourceLabel); }
      });
      return;
    }

    openDialog({
      title: sourceLabel ? '导入旧版本的数据？' : '导入这份备份？',
      message: (sourceLabel ? '来源：' + sourceLabel + '\n' : '') +
        '导出时间：' + backupTime + '\n' +
        '待导入：' + incomingBrief + '；本机现有：' + ledgerBriefText(state.expenses.length, state.incomes.length, state.diaries.length) + '。\n\n' +
        '合并导入：保留本机现有数据，把旧数据里没有的记录补进来（同一条记录以较新的为准），适合更新后找回旧数据。\n' +
        '覆盖并恢复：用这份数据替换本机全部记录，无法撤销。',
      confirmLabel: '合并导入',
      altLabel: '覆盖并恢复',
      altDanger: true,
      cancelLabel: '取消',
      onConfirm: function () { return applyImport(res, 'merge', sourceLabel); },
      onAlt: function () { return applyImport(res, 'overwrite', sourceLabel); }
    });
  }

  function applyImport(res, mode, sourceLabel) {
    if (mode === 'merge') return mergeImport(res, sourceLabel);
    return restoreBackup(res, sourceLabel);
  }

  /** 覆盖恢复：用导入的数据替换本机全部记录 */
  async function restoreBackup(res, sourceLabel) {
    try {
      const now = Date.now();
      const lastBackup = res.exportedAtMs && res.exportedAtMs > 0 ? Math.min(res.exportedAtMs, now) : now;
      const firstUseAt = state.meta.firstUseAt || now;
      const incomingIncomes = res.incomes || [];
      await idbReplaceAll(res.expenses, incomingIncomes, res.diaries, { firstUseAt: firstUseAt, lastBackupAt: lastBackup });

      state.expenses = res.expenses.slice();
      state.incomes = incomingIncomes.slice();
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
      showToast((sourceLabel ? '已从旧版本导入' : '已恢复') + ' ' + ledgerBriefText(res.expenses.length, incomingIncomes.length, res.diaries.length));
    } catch (err) {
      console.error(err);
      showToast('恢复失败，原有数据未改动');
    }
  }

  /** 合并导入：保留本机现有记录，只把旧数据里没有的补进来（同一条记录取较新的） */
  async function mergeImport(res, sourceLabel) {
    try {
      const now = Date.now();
      const merged = L.mergeBackups(
        { expenses: state.expenses, incomes: state.incomes, diaries: state.diaries },
        { expenses: res.expenses, incomes: res.incomes || [], diaries: res.diaries }
      );
      const importedAt = res.exportedAtMs && res.exportedAtMs > 0 ? Math.min(res.exportedAtMs, now) : now;
      const firstUseAt = state.meta.firstUseAt || now;
      const lastBackupAt = Math.max(Number(state.meta.lastBackupAt) || 0, importedAt) || importedAt;
      await idbReplaceAll(merged.expenses, merged.incomes, merged.diaries, { firstUseAt: firstUseAt, lastBackupAt: lastBackupAt });

      state.expenses = merged.expenses.slice();
      state.incomes = merged.incomes.slice();
      state.diaries = merged.diaries.slice();
      state.meta.firstUseAt = firstUseAt;
      state.meta.lastBackupAt = lastBackupAt;
      state.today = L.todayStr();

      renderAll();
      refreshBackupSheet();
      const es = merged.stats.expenses;
      const is = merged.stats.incomes || { added: 0, updated: 0, skipped: 0 };
      const ds = merged.stats.diaries;
      const parts = [];
      if (es.added || is.added || ds.added) parts.push('新增 ' + ledgerBriefText(es.added, is.added, ds.added));
      if (es.updated || is.updated || ds.updated) parts.push('更新 ' + ledgerBriefText(es.updated, is.updated, ds.updated));
      if (!parts.length) parts.push('没有新记录，本机已是最新');
      showToast((sourceLabel ? '已从旧版本合并导入：' : '已合并导入：') + parts.join('，'));
    } catch (err) {
      console.error(err);
      showToast('导入失败，原有数据未改动');
    }
  }

  /* ---------- 从旧版网址一键迁移（旧版本里的 migrate.html 读取它的本地数据库并发回本页） ---------- */

  function normalizeMigrateBase(raw) {
    let s = String(raw || '').trim();
    if (!s) return { error: '请先填写旧版本的网址。' };
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
      // 没写协议头时：本页是 http、或填的是本机 / 局域网地址，就默认 http，其余默认 https
      const local = /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(s);
      s = (location.protocol === 'http:' || local ? 'http://' : 'https://') + s;
    }
    let u;
    try { u = new URL(s); }
    catch (err) { return { error: '网址格式不对，例如：https://xingxingsu116-ops.github.io/zhixi/' }; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { error: '只支持 http 或 https 开头的网址。' };
    let path = u.pathname || '/';
    if (/\/index\.html?$/i.test(path)) path = path.replace(/index\.html?$/i, '');
    if (!path.endsWith('/')) path += '/';
    return { base: u.origin + path, origin: u.origin };
  }

  function handleMigrationPayload(payload, base) {
    migrateState.busy = false;
    const res = L.validateBackup(payload);
    if (!res.ok) {
      migrateState.error = '旧版本里的数据无法读取：' + res.error;
      refreshBackupSheet();
      return;
    }
    if (!res.expenses.length && !(res.incomes || []).length && !res.diaries.length) {
      migrateState.error = '旧版本（' + base + '）里没有读到任何账目、收入或日记。如果旧版本刚更新、数据还没同步过去，请先用旧版本记一笔再试。';
      refreshBackupSheet();
      return;
    }
    confirmImportData(res, '旧版本（' + base + '）');
  }

  function handleMigrate() {
    if (!activeSheet || activeSheet.type !== 'backup' || migrateState.busy) return;
    const input = activeSheet.overlay.querySelector('#migrateUrlInput');
    if (input) migrateState.url = input.value;
    const norm = normalizeMigrateBase(migrateState.url);
    if (norm.error) {
      migrateState.error = norm.error;
      refreshBackupSheet();
      return;
    }
    const currentBase = new URL('./', location.href).href;
    if (norm.base === currentBase) {
      migrateState.error = '这就是当前正在使用的网址，数据已经在本机了，不需要迁移。';
      refreshBackupSheet();
      return;
    }
    const migrateUrl = norm.base + 'migrate.html';

    cancelMigration();
    migrateState.busy = true;
    migrateState.error = '';
    refreshBackupSheet();

    let finished = false;
    let iframe = null;
    let timer = null;
    function cleanup() {
      window.removeEventListener('message', onMessage);
      if (timer) { window.clearTimeout(timer); timer = null; }
      if (iframe && iframe.parentNode) iframe.parentNode.removeChild(iframe);
      iframe = null;
      migrateState.busy = false;
      migrateState.cleanup = null;
    }
    function onMessage(ev) {
      if (finished) return;
      if (ev.origin !== norm.origin) return;
      const data = ev.data;
      if (!data || typeof data !== 'object' || data.type !== 'zhixi-migrate-payload') return;
      finished = true;
      cleanup();
      handleMigrationPayload(data.payload, norm.base);
    }
    migrateState.cleanup = cleanup;
    window.addEventListener('message', onMessage);
    iframe = document.createElement('iframe');
    iframe.className = 'migrate-frame';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.tabIndex = -1;
    iframe.src = migrateUrl;
    document.body.appendChild(iframe);
    timer = window.setTimeout(function () {
      if (finished) return;
      finished = true;
      cleanup();
      migrateState.error = '没能从旧网址读到数据。请确认：① 旧网址现在还能打开；② 旧版本已经更新到带「一键迁移」的版本（直接打开「' + migrateUrl + '」能看到迁移页面）。如果旧网址打不开或版本太旧，可以打开旧版本里的「数据备份 → 导出全部数据」，再回到这里用上面的「从备份文件导入」。';
      refreshBackupSheet();
    }, 15000);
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
      case 'new-income':
        openIncomeSheet(null, { date: state.ledgerMode === 'day' ? state.ledgerDate : state.today });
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
      case 'edit-income': {
        const e = findIncome(el.dataset.id);
        if (e) openIncomeSheet(e);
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
      case 'backup-migrate':
        handleMigrate();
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
