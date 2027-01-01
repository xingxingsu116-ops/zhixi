/* 朝夕记 · 纯逻辑模块（日期、金额、汇总、备份校验）
   不依赖 DOM / IndexedDB，可直接在浏览器和 Node 测试中使用。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZhixiLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  const BACKUP_FORMAT = 'zhixi-backup';
  const BACKUP_VERSION = 2;
  const MAX_CENTS = 9999999999; // ¥99,999,999.99
  const PURPOSE_MAX_LEN = 40;
  const DIARY_MAX_LEN = 20000;

  const CATEGORIES = [
    { key: 'food', label: '餐饮' },
    { key: 'transport', label: '交通' },
    { key: 'shopping', label: '购物' },
    { key: 'housing', label: '房租水电' },
    { key: 'gas', label: '燃气' },
    { key: 'telecom', label: '通讯' },
    { key: 'medical', label: '医疗' },
    { key: 'study', label: '学习' },
    { key: 'entertainment', label: '娱乐' },
    { key: 'social', label: '人情' },
    { key: 'other', label: '其他' }
  ];
  const CATEGORY_KEYS = CATEGORIES.map(function (c) { return c.key; });
  const CATEGORY_LABELS = {};
  CATEGORIES.forEach(function (c) { CATEGORY_LABELS[c.key] = c.label; });

  const INCOME_CATEGORIES = [
    { key: 'salary', label: '工资' },
    { key: 'bonus', label: '奖金' },
    { key: 'parttime', label: '兼职' },
    { key: 'invest', label: '理财' },
    { key: 'reimburse', label: '报销' },
    { key: 'redpacket', label: '红包' },
    { key: 'refund', label: '退款' },
    { key: 'other', label: '其他' }
  ];
  const INCOME_CATEGORY_KEYS = INCOME_CATEGORIES.map(function (c) { return c.key; });
  const INCOME_CATEGORY_LABELS = {};
  INCOME_CATEGORIES.forEach(function (c) { INCOME_CATEGORY_LABELS[c.key] = c.label; });

  /* ---------- 基础工具 ---------- */

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function isFiniteNumber(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ---------- 日期（全部按本地时区处理，日期字符串 YYYY-MM-DD） ---------- */

  function formatDateStr(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function todayStr(now) {
    return formatDateStr(now instanceof Date ? now : new Date());
  }

  function dateStrFromTimestamp(ms) {
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? todayStr() : formatDateStr(d);
  }

  function parseDateParts(str) {
    if (typeof str !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, mo - 1, d, 12, 0, 0, 0);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }

  function isValidDateStr(str) {
    return !!parseDateParts(str);
  }

  function dateFromStr(str) {
    const p = parseDateParts(str);
    return p ? new Date(p.y, p.m - 1, p.d, 12, 0, 0, 0) : null;
  }

  function addDays(dateStr, delta) {
    const p = parseDateParts(dateStr);
    if (!p) return dateStr;
    return formatDateStr(new Date(p.y, p.m - 1, p.d + delta, 12, 0, 0, 0));
  }

  function daysInMonth(y, m) {
    return new Date(y, m, 0, 12, 0, 0, 0).getDate();
  }

  function weekdayIndex(dateStr) {
    const d = dateFromStr(dateStr);
    return d ? d.getDay() : 0;
  }

  function weekdayLabel(dateStr) {
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][weekdayIndex(dateStr)];
  }

  /** 周一为一周的第一天 */
  function startOfWeek(dateStr) {
    const d = dateFromStr(dateStr);
    if (!d) return dateStr;
    const offset = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - offset);
    return formatDateStr(d);
  }

  function getPeriodRange(mode, anchor) {
    if (!isValidDateStr(anchor)) anchor = todayStr();
    const p = parseDateParts(anchor);
    if (mode === 'week') {
      const start = startOfWeek(anchor);
      return { mode: 'week', anchor: anchor, start: start, end: addDays(start, 6) };
    }
    if (mode === 'month') {
      const start = p.y + '-' + pad2(p.m) + '-01';
      const end = p.y + '-' + pad2(p.m) + '-' + pad2(daysInMonth(p.y, p.m));
      return { mode: 'month', anchor: anchor, start: start, end: end };
    }
    if (mode === 'year') {
      return { mode: 'year', anchor: anchor, start: p.y + '-01-01', end: p.y + '-12-31' };
    }
    return { mode: 'day', anchor: anchor, start: anchor, end: anchor };
  }

  /** 按日 / 周 / 月 / 年平移锚点日期 */
  function shiftPeriod(mode, anchor, delta) {
    if (!isValidDateStr(anchor)) anchor = todayStr();
    if (mode === 'week') return addDays(anchor, 7 * delta);
    if (mode === 'month' || mode === 'year') {
      const p = parseDateParts(anchor);
      const addMonths = mode === 'year' ? delta * 12 : delta;
      const targetFirst = new Date(p.y, p.m - 1 + addMonths, 1, 12, 0, 0, 0);
      const ty = targetFirst.getFullYear();
      const tm = targetFirst.getMonth() + 1;
      const td = Math.min(p.d, daysInMonth(ty, tm));
      return ty + '-' + pad2(tm) + '-' + pad2(td);
    }
    return addDays(anchor, delta);
  }

  function isCurrentPeriod(mode, anchor, today) {
    if (!isValidDateStr(today)) today = todayStr();
    const range = getPeriodRange(mode, anchor);
    return today >= range.start && today <= range.end;
  }

  /** 下一周期是否已经晚于今天（用于禁用「下一期」箭头） */
  function isNextPeriodInFuture(mode, anchor, today) {
    if (!isValidDateStr(today)) today = todayStr();
    const nextAnchor = shiftPeriod(mode, anchor, 1);
    const next = getPeriodRange(mode, nextAnchor);
    return next.start > today;
  }

  /* ---------- 中文日期展示 ---------- */

  function formatMonthDay(dateStr) {
    const p = parseDateParts(dateStr);
    return p ? p.m + '月' + p.d + '日' : '';
  }

  function formatDateCN(dateStr) {
    const p = parseDateParts(dateStr);
    return p ? p.y + '年' + p.m + '月' + p.d + '日' : '';
  }

  function formatTime(ms) {
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatDateTime(ms) {
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatFullDate(dateStr) {
    const p = parseDateParts(dateStr);
    if (!p) return '';
    return p.y + '年' + p.m + '月' + p.d + '日 ' + weekdayLabel(dateStr);
  }

  /** 周一至周日的区间文案：同一周内为主文案（不含年份），年份放在副文案 */
  function weekRangeLabels(start, end) {
    const a = parseDateParts(start);
    const b = parseDateParts(end);
    if (!a || !b) return { primary: '', secondary: '' };
    const primary = a.m + '月' + a.d + '日 – ' + b.m + '月' + b.d + '日';
    const years = a.y === b.y ? a.y + '年' : a.y + '–' + b.y + '年';
    return { primary: primary, secondary: years + ' · 周一至周日' };
  }

  /* ---------- 金额 ---------- */

  function normalizeDigits(input) {
    return String(input == null ? '' : input)
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xfee0); })
      .replace(/[．。]/g, '.')
      .replace(/[，,]/g, '')
      .trim();
  }

  /** 把用户输入的金额字符串解析为「分」，非法返回 null（0 也会返回 0，由调用方判断是否大于 0） */
  function parseAmountToCents(input) {
    let s = normalizeDigits(input).replace(/\s+/g, '');
    if (!s) return null;
    if (s.startsWith('.')) s = '0' + s;
    const m = /^(\d{1,8})(?:\.(\d{0,2}))?$/.exec(s);
    if (!m) return null;
    const whole = parseInt(m[1], 10);
    const frac = (m[2] || '').padEnd(2, '0');
    const cents = whole * 100 + parseInt(frac || '0', 10);
    if (cents > MAX_CENTS) return null;
    return cents;
  }

  /** 把「分」转为输入框中的简洁写法：1500 → "15"，1550 → "15.5"，1505 → "15.05" */
  function formatCentsForInput(cents) {
    const n = Math.round(Number(cents) || 0);
    const whole = Math.floor(n / 100);
    const frac = n % 100;
    if (frac === 0) return String(whole);
    return whole + '.' + pad2(frac).replace(/0$/, '');
  }

  function groupThousands(intStr) {
    return String(intStr).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /** 123450 → "1,234.50"（始终两位小数、千分位） */
  function formatNumber(cents) {
    const n = Math.round(Number(cents) || 0);
    const neg = n < 0;
    const abs = Math.abs(n);
    const whole = Math.floor(abs / 100);
    const frac = abs % 100;
    return (neg ? '-' : '') + groupThousands(whole) + '.' + pad2(frac);
  }

  function formatMoney(cents) {
    const n = Math.round(Number(cents) || 0);
    return (n < 0 ? '-¥' : '¥') + formatNumber(Math.abs(n));
  }

  function formatPercent(share) {
    if (!Number.isFinite(share) || share <= 0) return '0%';
    const pct = share * 100;
    if (pct > 0 && pct < 0.05) return '<0.1%';
    const rounded = Math.round(pct * 10) / 10;
    return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)) + '%';
  }

  /* ---------- 账目汇总 ---------- */

  function summarizeByCategories(list, range, categoryKeys, categoryLabels) {
    const inRange = (Array.isArray(list) ? list : []).filter(function (e) {
      return e && typeof e.date === 'string' && e.date >= range.start && e.date <= range.end;
    });

    const order = {};
    categoryKeys.forEach(function (k, i) { order[k] = i; });
    const totals = {};
    categoryKeys.forEach(function (k) { totals[k] = 0; });
    let totalCents = 0;

    inRange.forEach(function (e) {
      const c = Number.isInteger(e.amountCents) && e.amountCents > 0 ? e.amountCents : 0;
      if (!c) return;
      totalCents += c;
      const key = Object.prototype.hasOwnProperty.call(totals, e.category) ? e.category : 'other';
      totals[key] += c;
    });

    const categories = categoryKeys.map(function (k) {
      return {
        key: k,
        label: categoryLabels[k],
        amountCents: totals[k],
        share: totalCents > 0 ? totals[k] / totalCents : 0
      };
    }).filter(function (c) { return c.amountCents > 0; })
      .sort(function (a, b) { return b.amountCents - a.amountCents || order[a.key] - order[b.key]; });

    const top3 = inRange.filter(function (e) { return Number.isInteger(e.amountCents) && e.amountCents > 0; })
      .slice()
      .sort(function (a, b) {
        return b.amountCents - a.amountCents ||
          (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) ||
          ((b.createdAt || 0) - (a.createdAt || 0));
      })
      .slice(0, 3);

    return {
      range: range,
      totalCents: totalCents,
      count: inRange.length,
      categories: categories,
      topCategory: categories.length ? categories[0] : null,
      top3: top3
    };
  }

  /**
   * 支出汇总
   * @param {Array} expenses 全部支出账目
   * @param {{start:string,end:string}} range 日期闭区间
   */
  function summarize(expenses, range) {
    return summarizeByCategories(expenses, range, CATEGORY_KEYS, CATEGORY_LABELS);
  }

  /**
   * 收入汇总（结构与支出汇总一致，分类使用收入分类）
   * @param {Array} incomes 全部收入记录
   * @param {{start:string,end:string}} range 日期闭区间
   */
  function summarizeIncomes(incomes, range) {
    return summarizeByCategories(incomes, range, INCOME_CATEGORY_KEYS, INCOME_CATEGORY_LABELS);
  }

  /* ---------- 备份提醒 ---------- */

  /**
   * 超过 7 天（严格大于 7×24 小时）没有备份，且本机已有数据时提醒。
   * 从未备份过时，从首次使用时间开始计算。
   */
  function computeBackupStatus(input) {
    input = input || {};
    const now = isFiniteNumber(input.now) ? input.now : Date.now();
    const hasBackup = isFiniteNumber(input.lastBackupAt) && input.lastBackupAt > 0;
    const firstUse = isFiniteNumber(input.firstUseAt) && input.firstUseAt > 0 ? input.firstUseAt : now;
    const baseline = hasBackup ? input.lastBackupAt : firstUse;
    const diff = Math.max(0, now - baseline);
    return {
      hasBackup: hasBackup,
      lastBackupAt: hasBackup ? input.lastBackupAt : null,
      baseline: baseline,
      diffMs: diff,
      days: Math.floor(diff / DAY_MS),
      overdue: !!input.hasData && diff > 7 * DAY_MS
    };
  }

  /* ---------- 备份文件 ---------- */

  function pickExpense(e) {
    return {
      id: e.id,
      amountCents: e.amountCents,
      purpose: e.purpose,
      category: e.category,
      date: e.date,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt
    };
  }

  function pickIncome(e) {
    return pickExpense(e);
  }

  function pickDiary(d) {
    const out = {
      id: d.id,
      content: d.content,
      date: d.date,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt
    };
    if (d.audio && typeof d.audio.data === 'string' && d.audio.data) {
      out.audio = {
        mime: d.audio.mime,
        data: d.audio.data,
        duration: Number.isFinite(Number(d.audio.duration)) ? Number(d.audio.duration) : 0
      };
    }
    return out;
  }

  function buildBackup(options) {
    options = options || {};
    const expenses = Array.isArray(options.expenses) ? options.expenses : [];
    const incomes = Array.isArray(options.incomes) ? options.incomes : [];
    const diaries = Array.isArray(options.diaries) ? options.diaries : [];
    const exportedAt = isFiniteNumber(options.exportedAt) ? options.exportedAt : Date.now();
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      app: '朝夕记',
      exportedAt: new Date(exportedAt).toISOString(),
      counts: { expenses: expenses.length, incomes: incomes.length, diaries: diaries.length },
      data: {
        expenses: expenses.map(pickExpense),
        incomes: incomes.map(pickIncome),
        diaries: diaries.map(pickDiary)
      }
    };
  }

  /** 校验一组支出 / 收入账目；label 用于错误提示（「账目」/「收入」） */
  function validateLedgerList(rawList, keys, kindLabel) {
    function fail(error) { return { ok: false, error: error }; }
    const list = [];
    const ids = new Set();
    for (let i = 0; i < rawList.length; i++) {
      const raw = rawList[i];
      const n = i + 1;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('第 ' + n + ' 笔' + kindLabel + '的格式不正确。');
      if (typeof raw.id !== 'string' || !raw.id || raw.id.length > 100) return fail('第 ' + n + ' 笔' + kindLabel + '的编号无效。');
      if (ids.has(raw.id)) return fail('备份文件中有重复的' + kindLabel + '编号，无法导入。');
      if (!Number.isInteger(raw.amountCents) || raw.amountCents <= 0 || raw.amountCents > MAX_CENTS) {
        return fail('第 ' + n + ' 笔' + kindLabel + '的金额无效。');
      }
      if (typeof raw.purpose !== 'string' || raw.purpose.length > 200) return fail('第 ' + n + ' 笔' + kindLabel + '的用途无效。');
      if (typeof raw.category !== 'string' || keys.indexOf(raw.category) === -1) {
        return fail('第 ' + n + ' 笔' + kindLabel + '的分类无效。');
      }
      if (!isValidDateStr(raw.date)) return fail('第 ' + n + ' 笔' + kindLabel + '的日期无效。');
      const createdAt = Number(raw.createdAt);
      if (!Number.isFinite(createdAt) || createdAt <= 0) return fail('第 ' + n + ' 笔' + kindLabel + '的创建时间无效。');
      const updatedAt = Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : createdAt;
      ids.add(raw.id);
      list.push({
        id: raw.id,
        amountCents: raw.amountCents,
        purpose: raw.purpose.trim().slice(0, 200),
        category: raw.category,
        date: raw.date,
        createdAt: createdAt,
        updatedAt: updatedAt
      });
    }
    return { ok: true, list: list };
  }

  function validateBackup(obj) {
    function fail(error) { return { ok: false, error: error }; }

    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return fail('这不是有效的备份文件。');
    if (obj.format !== BACKUP_FORMAT) return fail('这不是「朝夕记」的备份文件，请选择由本应用导出的 .json 文件。');
    if (!Number.isInteger(obj.version) || obj.version < 1) return fail('备份文件缺少版本信息，可能已损坏。');
    if (obj.version > BACKUP_VERSION) return fail('这个备份来自更新版本的应用，当前版本无法导入。');
    if (!obj.data || typeof obj.data !== 'object') return fail('备份文件内容不完整。');
    if (!Array.isArray(obj.data.expenses) || !Array.isArray(obj.data.diaries)) return fail('备份文件内容不完整。');
    if (obj.data.expenses.length > 200000 || obj.data.diaries.length > 200000) return fail('备份文件内容异常，无法导入。');

    // 收入是 v2 新增的：老版本（v1）备份里没有 incomes 字段，按空列表处理
    let rawIncomes = [];
    if (obj.data.incomes != null) {
      if (!Array.isArray(obj.data.incomes)) return fail('备份文件内容不完整。');
      if (obj.data.incomes.length > 200000) return fail('备份文件内容异常，无法导入。');
      rawIncomes = obj.data.incomes;
    }

    const expenseCheck = validateLedgerList(obj.data.expenses, CATEGORY_KEYS, '账目');
    if (!expenseCheck.ok) return fail(expenseCheck.error);
    const expenses = expenseCheck.list;

    const incomeCheck = validateLedgerList(rawIncomes, INCOME_CATEGORY_KEYS, '收入');
    if (!incomeCheck.ok) return fail(incomeCheck.error);
    const incomes = incomeCheck.list;

    const diaries = [];
    const diaryIds = new Set();
    for (let i = 0; i < obj.data.diaries.length; i++) {
      const raw = obj.data.diaries[i];
      const n = i + 1;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('第 ' + n + ' 篇日记的格式不正确。');
      if (typeof raw.id !== 'string' || !raw.id || raw.id.length > 100) return fail('第 ' + n + ' 篇日记的编号无效。');
      if (diaryIds.has(raw.id)) return fail('备份文件中有重复的日记编号，无法导入。');
      if (typeof raw.content !== 'string') return fail('第 ' + n + ' 篇日记的内容无效。');
      const content = raw.content.replace(/\r\n/g, '\n').trim();
      if (content.length > DIARY_MAX_LEN) return fail('第 ' + n + ' 篇日记的文字内容过长。');
      let audio = null;
      if (raw.audio != null) {
        if (typeof raw.audio !== 'object' || Array.isArray(raw.audio)) return fail('第 ' + n + ' 篇日记的录音无效。');
        if (typeof raw.audio.mime !== 'string' || !/^audio\/[a-z0-9.+-]+$/i.test(raw.audio.mime) || raw.audio.mime.length > 60) {
          return fail('第 ' + n + ' 篇日记的录音格式无效。');
        }
        if (typeof raw.audio.data !== 'string' || raw.audio.data.length < 8 || raw.audio.data.length > 40000000 ||
            !/^[A-Za-z0-9+/]+={0,2}$/.test(raw.audio.data)) {
          return fail('第 ' + n + ' 篇日记的录音数据无效。');
        }
        const dur = Number(raw.audio.duration);
        audio = {
          mime: raw.audio.mime,
          data: raw.audio.data,
          duration: Number.isFinite(dur) && dur >= 0 ? Math.round(dur * 100) / 100 : 0
        };
      }
      if (!content && !audio) return fail('第 ' + n + ' 篇日记的内容为空或过长。');
      const createdAt = Number(raw.createdAt);
      if (!Number.isFinite(createdAt) || createdAt <= 0) return fail('第 ' + n + ' 篇日记的创建时间无效。');
      const updatedAt = Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : createdAt;
      const date = isValidDateStr(raw.date) ? raw.date : dateStrFromTimestamp(createdAt);
      diaryIds.add(raw.id);
      const diary = {
        id: raw.id,
        content: content,
        date: date,
        createdAt: createdAt,
        updatedAt: updatedAt
      };
      if (audio) diary.audio = audio;
      diaries.push(diary);
    }

    const exportedAtMs = typeof obj.exportedAt === 'string' ? Date.parse(obj.exportedAt) : NaN;
    return {
      ok: true,
      expenses: expenses,
      incomes: incomes,
      diaries: diaries,
      exportedAtMs: Number.isFinite(exportedAtMs) && exportedAtMs > 0 ? exportedAtMs : null
    };
  }

  function parseBackupText(text) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, error: '备份文件是空的。' };
    let obj;
    try {
      obj = JSON.parse(text);
    } catch (err) {
      return { ok: false, error: '文件内容不是有效的 JSON，可能已损坏或不是备份文件。' };
    }
    return validateBackup(obj);
  }

  /* ---------- 合并导入（保留本机现有数据，从旧版本 / 旧手机补充数据） ---------- */

  /**
   * 按 id 合并两组记录：本机没有的补进来；同一个 id 两边都有时，谁的 updatedAt 更新就保留谁。
   * @returns {{list:Array, added:number, updated:number, skipped:number}}
   */
  function mergeRecords(existingList, incomingList) {
    const map = new Map();
    (Array.isArray(existingList) ? existingList : []).forEach(function (x) {
      if (x && typeof x.id === 'string' && x.id) map.set(x.id, x);
    });
    let added = 0;
    let updated = 0;
    let skipped = 0;
    (Array.isArray(incomingList) ? incomingList : []).forEach(function (x) {
      if (!x || typeof x.id !== 'string' || !x.id) return;
      const cur = map.get(x.id);
      if (!cur) {
        map.set(x.id, x);
        added++;
        return;
      }
      const curU = Number(cur.updatedAt) || 0;
      const incU = Number(x.updatedAt) || 0;
      if (incU > curU) {
        map.set(x.id, x);
        updated++;
      } else {
        skipped++;
      }
    });
    return { list: Array.from(map.values()), added: added, updated: updated, skipped: skipped };
  }

  /**
   * 把一份已校验的导入数据合并进当前数据。
   * @param {{expenses:Array, diaries:Array}} current 本机现有数据
   * @param {{expenses:Array, diaries:Array}} incoming 要导入的数据（validateBackup 的返回值）
   */
  function mergeBackups(current, incoming) {
    current = current || {};
    incoming = incoming || {};
    const e = mergeRecords(current.expenses, incoming.expenses);
    const i = mergeRecords(current.incomes, incoming.incomes);
    const d = mergeRecords(current.diaries, incoming.diaries);
    return {
      expenses: e.list,
      incomes: i.list,
      diaries: d.list,
      stats: {
        expenses: { added: e.added, updated: e.updated, skipped: e.skipped },
        incomes: { added: i.added, updated: i.updated, skipped: i.skipped },
        diaries: { added: d.added, updated: d.updated, skipped: d.skipped }
      }
    };
  }

  return {
    DAY_MS: DAY_MS,
    BACKUP_FORMAT: BACKUP_FORMAT,
    BACKUP_VERSION: BACKUP_VERSION,
    MAX_CENTS: MAX_CENTS,
    PURPOSE_MAX_LEN: PURPOSE_MAX_LEN,
    DIARY_MAX_LEN: DIARY_MAX_LEN,
    CATEGORIES: CATEGORIES,
    CATEGORY_KEYS: CATEGORY_KEYS,
    CATEGORY_LABELS: CATEGORY_LABELS,
    INCOME_CATEGORIES: INCOME_CATEGORIES,
    INCOME_CATEGORY_KEYS: INCOME_CATEGORY_KEYS,
    INCOME_CATEGORY_LABELS: INCOME_CATEGORY_LABELS,
    pad2: pad2,
    escapeHtml: escapeHtml,
    todayStr: todayStr,
    formatDateStr: formatDateStr,
    dateStrFromTimestamp: dateStrFromTimestamp,
    isValidDateStr: isValidDateStr,
    dateFromStr: dateFromStr,
    addDays: addDays,
    weekdayLabel: weekdayLabel,
    startOfWeek: startOfWeek,
    getPeriodRange: getPeriodRange,
    shiftPeriod: shiftPeriod,
    isCurrentPeriod: isCurrentPeriod,
    isNextPeriodInFuture: isNextPeriodInFuture,
    formatMonthDay: formatMonthDay,
    formatDateCN: formatDateCN,
    formatTime: formatTime,
    formatDateTime: formatDateTime,
    formatFullDate: formatFullDate,
    weekRangeLabels: weekRangeLabels,
    parseAmountToCents: parseAmountToCents,
    formatCentsForInput: formatCentsForInput,
    formatNumber: formatNumber,
    formatMoney: formatMoney,
    formatPercent: formatPercent,
    summarize: summarize,
    summarizeIncomes: summarizeIncomes,
    computeBackupStatus: computeBackupStatus,
    buildBackup: buildBackup,
    validateBackup: validateBackup,
    parseBackupText: parseBackupText,
    mergeRecords: mergeRecords,
    mergeBackups: mergeBackups
  };
});
