/* 朝夕记 · 一句话记账解析器
   例：「午饭15元」→ 金额 1500 分、用途「午饭」、分类「餐饮」
   只做本地规则解析，不联网、不调用任何外部服务。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZhixiParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_CENTS = 9999999999; // ¥99,999,999.99

  /* ---------- 分类关键词（强特征 3 分起，弱特征 1 分；同分按分类顺序） ---------- */

  const CATEGORY_ORDER = ['food', 'transport', 'shopping', 'housing', 'gas', 'telecom', 'medical', 'study', 'entertainment', 'social'];

  const CATEGORY_RULES = {
    food: {
      strong: [
        '早餐', '早饭', '早点', '午餐', '午饭', '中饭', '晚餐', '晚饭', '夜宵', '宵夜', '外卖',
        '奶茶', '咖啡', '饮料', '果汁', '矿泉水', '水果', '零食', '火锅', '烧烤', '快餐', '食堂',
        '饭店', '餐厅', '餐馆', '餐饮', '吃饭', '买菜', '菜市场', '点菜', '包子', '馒头', '面条', '拉面',
        '米粉', '米线', '饺子', '馄饨', '汉堡', '披萨', '蛋糕', '面包', '甜品', '雪糕', '冰淇淋',
        '冰激凌', '巧克力', '糖果', '聚餐', '下午茶', '麦当劳', '肯德基', '星巴克', '瑞幸', '蜜雪冰城',
        '美团', '饿了么', '卤味', '麻辣烫', '冒菜', '油条', '豆浆', '煎饼', '寿司', '烤肉', '烤鱼', '小吃'
      ],
      weak: ['饭', '餐', '吃', '菜', '面', '粉', '茶', '肉', '鱼', '蛋', '奶', '果', '酒', '汤', '饼', '粥', '虾', '鸡']
    },
    transport: {
      strong: [
        '打车', '打的', '出租车', '滴滴', '网约车', '地铁', '公交', '公交车', '高铁', '动车', '火车',
        '机票', '飞机', '机场', '加油', '油费', '停车', '停车费', '共享单车', '单车', '骑行', '车费',
        '路费', '过路费', '高速费', '车票', '船票', '轮船', '地铁卡', '公交卡', '充电桩', '代驾',
        '租车', '保养', '洗车'
      ],
      weak: ['车', '票']
    },
    shopping: {
      strong: [
        '衣服', '裤子', '裙子', '外套', '毛衣', '衬衫', 'T恤', '羽绒服', '鞋子', '球鞋', '运动鞋',
        '靴子', '包包', '背包', '钱包', '化妆品', '护肤品', '洗发水', '沐浴露', '牙膏', '牙刷',
        '纸巾', '卫生纸', '洗衣液', '日用品', '生活用品', '超市', '商场', '便利店', '淘宝', '京东',
        '拼多多', '网购', '快递', '耳机', '手机', '电脑', '笔记本电脑', '平板', '键盘', '鼠标',
        '数码', '家电', '冰箱', '洗衣机', '空调', '电视', '家具', '桌子', '椅子', '床单', '被套',
        '枕头', '首饰', '项链', '戒指', '眼镜', '口红', '面膜', '香水', '奶粉', '尿布',
        '玩具', '鲜花', '花店', '衣服店', '茶几', '杯子', '水杯', '雨伞'
      ],
      weak: ['买', '购', '穿', '戴', '逛', '鞋', '包', '衣', '裤', '裙']
    },
    housing: {
      strong: [
        '房租', '房租费', '租房', '房费', '房贷', '月供', '物业', '物业费', '水费', '电费', '水电',
        '水电费', '水电燃气', '暖气费', '取暖费', '供暖费', '维修费', '修理费', '维修', '押金',
        '中介费', '住宿', '酒店', '宾馆', '民宿', '旅馆', '客栈', '生活缴费'
      ],
      weak: []
    },
    gas: {
      strong: [
        '燃气', '燃气费', '天然气', '煤气', '煤气费', '液化气', '煤气罐', '气费', '燃气充值',
        '充燃气', '加气', '燃气表', '天然气费'
      ],
      weak: []
    },
    telecom: {
      strong: [
        '话费', '手机费', '电话费', '流量费', '流量包', '充话费', '交话费', '手机充值', '话费充值',
        '宽带', '宽带费', '网费', '交网费', '中国移动', '中国联通', '中国电信', '手机套餐',
        '移动套餐', '联通套餐', '电信套餐', '副卡', '漫游费', '短信费', '固话'
      ],
      weak: ['流量', '套餐']
    },
    medical: {
      strong: [
        '看病', '挂号', '挂号费', '买药', '药店', '药费', '医药费', '医药', '药品', '医院', '诊所',
        '门诊', '住院', '体检', '检查费', '化验', '看牙', '拔牙', '补牙', '洗牙', '牙科', '牙齿',
        '眼科', '疫苗', '打针', '输液', '中医', '针灸', '推拿', '理疗', '康复', '医保', '感冒药',
        '消炎药', '维生素', '保健品', '创可贴', '口罩', '体温计', '血压计', '手术', '产科',
        '皮肤科', '儿科', '急救', '急诊', '处方', '复诊', '复查'
      ],
      weak: ['药', '病', '诊', '医', '牙']
    },
    social: {
      strong: [
        '人情', '红包', '份子钱', '随礼', '礼金', '送礼', '礼物', '礼品', '请客', '婚礼', '满月酒',
        '压岁钱', '拜年', '孝敬', '伴手礼', '花篮', '慰问', '探望', '走亲戚', '喜酒', '寿宴', '白事'
      ],
      weak: ['礼']
    },
    study: {
      strong: [
        '买书', '看书', '读书', '书籍', '图书', '书店', '教材', '课本', '课程', '网课', '买课', '报课',
        '报班', '学费', '培训', '考试', '报名费', '证书', '文具', '打印', '复印', '资料', '学习',
        '图书馆', '笔记本', '钢笔', '签字笔', '铅笔', '圆珠笔', '橡皮', '尺子', '书包', '本子',
        '上课', '补习', '辅导', '论文', '知网', '讲座', '试卷', '题库'
      ],
      weak: ['书', '课', '学', '笔', '本', '纸', '读', '写', '考']
    },
    entertainment: {
      strong: [
        '电影', '看电影', '游戏', '打游戏', '唱歌', 'KTV', 'ktv', '旅游', '旅行', '门票', '景点',
        '景区', '会员', '视频会员', '音乐会员', '健身', '健身房', '运动', '游泳', '桌游', '演出',
        '演唱会', '音乐节', '话剧', '密室', '剧本杀', '按摩', '足疗', '酒吧', '娱乐', '充值',
        '游戏充值', '皮肤', '手办', '展览', '博物馆', '游乐园', '动物园', '植物园', '滑雪', '露营',
        '钓鱼', '台球', '保龄球', '羽毛球', '篮球', '足球', '乒乓球', '网球', '攀岩', '温泉', '泡澡',
        '看展', '看剧'
      ],
      weak: ['玩', '游', '唱', '球', '剧', '歌']
    }
  };

  /* ---------- 收入分类关键词（收入记账用，与支出分类分开） ---------- */

  const INCOME_CATEGORY_ORDER = ['salary', 'bonus', 'parttime', 'invest', 'reimburse', 'redpacket', 'refund'];

  const INCOME_RULES = {
    salary: {
      strong: [
        '工资', '薪水', '薪资', '月薪', '底薪', '基本工资', '发工资', '发薪', '工资到账', '薪酬', '工钱',
        '劳务费', '课时费', '日薪', '时薪', '年薪', '公积金', '津贴', '补助', '补贴', '岗位工资', '绩效工资'
      ],
      weak: ['薪']
    },
    bonus: {
      strong: ['奖金', '年终奖', '绩效', '提成', '全勤奖', '优秀员工奖', '奖励', '中奖', '抽奖', '佣金', '返佣', '年终奖金', '季度奖'],
      weak: ['奖']
    },
    parttime: {
      strong: ['兼职', '外快', '私活', '副业', '接单', '稿费', '兼职收入', '打工', '临时工', '代课', '家教', '跑腿', '副业收入', '闲鱼', '二手'],
      weak: ['赚']
    },
    invest: {
      strong: ['理财', '利息', '收益', '分红', '基金', '股票', '余额宝', '零钱通', '定期', '理财产品', '国债', '债券', '股息', '理财收益', '基金收益', '存款利息', '活期利息', '投资'],
      weak: []
    },
    reimburse: {
      strong: ['报销', '差旅报销', '费用报销', '医药费报销', '医保报销', '报销款', '报销到账', '垫付报销'],
      weak: []
    },
    redpacket: {
      strong: ['红包', '礼金', '压岁钱', '收红包', '抢红包', '微信红包', '份子钱', '随礼', '礼金收入', '打赏', '赞赏', '礼物钱', '彩礼'],
      weak: []
    },
    refund: {
      strong: ['退款', '退货', '返现', '返利', '退回', '退费', '退款到账', '赔款', '赔偿', '理赔', '价保', '退差价'],
      weak: []
    }
  };

  /* ---------- 中文数字 ---------- */

  const CN_DIGITS = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  const CN_UNITS = { '十': 10, '百': 100, '千': 1000 };

  function cnToNumber(str) {
    if (typeof str !== 'string' || !str) return null;
    const parts = str.split('点');
    if (parts.length > 2) return null;
    const intPart = parts[0];
    if (!/^[零〇一二两三四五六七八九十百千万亿]+$/.test(intPart)) return null;

    let total = 0;
    let section = 0;
    let number = 0;
    for (const ch of intPart) {
      if (Object.prototype.hasOwnProperty.call(CN_DIGITS, ch)) {
        number = CN_DIGITS[ch];
      } else if (Object.prototype.hasOwnProperty.call(CN_UNITS, ch)) {
        const unit = CN_UNITS[ch];
        if (number === 0) number = 1; // 十五 → 一十五
        section += number * unit;
        number = 0;
      } else if (ch === '万') {
        total += (section + number || 1) * 10000;
        section = 0;
        number = 0;
      } else if (ch === '亿') {
        total = (total + section + number || 1) * 100000000;
        section = 0;
        number = 0;
      }
    }
    const intVal = total + section + number;
    if (!Number.isFinite(intVal)) return null;
    if (parts.length === 2) {
      const fracPart = parts[1];
      if (!fracPart || !/^[零〇一二三四五六七八九]+$/.test(fracPart)) return null;
      let fracStr = '';
      for (const ch of fracPart) fracStr += String(CN_DIGITS[ch]);
      return Number(String(intVal) + '.' + fracStr);
    }
    return intVal;
  }

  /* ---------- 日期小工具（本地时区） ---------- */

  function pad2(n) { return String(n).padStart(2, '0'); }

  function formatDateStr(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function addDaysStr(dateStr, delta) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) return dateStr;
    return formatDateStr(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta, 12));
  }

  /* ---------- 分类推断 ---------- */

  function inferCategory(text) {
    if (!text) return null;
    const scores = {};
    Object.keys(CATEGORY_RULES).forEach(function (key) {
      const rules = CATEGORY_RULES[key];
      let score = 0;
      (rules.strong || []).forEach(function (kw) {
        if (text.indexOf(kw) !== -1) score += 3 + kw.length * 0.25;
      });
      (rules.weak || []).forEach(function (kw) {
        if (text.indexOf(kw) !== -1) score += 1;
      });
      if (score > 0) scores[key] = score;
    });
    let best = null;
    let bestScore = 0;
    CATEGORY_ORDER.forEach(function (key) {
      const s = scores[key] || 0;
      if (s > bestScore) { best = key; bestScore = s; }
    });
    return best;
  }

  function inferIncomeCategory(text) {
    if (!text) return null;
    const scores = {};
    Object.keys(INCOME_RULES).forEach(function (key) {
      const rules = INCOME_RULES[key];
      let score = 0;
      (rules.strong || []).forEach(function (kw) {
        if (text.indexOf(kw) !== -1) score += 3 + kw.length * 0.25;
      });
      (rules.weak || []).forEach(function (kw) {
        if (text.indexOf(kw) !== -1) score += 1;
      });
      if (score > 0) scores[key] = score;
    });
    let best = null;
    let bestScore = 0;
    INCOME_CATEGORY_ORDER.forEach(function (key) {
      const s = scores[key] || 0;
      if (s > bestScore) { best = key; bestScore = s; }
    });
    return best;
  }

  /* ---------- 文本规范化与原句清理 ---------- */

  function normalizeText(raw) {
    return String(raw == null ? '' : raw)
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xfee0); })
      .replace(/[．]/g, '.')
      .replace(/[￥]/g, '¥')
      .replace(/[，]/g, ',')
      .replace(/[\u3000]/g, ' ')
      .replace(/[ \t]+/g, ' ');
  }

  const EDGE_PUNCT = /^[\s,，。.、;；:：!！?？~～·\-—]+|[\s,，。.、;；:：!！?？~～·\-—]+$/g;

  function cleanPurpose(text) {
    let p = String(text || '').replace(/\s+/g, ' ');
    p = p.replace(EDGE_PUNCT, '');
    const lead = /^(?:(?:我|刚刚|刚才|今天|今日|一共|总共|共计|合计|大约|大概|差不多|花了|花掉了|花掉|用了|用掉|付了|支付了|消费了)\s*[,，、:：]?\s*)+/;
    p = p.replace(lead, '');
    const trail = /(?:\s*[,，、]?\s*(?:花了|花掉了|花掉|用掉了|用掉|付了|支付了|消费了|一共|总共|共计|合计|大约|大概|差不多|左右))+\s*$/;
    p = p.replace(trail, '');
    p = p.replace(EDGE_PUNCT, '');
    p = p.replace(/\s+/g, ' ').trim();
    return p.slice(0, 40).trim();
  }

  /* ---------- 金额候选 ---------- */

  function toCents(numberValue, jiao) {
    let cents = Math.round(numberValue * 100);
    if (jiao != null) cents += jiao * 10;
    if (!Number.isFinite(cents) || cents <= 0 || cents > MAX_CENTS) return null;
    return cents;
  }

  function arabicCents(wholeStr, decStr, jiao) {
    const whole = parseInt(String(wholeStr).replace(/,/g, ''), 10);
    if (!Number.isFinite(whole)) return null;
    if (decStr != null && decStr !== '') {
      return toCents(whole + Number('0.' + decStr), null);
    }
    return toCents(whole, jiao);
  }

  function chineseCents(baseStr, hasDecimal, jiao) {
    const value = cnToNumber(baseStr);
    if (value == null) return null;
    return toCents(value, hasDecimal ? null : jiao);
  }

  function jiaoDigit(ch) {
    if (/^[0-9]$/.test(ch)) return Number(ch);
    if (ch === '两') return 2;
    return Object.prototype.hasOwnProperty.call(CN_DIGITS, ch) ? CN_DIGITS[ch] : null;
  }

  /** 读取「块」后面的角位：15块5 / 15块5毛 / 十五块五 */
  function readJiao(text, endIndex, allowBare) {
    const rest = text.slice(endIndex);
    let m = /^\s*([0-9一二两三四五六七八九])\s*(?:毛|角)\s*钱?/.exec(rest);
    if (m) {
      return { digit: jiaoDigit(m[1]), extra: m[0].length, explicit: true };
    }
    if (allowBare) {
      m = /^\s*([0-9一二两三四五六七八九])(?=$|[\s,。.!！?？;；~～]|了|的)/.exec(rest);
      if (m) return { digit: jiaoDigit(m[1]), extra: m[0].length, explicit: false };
    }
    return null;
  }

  /** 「一块蛋糕」「两块面包」里的「块」是量词而不是钱，避免误识别为 1 元 / 2 元 */
  function isClassifierKuai(text, afterUnitIndex, base, isArabic) {
    const oneOrTwo = isArabic ? (base === '1' || base === '2') : (base === '一' || base === '两');
    if (!oneOrTwo) return false;
    const rest = text.slice(afterUnitIndex);
    const m = /^\s*([\u4e00-\u9fffA-Za-z])/.exec(rest);
    if (!m) return false;
    return !/[钱整半多来左右毛角了的地得啊呀吧呢哦]/.test(m[1]);
  }

  const ARABIC_SRC = String.raw`(?<![\d.])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?!\d|\.\d)`;

  const RE_SYMBOL = new RegExp(String.raw`¥\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?!\d|\.\d)`, 'g');
  const RE_ARABIC_UNIT = new RegExp(ARABIC_SRC + String.raw`\s*(元|圆|块钱|块|人民币|RMB|rmb)`, 'g');
  const RE_CHINESE_UNIT = /([零〇一二两三四五六七八九十百千万亿]+(?:点[零〇一二三四五六七八九]+)?)\s*(元|圆|块钱|块)/g;
  const RE_JIAO_ONLY = /(?<![\d.])(\d{1,8}|[零〇一二两三四五六七八九十百千万亿]+)\s*(?:毛|角)\s*钱?/g;
  const RE_BARE_ARABIC = new RegExp(ARABIC_SRC, 'g');
  const BARE_EXCLUDE_NEXT = /^\s*(?:个|杯|份|斤|公斤|克|千克|瓶|盒|包|袋|箱|件|本|张|只|条|双|套|台|部|辆|次|人|位|天|日|号|月|年|周|星期|点|分|秒|小时|分钟|公里|米|楼|路|岁|折|%|％|成|倍|层|站|颗|粒|片|根|支|把|碗|盘|串|集|期|页|章|节|门|科|种|类|款|色|码|寸|听|罐|桶|壶)/;

  function findWinner(text) {
    const candidates = [];

    function push(index, length, cents, priority) {
      if (cents == null) return;
      candidates.push({ index: index, length: length, cents: cents, priority: priority });
    }

    let m;

    // A. 货币符号：¥15 / ¥ 12.5
    RE_SYMBOL.lastIndex = 0;
    while ((m = RE_SYMBOL.exec(text))) {
      push(m.index, m[0].length, arabicCents(m[1], m[2], null), 60);
    }

    // B. 阿拉伯数字 + 元/块
    RE_ARABIC_UNIT.lastIndex = 0;
    while ((m = RE_ARABIC_UNIT.exec(text))) {
      const unit = m[3];
      const isKuai = unit === '块' || unit === '块钱';
      const baseEnd = m.index + m[0].length;
      let jiao = null;
      let extra = 0;
      const hasDec = !(m[2] == null || m[2] === '');
      if (isKuai && !hasDec) {
        const j = readJiao(text, baseEnd, unit === '块');
        if (j) { jiao = j.digit; extra = j.extra; }
      }
      if (unit === '块' && !hasDec && jiao == null && isClassifierKuai(text, baseEnd, m[1], true)) continue;
      const cents = arabicCents(m[1], m[2], jiao);
      push(m.index, m[0].length + extra, cents, unit === '块' ? 40 : 50);
    }

    // C. 中文数字 + 元/块
    RE_CHINESE_UNIT.lastIndex = 0;
    while ((m = RE_CHINESE_UNIT.exec(text))) {
      const unit = m[2];
      const base = m[1];
      const isKuai = unit === '块' || unit === '块钱';
      const hasDecimal = base.indexOf('点') !== -1;
      const baseEnd = m.index + m[0].length;
      let jiao = null;
      let extra = 0;
      if (isKuai && !hasDecimal) {
        const j = readJiao(text, baseEnd, unit === '块');
        if (j) { jiao = j.digit; extra = j.extra; }
      }
      if (unit === '块' && !hasDecimal && jiao == null && isClassifierKuai(text, baseEnd, base, false)) continue;
      const cents = chineseCents(base, hasDecimal, jiao);
      push(m.index, m[0].length + extra, cents, unit === '块' ? 40 : 50);
    }

    // D. 只有角：五毛 / 5毛钱
    RE_JIAO_ONLY.lastIndex = 0;
    while ((m = RE_JIAO_ONLY.exec(text))) {
      let value = null;
      if (/^\d+$/.test(m[1])) value = Number(m[1]);
      else value = cnToNumber(m[1]);
      if (value != null) push(m.index, m[0].length, toCents(0, value), 25);
    }

    // E. 没有任何单位的裸数字：取最后一位「不像数量/日期」的数字
    RE_BARE_ARABIC.lastIndex = 0;
    while ((m = RE_BARE_ARABIC.exec(text))) {
      const rest = text.slice(m.index + m[0].length);
      const prefix = text.slice(0, m.index);
      if (BARE_EXCLUDE_NEXT.test(rest)) continue;
      if (/^[:：]/.test(rest)) continue;      // 12:30 的时间
      if (/[:：]\s*$/.test(prefix)) continue; // 30 分前面的 12:
      push(m.index, m[0].length, arabicCents(m[1], m[2], null), 10);
    }

    if (!candidates.length) return null;

    // 带单位/符号的金额才算「强金额」；互相重叠的候选只算一笔（如「十五块五毛」里的「五毛」）
    const strongRaw = candidates.filter(function (c) { return c.priority >= 25; })
      .sort(function (a, b) { return a.index - b.index || b.length - a.length; });
    const strongCandidates = [];
    strongRaw.forEach(function (c) {
      const last = strongCandidates[strongCandidates.length - 1];
      if (last && c.index < last.index + last.length) return;
      strongCandidates.push(c);
    });

    candidates.sort(function (a, b) {
      return b.priority - a.priority || a.index - b.index;
    });
    return {
      winner: candidates[0],
      strongCount: strongCandidates.length,
      strongCandidates: strongCandidates
    };
  }

  function clauseBounds(text, start, end) {
    const isDelim = function (ch) { return /[,。;；!！?？\n]/.test(ch); };
    let s = start;
    while (s > 0 && !isDelim(text[s - 1])) s--;
    let e = end;
    while (e < text.length && !isDelim(text[e])) e++;
    return { start: s, end: e };
  }

  function centsToInput(cents) {
    const whole = Math.floor(cents / 100);
    const frac = cents % 100;
    if (!frac) return String(whole);
    return whole + '.' + String(frac).padStart(2, '0').replace(/0$/, '');
  }

  const DATE_PREFIX = /^(?:我\s*)?(今天|今日|昨天|昨日|前天|前日)[\s,，、:：]*/;
  const DATE_OFFSETS = { '今天': 0, '今日': 0, '昨天': -1, '昨日': -1, '前天': -2, '前日': -2 };

  /**
   * 解析一句话记账。
   * @param {string} raw 用户输入或语音听写得到的文字
   * @param {Date} [now] 用于计算「今天/昨天/前天」，默认当前时间
   * @returns {{amountCents:number|null, amountText:string, purpose:string, category:string|null, date:string|null, hasAmount:boolean}}
   */
  function parseLedgerText(raw, now, kind) {
    const current = now instanceof Date ? now : new Date();
    const today = formatDateStr(current);
    let text = normalizeText(raw).trim();

    let date = null;
    const dm = DATE_PREFIX.exec(text);
    if (dm) {
      date = addDaysStr(today, DATE_OFFSETS[dm[1]]);
      text = text.slice(dm[0].length);
    }

    const found = findWinner(text);
    let purpose = '';
    let amountCents = null;
    let extraAmounts = 0;

    if (!found) {
      purpose = cleanPurpose(text);
    } else {
      extraAmounts = Math.max(0, found.strongCount - 1);
      let working = text;
      let win = found.winner;
      let clauseCandidates = found.strongCandidates;

      // 一句话里出现多笔金额时，只取第一笔所在的短句，避免把别的金额混进用途
      if (extraAmounts > 0) {
        const b = clauseBounds(text, win.index, win.index + win.length);
        const clause = text.slice(b.start, b.end).trim();
        const again = clause ? findWinner(clause) : null;
        if (again) {
          working = clause;
          win = again.winner;
          clauseCandidates = again.strongCandidates;
        }
      }

      if (clauseCandidates.length > 1) {
        let remaining = working;
        clauseCandidates.slice().sort(function (a, b) { return b.index - a.index; }).forEach(function (c) {
          remaining = remaining.slice(0, c.index) + ' ' + remaining.slice(c.index + c.length);
        });
        purpose = cleanPurpose(remaining);
      } else {
        purpose = cleanPurpose(working.slice(0, win.index) + ' ' + working.slice(win.index + win.length));
      }
      amountCents = win.cents;
    }
    const category = kind === 'income' ? inferIncomeCategory(purpose) : inferCategory(purpose);

    return {
      amountCents: amountCents,
      amountText: amountCents != null ? centsToInput(amountCents) : '',
      purpose: purpose,
      category: category,
      date: date,
      hasAmount: amountCents != null,
      extraAmounts: extraAmounts
    };
  }

  function parseExpenseText(raw, now) {
    return parseLedgerText(raw, now, 'expense');
  }

  /** 一句话记收入：如「工资8000元」「昨天收红包200元」「兼职收入500」 */
  function parseIncomeText(raw, now) {
    return parseLedgerText(raw, now, 'income');
  }

  return {
    parseExpenseText: parseExpenseText,
    parseIncomeText: parseIncomeText,
    inferCategory: inferCategory,
    inferIncomeCategory: inferIncomeCategory,
    cnToNumber: cnToNumber
  };
});
