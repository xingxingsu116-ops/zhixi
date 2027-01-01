/* 朝夕记 · 付款截图文字解析
   输入 OCR 识别出的纯文字，输出金额 / 用途 / 分类 / 日期。
   只做本地文本规则解析，不联网、不上传图片。 */
(function (root, factory) {
  const parser = (typeof module === 'object' && module.exports) ? require('./parser.js') : root.ZhixiParser;
  const api = factory(parser);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZhixiOcr = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (P) {
  'use strict';

  const MAX_CENTS = 9999999999;
  const CATEGORY_FALLBACK = {
    food: '餐饮', transport: '交通', shopping: '购物', housing: '房租水电', gas: '燃气',
    telecom: '通讯', medical: '医疗', study: '学习', entertainment: '娱乐', social: '人情', other: '其他'
  };

  /* ---------- 文本规范化 ---------- */

  function normalizeText(input) {
    return String(input == null ? '' : input)
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xfee0); })
      .replace(/[．]/g, '.')
      .replace(/[，]/g, ',')
      .replace(/[￥]/g, '¥')
      .replace(/[−–—﹣－‒‐‑]/g, '-')
      .replace(/[：]/g, ':')
      .replace(/\u3000/g, ' ')
      .replace(/[ \t]+/g, ' ')
      // OCR 常见误读：¥l5.00 / 1O.00 / 15. 00
      .replace(/¥\s*[lI|丨]\s*(?=[\d.])/g, '¥1')
      .replace(/([\d¥.,])[Oo](?=[\d.,]|$|[^\w])/g, function (m0, p1) { return p1 + '0'; })
      .replace(/([.,])[Oo](?=$|[^\w])/g, function (m0, p1) { return p1 + '0'; })
      // OCR 把小数点读成逗号：18,50 → 18.50（千分位的 1,234.50 不受影响，因为逗号后有 3 位数字）
      .replace(/(\d),(\d{2})(?!\d)/g, '$1.$2')
      .replace(/(\d)\s*\.\s*(\d{1,2})(?!\d)/g, '$1.$2');
  }

  // OCR 常在汉字之间插空格（「支 付 时 间」），把汉字之间的空格去掉，保留英文/数字之间的空格
  function compactCJK(s) {
    return String(s == null ? '' : s).replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, '$1');
  }

  function splitLines(text) {
    return normalizeText(text).split(/\r?\n/)
      .map(function (l) { return compactCJK(l.replace(/\s+/g, ' ').trim()); })
      .filter(Boolean);
  }

  /* ---------- 金额提取 ---------- */

  // 数字 token：整数（可带千分位）+ 最多两位小数；前后不能再连着数字/小数点
  const NUM_RE = /(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?!\d|\.\d)/g;

  const PURE_MONEY_RE = /^-?\s*[¥￥Y]?\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*元?\s*[。.]?$/;

  const HARD_EXCLUDE_PRE = /(尾号|余额|额度|积分|单号|订单号|编号|流水|卡号|手机号|电话|验证码|时间|日期|星期|序号)/;
  const SOFT_EXCLUDE_PRE = /(商品金额|订单金额|原价|市场价|划线价|优惠(?!后)|立减|红包|抵扣|折扣|减免|手续费|运费险|预计省|已省)/;
  const HIGH_LABEL = /(实付|实际支付|实际付款|支付金额|付款金额|交易金额|消费金额|扣款金额|付款总额|合计|总计|共计|优惠后|需支付|应付金额|支付总额)/;
  const LOW_PREV_LABEL = /(商品金额|订单金额|原价|市场价|划线价|优惠(?!后)|立减|红包|抵扣|折扣|减免)/;
  const HIGH_PREV_LABEL = /(实付|实际支付|支付金额|付款金额|交易金额|消费金额|扣款金额|合计|总计|共计|优惠后|需支付|应付金额)/;

  function centsFromToken(intStr, decStr) {
    const whole = parseInt(String(intStr).replace(/,/g, ''), 10);
    if (!Number.isFinite(whole)) return null;
    const frac = String(decStr || '').padEnd(2, '0').slice(0, 2);
    const cents = whole * 100 + parseInt(frac || '0', 10);
    if (!(cents > 0) || cents > MAX_CENTS) return null;
    return cents;
  }

  function findAmount(lines) {
    const candidates = [];
    let prevLine = '';

    for (let i = 0; i < lines.length; i++) {
      // 付款截图里的负数大金额，OCR 有时把负号识别成「一」，如「一15.00」「一 18.50元」
      let line = lines[i].replace(/^一\s*(?=\d+[.,]\d{2})/, '-');
      line = line.replace(/^[-]\s*一\s*(?=\d)/, '-');
      const pureLine = PURE_MONEY_RE.test(line);

      NUM_RE.lastIndex = 0;
      let m;
      while ((m = NUM_RE.exec(line))) {
        const before = line.slice(0, m.index);
        const after = line.slice(m.index + m[0].length);
        const prevChar = before.slice(-1);
        const prev2 = before.slice(-2, -1);
        const nextChar = after.charAt(0);
        const next2 = after.charAt(1);

        // 日期、时间、小数内部等数字不当金额
        if (/[年月日]/.test(nextChar)) continue;
        if (/(?::|：)/.test(nextChar) && /\d/.test(next2)) continue;
        if (/(?::|：)/.test(prevChar) && /\d/.test(prev2)) continue;
        if ((nextChar === '-' || nextChar === '/' || nextChar === '.') && /\d/.test(next2)) continue;
        if ((prevChar === '-' || prevChar === '/' || prevChar === '.') && /\d/.test(prev2)) continue;

        const intDigits = m[1].replace(/,/g, '').length;
        if (intDigits > 8) continue; // 卡号 / 订单号 / 手机号等长数字

        const pre10 = before.replace(/\s+$/, '').slice(-10);
        if (HARD_EXCLUDE_PRE.test(pre10)) continue;
        if (SOFT_EXCLUDE_PRE.test(pre10)) continue;

        const cents = centsFromToken(m[1], m[2]);
        if (cents == null) continue;

        const beforeNoSpace = before.replace(/\s+$/, '');
        const hasMinus = /(?:^|[^\d])-\s*[¥￥Y]?\s*$/.test(beforeNoSpace);
        const hasCurrency = /[¥￥Y]\s*$/.test(beforeNoSpace);
        const hasYuan = /^\s*元/.test(after);
        const twoDec = m[2] != null && m[2].length === 2;
        const highSame = HIGH_LABEL.test(before) || HIGH_LABEL.test(line);
        // 上一行只有在是「纯标签行」（不含数字）时才影响本行，如「实付」换行「¥15.00」
        const prevIsLabelOnly = !!prevLine && !/\d/.test(prevLine);
        const highPrev = prevIsLabelOnly && HIGH_PREV_LABEL.test(prevLine);
        const lowPrev = prevIsLabelOnly && LOW_PREV_LABEL.test(prevLine);

        let score = 0;
        if (pureLine) {
          score += (hasMinus || hasCurrency || hasYuan || twoDec) ? 50 : 8;
        }
        if (hasMinus) score += 25;
        if (hasCurrency) score += 20;
        if (hasYuan) score += 25;
        if (twoDec) score += 10;
        if (highSame || highPrev) score += 40;
        if (lowPrev) score -= 35;
        if (i <= 2) score += 8;
        else if (i <= 6) score += 4;
        if (line.length > 28 && !highSame && !hasYuan) score -= 6;

        candidates.push({ cents: cents, score: score, line: i, token: m[0] });
      }
      prevLine = line;
    }

    if (!candidates.length) return null;
    candidates.sort(function (a, b) {
      return b.score - a.score || a.line - b.line;
    });
    return candidates[0].score >= 30 ? candidates[0] : null;
  }

  /* ---------- 用途 / 商户提取 ---------- */

  const GOODS_LABEL = /^(商品说明|商品名称|商品|消费项目|交易说明|摘要|备注)\s*[:：]?\s*/;
  const MERCHANT_LABEL = /^(收款方全称|收款方|收款单位|商户全称|商户名称|商户|交易对方|对方账户|对方)\s*[:：]?\s*/;
  const PAYEE_LABEL = /^(付款给|转账给|收款人|转账对象)\s*[:：]?\s*/;
  const ANY_LABEL = /^(商品说明|商品名称|商品|消费项目|交易说明|摘要|备注|收款方全称|收款方|收款单位|商户全称|商户名称|商户|交易对方|对方账户|对方|付款给|转账给|收款人|转账对象|当前状态|支付状态|交易状态|支付时间|交易时间|创建时间|转账时间|付款时间|支付方式|付款方式|交易单号|商户单号|订单号|账单分类|标签|备注说明)\s*[:：]?\s*/;

  const GENERIC_VALUES = /^(支付成功|交易成功|付款成功|转账成功|收款成功|已支付|已完成|已收钱|对方已收钱|已存入零钱|当前状态|支付状态|交易状态|支付时间|交易时间|创建时间|转账时间|付款时间|支付方式|付款方式|交易单号|商户单号|订单号|账单详情|账单分类|标签|更多|完成|返回|常见问题|对此订单有疑问|查看账单|全部账单|零钱|零钱通|余额宝|花呗|银行卡|信用卡|储蓄卡|人民币|金额|商品|商户|说明|收款方|付款方|其他|截图记账|记一笔|暂无更多信息|暂无信息|暂无数据)$/;

  const UI_NOISE = /^(账单详情|暂无更多信息|暂无信息|暂无数据|支付成功|交易成功|付款成功|转账成功|收款成功|已支付|已完成|当前状态|支付状态|交易状态|支付时间|交易时间|创建时间|转账时间|付款时间|支付方式|付款方式|交易单号|商户单号|订单号|账单分类|标签|更多|完成|返回|常见问题|对此订单有疑问|查看账单|全部账单|零钱|零钱通|余额宝|花呗|银行卡|信用卡|储蓄卡|人民币|金额|商品|商户|说明|收款方|付款方|收款方全称|商户全称|商品说明|付款给|转账给|申请退款|查看往来记录|钱去哪了|支付奖励|优惠|明细|账单|全部|当前位置|定位|商家|收款|付款|其他|截图记账|记一笔)$/;

  // 支付渠道 / 方式类文字：微信账单里「商品」一栏常写「微信支付」，这不是真正的用途；也不是商户名
  const PAYMENT_WORDS = /^(微信支付|支付宝支付|支付宝|微信|零钱|零钱通|余额宝|花呗|银行卡|信用卡|储蓄卡|云闪付|数字人民币|apple\s*pay|银联|美团支付|京东支付|抖音支付|快捷支付|账户余额|余额|零钱支付|花呗分期|分付|月付|白条|微信零钱)$/i;

  function cleanValue(value) {
    let v = String(value || '').replace(/\s+/g, ' ').trim();
    v = compactCJK(v);
    v = v.replace(/\s*([（(])\s*/g, '$1').replace(/\s*([）)])\s*/g, ')');
    v = v.replace(/\s*-\s*/g, '-');
    v = v.replace(/^[\s:：,，。.、;；\-—]+/, '').replace(/[\s:：,，。.、;；]+$/, '');
    v = v.replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』]+$/g, '');
    return v.trim();
  }

  function isDubiousGoods(v) {
    if (!v) return true;
    if (/[\u4e00-\u9fff]/.test(v)) return false;
    // 纯英文/数字且很短（常是 OCR 把生僻汉字识别成乱码），优先用商户名
    return v.replace(/\s/g, '').length <= 5;
  }

  function looksLikeData(value) {
    if (!value) return true;
    if (GENERIC_VALUES.test(value)) return true;
    if (/^[-−]?\s*[¥￥]?\s*\d[\d,.\s]*元?$/.test(value)) return true;
    if (/^\d{4}\s*[年\-/.]\s*\d{1,2}/.test(value)) return true;
    if (/^[\d\s:：\-/.]+$/.test(value)) return true;
    if (/^(交易|支付|收款|付款|转账|当前|订单|商户单号|交易单号)/.test(value) && value.length <= 8) return true;
    // 单号 / 订单号 / 流水号等，不应被当作商户名或用途
    if (/(单号|订单号|交易号|流水号|编号)/.test(value)) return true;
    const compact = value.replace(/\s+/g, '');
    if (/^[A-Za-z0-9\-_]{6,}$/.test(compact)) {
      const digits = (compact.match(/\d/g) || []).length;
      if (digits >= 4) return true;
    }
    return false;
  }

  function tidyMerchant(name) {
    let v = cleanValue(name);
    // 去掉括号中的公司/地区/个体户后缀：瑞幸咖啡（中国）有限公司 → 瑞幸咖啡；××餐饮店（个体工商户）→ ××餐饮店
    v = v.replace(/[（(][^（）()]*(?:公司|中国|集团|分公司|个体工商户|个体户|工商户|工作室|门市部|经营部)[^（）()]*[）)]/g, '');
    // OCR 把个别汉字识别成短英文乱码：瑞幸咖啡(FE)有限公司 → 瑞幸咖啡有限公司
    v = v.replace(/[（(][A-Za-z]{1,5}[）)]/g, '');
    // OCR 把长括号截断/漏识别后半截：商户名末尾残留「(ME」「(个体」「(MK」之类的半截括号
    v = v.replace(/\s*[（(][^（）()]{0,12}$/, '');
    v = v.replace(/(?:股份)?有限公司|有限责任公司|集团有限公司|分公司|集团$/g, '');
    v = v.replace(/(?:网络科技|信息技术|电子商务|餐饮管理|企业管理|文化传媒|商贸|贸易|实业|发展)$/g, '');
    v = v.replace(/科技$/, '');
    v = cleanValue(v);
    return v;
  }

  function extractPurpose(lines) {
    let goods = '';
    let merchant = '';
    let payee = '';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let m;
      if (!goods && (m = GOODS_LABEL.exec(line))) {
        let v = cleanValue(line.slice(m[0].length));
        if ((!v || ANY_LABEL.test(v)) && i + 1 < lines.length) v = cleanValue(lines[i + 1]);
        // 「商品：微信支付 / 支付宝 / 零钱」其实只是支付渠道，不算用途，交给后面的商户名
        if (!looksLikeData(v) && !ANY_LABEL.test(v) && !PAYMENT_WORDS.test(v)) goods = v;
      }
      if (!merchant && (m = MERCHANT_LABEL.exec(line))) {
        let v = cleanValue(line.slice(m[0].length));
        if ((!v || ANY_LABEL.test(v)) && i + 1 < lines.length) v = cleanValue(lines[i + 1]);
        if (!looksLikeData(v) && !ANY_LABEL.test(v) && !PAYMENT_WORDS.test(v)) merchant = v;
      }
      if (!payee && (m = PAYEE_LABEL.exec(line))) {
        let v = cleanValue(line.slice(m[0].length));
        if ((!v || ANY_LABEL.test(v)) && i + 1 < lines.length) v = cleanValue(lines[i + 1]);
        if (!looksLikeData(v) && !ANY_LABEL.test(v)) payee = v;
      }
    }

    // 银行短信：在瑞幸咖啡消费人民币15.00元 / 向张三付款
    const all = lines.join(' ');
    let bankMerchant = '';
    let bm = /在([\u4e00-\u9fffA-Za-z0-9·（）()\-]{2,24}?)(?:消费|支出|付款|扣款|支付)/.exec(all);
    if (bm) bankMerchant = cleanValue(bm[1]);
    if (!bankMerchant) {
      bm = /向([\u4e00-\u9fffA-Za-z0-9·*（）()\-]{2,20}?)(?:付款|转账|支付)/.exec(all);
      if (bm) bankMerchant = cleanValue(bm[1]);
    }

    // 商品名是 OCR 乱码（如「LEME」）而商户名正常时，优先用商户名
    if (goods && goods.length <= 24 && !looksLikeData(goods) && !(merchant && isDubiousGoods(goods))) {
      return { purpose: goods.slice(0, 40), source: 'goods' };
    }
    if (merchant) {
      const v = tidyMerchant(merchant);
      if (v && !looksLikeData(v)) return { purpose: v.slice(0, 40), source: 'merchant' };
    }
    if (payee) return { purpose: payee.slice(0, 40), source: 'payee' };
    if (goods) return { purpose: goods.slice(0, 40), source: 'goods' };
    if (bankMerchant) return { purpose: bankMerchant.slice(0, 40), source: 'sms' };

    // 没有标签时：取第一条像商户名的文字（如支付成功页：支付成功 / ¥15.00 / 瑞幸咖啡）
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (UI_NOISE.test(line) || ANY_LABEL.test(line) || looksLikeData(line)) continue;
      if (PURE_MONEY_RE.test(line)) continue;
      if (/(积分|余额|额度|单号|订单|编号|尾号|时间|日期|状态|验证码|电话|卡号|流水号|交易号)/.test(line)) continue;
      const compactLine = line.replace(/\s+/g, '');
      if (/^[A-Za-z0-9\-_]{6,}$/.test(compactLine) && ((compactLine.match(/\d/g) || []).length >= 4)) continue;
      if (line.length < 2 || line.length > 24) continue;
      if (PAYMENT_WORDS.test(line)) continue;
      // 纯短英文乱码（如 OCR 噪声 "ms"、"l="、"(ME"）不当用途
      if (/^[a-z=+/._()-]{1,6}$/i.test(line) && !/[\u4e00-\u9fff]/.test(line)) continue;
      if (!/[\u4e00-\u9fffA-Za-z]/.test(line)) continue;
      // 单独一行里带金额/时间的不取
      if (/\d+\.\d{2}/.test(line) || /\d{1,2}:\d{2}/.test(line) || /[年月日]/.test(line)) continue;
      return { purpose: cleanValue(line).slice(0, 40), source: 'standalone' };
    }
    return { purpose: '', source: 'none' };
  }

  /* ---------- 日期提取 ---------- */

  function pad2(n) { return String(n).padStart(2, '0'); }

  function makeDate(y, m, d) {
    if (y < 2015 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, m - 1, d, 12);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return y + '-' + pad2(m) + '-' + pad2(d);
  }

  function extractDate(lines, now) {
    const current = now instanceof Date ? now : new Date();
    const todayStr = current.getFullYear() + '-' + pad2(current.getMonth() + 1) + '-' + pad2(current.getDate());
    const tomorrow = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1, 12);
    const tomorrowStr = tomorrow.getFullYear() + '-' + pad2(tomorrow.getMonth() + 1) + '-' + pad2(tomorrow.getDate());
    const candidates = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const labelled = /(支付时间|交易时间|创建时间|转账时间|付款时间|消费时间|日期)/.test(line) ? 3 : 1;
      let m = /(\d{4})\s*(?:年|[-/.])\s*(\d{1,2})\s*(?:月|[-/.])\s*(\d{1,2})\s*日?/.exec(line);
      if (m) {
        const date = makeDate(Number(m[1]), Number(m[2]), Number(m[3]));
        if (date && date <= tomorrowStr) candidates.push({ date: date, priority: labelled, line: i });
        continue;
      }
      m = /(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(line);
      if (m) {
        let y = current.getFullYear();
        let date = makeDate(y, Number(m[1]), Number(m[2]));
        if (date && date > tomorrowStr) date = makeDate(y - 1, Number(m[1]), Number(m[2])); // 跨年：1月1日看到12月31日
        if (date && date <= tomorrowStr) candidates.push({ date: date, priority: labelled, line: i });
      }
    }

    if (!candidates.length) return null;
    candidates.sort(function (a, b) { return b.priority - a.priority || a.line - b.line; });
    return candidates[0].date;
  }

  /* ---------- 总入口 ---------- */

  function parseReceiptText(text, now) {
    const nowDate = now instanceof Date ? now : new Date();
    const lines = splitLines(text);
    const amount = findAmount(lines);
    const purposeInfo = extractPurpose(lines);
    const purposeRaw = purposeInfo.purpose;

    let category = P.inferCategory([purposeRaw, lines.join(' ')].join(' ')) || null;
    const cat = category || 'other';
    const purpose = (purposeRaw || (CATEGORY_FALLBACK[cat] + '消费')).slice(0, 40);
    const date = extractDate(lines, nowDate);

    return {
      amountCents: amount ? amount.cents : null,
      purpose: purpose,
      purposeSource: purposeInfo.source,
      category: cat,
      date: date,
      amountScore: amount ? amount.score : 0,
      rawText: String(text == null ? '' : text)
    };
  }

  return {
    parseReceiptText: parseReceiptText,
    normalizeText: normalizeText,
    splitLines: splitLines,
    findAmount: findAmount,
    extractPurpose: extractPurpose,
    extractDate: extractDate,
    tidyMerchant: tidyMerchant
  };
});
