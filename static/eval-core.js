/* ============================================================
   五维能力达成评价 · 计算与渲染  v2
   数据口径：
     · 课程目标 / 指标点 / 考核环节比例  —— 《投资银行学》教学大纲（思政版）表1、表3，实数
     · 班级规模 42 人                  —— 教学日历（2025-2026-1，金融 2303 班），实数
     · 本班达成度分布                  —— 示例数据集（n=42，用于权重敏感性检验）
     · 个人五维得分                    —— 由本机真实行为事件现算（ibank_events_local 等）
                                          算不出来的一律显示「待采集」，不用 0 分冒充
     · 知识整合维度                    —— 六个业务模块，与「个人学情画像」同一套算法（两页已合并）
   本文件不改动 app-core.js 的任何行为，只往 #p-eval 里渲染。
   ============================================================ */
(function () {
  'use strict';
  var root = document.getElementById('p-eval');
  if (!root) return;

  /* ---------------- 1. 大纲实数：考核环节 → 课程目标 ---------------- */
  var LINKS = [
    { n: '在线学习', p: 10, g: ['G1'] },
    { n: '单元测验', p: 10, g: ['G1', 'G2'] },
    { n: '课堂表现', p: 10, g: ['G1', 'G2'] },
    { n: '主题讨论', p: 10, g: ['G3'] },
    { n: '小组报告', p: 10, g: ['G2', 'G3'] },
    { n: '期末闭卷', p: 50, g: ['G1', 'G2'] }
  ];

  var GOALS = [
    { id: 'G1', name: '课程目标 1 · 知识', pts: '2-1、2-3', hml: [3, 3], kind: '知识类' },
    { id: 'G2', name: '课程目标 2 · 能力', pts: '2-8、2-9', hml: [3, 3], kind: '能力类' },
    { id: 'G3', name: '课程目标 3 · 素养', pts: '2-4、2-7', hml: [2, 3], kind: '素养类' }
  ];

  /* 由表3 均分反推现状权重 */
  var BACK = (function () {
    var o = { G1: 0, G2: 0, G3: 0 };
    LINKS.forEach(function (l) {
      var each = l.p / l.g.length;
      l.g.forEach(function (g) { o[g] += each; });
    });
    return o;
  })();

  /* H/M/L 归一化 */
  var HMLSUM = GOALS.reduce(function (a, g) { return a + g.hml[0] + g.hml[1]; }, 0);
  var HMLW = {};
  GOALS.forEach(function (g) { HMLW[g.id] = (g.hml[0] + g.hml[1]) / HMLSUM * 100; });

  /* ---------------- 2. 六业务模块（与旧画像页同一映射） ---------------- */
  var CHS = ['第0章', '第1章', '第2章', '第3章', '第4章', '第5章', '第6章', '第7章'];
  var MODS = [
    { n: '承销实务', chs: ['第0章', '第1章', '第3章', '第4章'], demo: 84, note: '投行职业与业务范围、IPO 承销、再融资' },
    { n: '估值方法', chs: ['第2章', '第3章', '第7章'], demo: 79, note: '融资方案、发行定价、并购估值' },
    { n: '并购重组', chs: ['第7章'], demo: 64, note: '并购动因、支付方式、杠杆收购' },
    { n: '债券业务', chs: ['第4章', '第5章'], demo: 72, note: '可转债 / 可交换债、债券承销与评级' },
    { n: '宏观市场', chs: ['第2章', '第5章'], demo: 68, note: '利率环境与融资成本（无专章，由 2 / 5 章映射）' },
    { n: '尽职调查', chs: ['第3章', '第6章', '第7章'], demo: 75, note: 'IPO / 资产证券化 / 并购三类尽调' }
  ];
  var MODSUM = MODS.reduce(function (a, m) { return a + m.chs.length; }, 0);
  var NCASE = 13;   // 合并后全站功能模块数（个人学情画像已并入本页）

  /* ---------------- 3. 五维定义（key 对应实时取数） ---------------- */
  var DIMS = [
    {
      k: 'K', name: '知识整合与高阶思维', short: '知识整合', goal: 'G1', pts: '2-1、2-3',
      line: 75, c: 'var(--av-c1)', tag: '六业务模块 × 过程证据',
      metric: '六个业务模块的章节作答、错题消化与学习投入',
      src: '题库作答 ＋ 错题本回流 ＋ 章节学习时长',
      obs: MODS.map(function (m) {
        return {
          n: m.n, p: m.chs.length / MODSUM, key: 'm.' + m.n, demo: m.demo,
          s: m.chs.join(' / ') + '　' + m.note
        };
      })
    },
    {
      k: 'D', name: '风险预判与决策能力', short: '决策预判', goal: 'G2', pts: '2-8、2-9',
      line: 70, c: 'var(--av-c2)', tag: '选得对不对',
      metric: '定价偏离度 · 项目题判断与复盘',
      src: 'IPO 仿真 ＋ 簿记仿真 ＋ 课程项目',
      obs: [
        { n: 'IPO 定价各步得分率', p: 0.40, key: 'd.ipo', demo: 66, s: 'IPO 定价配售仿真日志（每步提交即记分）' },
        { n: '簿记定价偏离真值', p: 0.40, key: 'd.bond', demo: 58, s: '债券簿记仿真（改价次数与最终利率）' },
        { n: '项目任务题与推进', p: 0.20, key: 'd.proj', demo: 85, s: '20 道比亚迪项目题正确率 + 项目状态推进' }
      ]
    },
    {
      k: 'E', name: '价值认同与职业伦理', short: '职业伦理', goal: 'G3', pts: '2-4',
      line: 70, c: 'var(--av-c3)', tag: '定性为主 · 三级量规',
      metric: '合规情境判断与理由质量',
      src: '投行教学案例库 ＋ 主题讨论量规',
      obs: [
        { n: '合规情境判断与理由', p: 0.6, key: 'e.case', demo: 84, s: '案例库各案例「决策记录卡」（决策 + 书面理由）' },
        { n: '主题讨论 · 伦理量规', p: 0.4, key: 'e.talk', demo: 78, s: '系统三级量规评分＋教师复核异常帖' }
      ]
    },
    {
      k: 'S', name: '自主学习与自我管理', short: '自主学习', goal: 'G3', pts: '2-7',
      line: 70, c: 'var(--av-c4)', tag: '行为留痕为主',
      metric: '模块使用广度 · 章节完成与时长 · 错题消化率',
      src: '全站访问埋点 ＋ 章节学习 ＋ 错题本',
      obs: [
        { n: '功能模块使用广度', p: 0.25, key: 's.cov', demo: 71, s: '全站 module 埋点（去重计 13 个模块）' },
        { n: '章节完成度与学习时长', p: 0.35, key: 's.done', demo: 75, s: '章节完成标记 ＋ ibank_time_第X章' },
        { n: '错题消化率', p: 0.40, key: 's.digest', demo: 68, s: '错题本 status=mastered 占比' }
      ]
    },
    {
      k: 'R', name: '压力应对与心理韧性', short: '心理韧性', goal: 'G2', pts: '2-8（压力情境）',
      line: 70, c: 'var(--av-c5)', tag: '行为观测 · 独立计分',
      metric: '反复试错的收敛速度 · 回撤后的仓位调整',
      src: 'IPO 重试记录 ＋ 股市模拟委托流水',
      obs: [
        { n: 'IPO 反复试错的收敛', p: 0.6, key: 'r.tries', demo: 64, s: 'IPO 仿真的重试次数（tries）' },
        { n: '回撤期调仓幅度', p: 0.4, key: 'r.trade', demo: 70, s: '股市模拟委托流水（回撤期调仓埋点）' }
      ]
    }
  ];
  var SCORED = DIMS.filter(function (d) { return d.line > 0; });
  var TOTAL_OBS = DIMS.reduce(function (a, d) { return a + d.obs.length; }, 0);

  /* ---------------- 3.5 权重状态 ---------------- */
  var state = { W: { G1: 35, G2: 35, G3: 30 }, mix: 50, sel: 'K' };

  function weights() {
    var w = { G1: state.W.G1, G2: state.W.G2, G3: state.W.G3 };
    var sum = w.G1 + w.G2 + w.G3 || 1;
    return {
      G1: w.G1 / sum * 100,
      G2: w.G2 / sum * 100,
      G3: w.G3 / sum * 100,
      E: (w.G3 / sum * 100) * (state.mix / 100),
      S: (w.G3 / sum * 100) * (1 - state.mix / 100)
    };
  }

  function dimWeights() {
    var w = weights();
    /* G2 的 35 分内部再切：预判与选择 25、压力下的稳定性 10。
       比例写死为 25:10，是为了当 G1/G2/G3 被调参时，这个内部结构不被拉歪。
       切分依据是证据来源不同（定价/项目题判断 vs 反复试错/回撤调仓），
       不是把 2-8、2-9 两个指标点的权重拆开——G2 仍整体挂在 2-8、2-9 上。 */
    return { K: w.G1, D: w.G2 * 25 / 35, R: w.G2 * 10 / 35, E: w.E, S: w.S };
  }

  /* ---------------- 4. 实时取数：从本机事件流现算 ---------------- */
  var MODE = 'live';
  var M = { val: {}, ev: {}, n: 0 };

  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function num(k) { try { return parseInt(localStorage.getItem(k) || '0', 10) || 0; } catch (e) { return 0; } }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* v155：取数与计算分离。computeFrom(src) 是纯函数，教师端可用云端事件按同一口径算分；
     本机页面仍走 computeM()，读数顺序与 v154 完全一致。 */
  function computeM() {
    var times = {};
    CHS.forEach(function (c) { times[c] = num('ibank_time_' + c); });
    return computeFrom({
      evs: ls('ibank_events_local', []),
      done: ls('ibank_chapter_done', {}),
      wb: ls('ibank_wrongbook', null),
      times: times,
      etalk: ls('ibank_forum_etalk', null)
    });
  }

  function detOf(e) {
    if (!e) return {};
    if (e.detail && typeof e.detail === 'object') return e.detail;
    if (e.detail) { try { return JSON.parse(e.detail) || {}; } catch (x) { return {}; } }
    return {};
  }

  function computeFrom(src) {
    src = src || {};
    var evs = src.evs;
    if (!Array.isArray(evs)) evs = [];
    var done = src.done || {};
    var wb = src.wb || null;
    var items = (wb && wb.items && typeof wb.items === 'object')
      ? Object.keys(wb.items).map(function (k) { return wb.items[k]; }) : [];
    items = items.filter(function (w) { return w && !w.isSeed; });
    var times = src.times || {};

    /* v159 · 教师端证据还原：教师端只有云端事件流，没有学生本机的 done / times / etalk。
       study 事件只在「章节完成标记置真」时上报（自动满 1 小时或手动勾选，两者都先置 done
       再 track，duration 是标记那一刻的累计学习秒数）——所以一条 study 事件 ⇔ 该章完成过。
       学生端 computeM 恒传 done/times（'done' in src 为真），此回填不触发，学生页口径不变。
       etalk（讨论量规分）v159 起随算随传（type='etalk'，只传分数与篇数，不传帖子原文），
       src 未给时取事件流里最新一条。 */
    if (!('done' in src) && !('times' in src)) {
      evs.forEach(function (e) {
        if (!e || e.type !== 'study' || !e.chapter) return;
        var dur = Number(e.duration) || 0;
        if (!(times[e.chapter] >= dur)) times[e.chapter] = dur;   // 同章多条取最长累计
        done[e.chapter] = true;
      });
      var ets = evs.filter(function (e) { return e && e.type === 'etalk'; });
      if (ets.length) {
        var ed = detOf(ets[ets.length - 1]);
        var esc2 = Number(ed.score);
        if (isFinite(esc2) && esc2 >= 0 && esc2 <= 100) {
          src.etalk = { score: esc2, n: Number(ed.n) || 1 };
        }
      }
      /* v160：错题消化率还原 —— wb_add/wb_master/wb_unmaster/wb_del 记录每道错题的
         生命周期，按 qid 取最后一次状态：del 出表；mastered 计入已消化；其余在册待复习。
         分母只统计真正通过「答错入本」事件进来的错题（wb_add）：示例错题（isSeed）从未
         入过本事件、v160 前入本的旧错题没有 wb_add，都不计——与学生页「非 seed 错题」口径对齐，
         历史数据不追溯。学生端 computeM 恒传 wb（本机错题本），此回填不触发。 */
      if (!('wb' in src)) {
        var added = {}, wbLast = {};
        evs.forEach(function (e) {
          if (!e) return;
          var t = e.type;
          if (t !== 'wb_add' && t !== 'wb_master' && t !== 'wb_unmaster' && t !== 'wb_del') return;
          var qid = detOf(e).qid;
          if (!qid) return;
          qid = String(qid);
          if (t === 'wb_add') added[qid] = 1;
          wbLast[qid] = t.slice(3);
        });
        var wbLive = Object.keys(wbLast).filter(function (q) { return added[q] && wbLast[q] !== 'del'; });
        if (wbLive.length) {
          items = wbLive.map(function (q) { return { status: wbLast[q] === 'master' ? 'mastered' : 'todo' }; });
        }
      }
    }

    var Out = { val: {}, ev: {}, n: evs.length, quiz: 0, qok: 0, tries: 0 };
    var qs = evs.filter(function (e) { return e && e.type === 'quiz' && typeof e.correct === 'boolean'; });
    Out.quiz = qs.length;
    Out.qok = qs.filter(function (e) { return e.correct; }).length;

    /* 六业务模块：正确率 .50 / 完成度 .22 / 错题消化 .18 / 时长 .10，缺项归一化 */
    MODS.forEach(function (m) {
      var mq = qs.filter(function (e) { return m.chs.indexOf(e.chapter) >= 0; });
      var mAcc = mq.length ? mq.filter(function (e) { return e.correct; }).length / mq.length : null;
      var anyDone = Object.keys(done).length > 0;
      var dn = 0; m.chs.forEach(function (c) { if (done[c]) dn++; });
      var mProg = anyDone ? dn / m.chs.length : null;
      var mw = items.filter(function (w) { return m.chs.indexOf(w.chapter) >= 0; });
      var mDig = mw.length ? mw.filter(function (w) { return w.status === 'mastered'; }).length / mw.length : null;
      var sec = 0; m.chs.forEach(function (c) { sec += times[c] || 0; });
      var mTime = sec >= 60 ? Math.min(1, (sec / m.chs.length) / 5400) : null;

      var parts = [];
      if (mAcc != null) parts.push([mAcc, 0.50]);
      if (mProg != null) parts.push([mProg, 0.22]);
      if (mDig != null) parts.push([mDig, 0.18]);
      if (mTime != null) parts.push([mTime, 0.10]);
      var v = null;
      if (parts.length) {
        var sw = 0, sa = 0;
        parts.forEach(function (p) { sw += p[1]; sa += p[0] * p[1]; });
        v = sa / sw * 100;
        /* 证据越少越往 50 拉：答 1 题就判 0 分是把「还没学」当成「学了 0 分」 */
        var evid = mq.length + mw.length;
        if (evid < 8) v = v + (50 - v) * (8 - evid) / 8;
      }
      Out.val['m.' + m.n] = v == null ? null : Math.round(v);
      Out.ev['m.' + m.n] = mq.length + ' 题作答 · ' + mw.length + ' 条错题'
        + (sec ? ' · ' + Math.round(sec / 60) + ' 分钟' : '');
    });

    /* IPO：各步得分率均值。
       v155：track() 把 score/max/tries 压进 detail，顶层字段只在早期版本出现；
       两处都读，否则 D 维 0.4 的这一项永远拿不到分。 */
    var ios = evs.filter(function (e) {
      if (!e || e.type !== 'ipo') return false;
      var d = detOf(e);
      var mx = typeof e.max === 'number' ? e.max : Number(d.max);
      var sc = typeof e.score === 'number' ? e.score : Number(d.score);
      return mx > 0 && isFinite(sc);
    });
    if (ios.length) {
      var s = 0;
      ios.forEach(function (e) {
        var d = detOf(e);
        var mx = typeof e.max === 'number' ? e.max : Number(d.max);
        var sc = typeof e.score === 'number' ? e.score : Number(d.score);
        s += sc / mx;
      });
      Out.val['d.ipo'] = Math.round(s / ios.length * 100);
      Out.tries = Math.max.apply(null, ios.map(function (e) {
        var d = detOf(e);
        return Number(typeof e.tries === 'number' ? e.tries : d.tries) || 1;
      }));
      Out.ev['d.ipo'] = ios.length + ' 次分步提交 · 最多重试 ' + Out.tries + ' 次';
    } else { Out.val['d.ipo'] = null; }

    /* 簿记：定价偏离 1.72% 每 bp 扣 4 分；流标直接判 45 */
    var bs = evs.filter(function (e) { return e && e.type === 'bond'; });
    var bv = null;
    if (bs.length) {
      var last = bs[bs.length - 1], dt = null;
      try { dt = JSON.parse(last.detail || '{}'); } catch (e) { dt = null; }
      if (dt && dt.fail) {
        bv = 45;
        Out.ev['d.bond'] = '本次流标 · 改价 ' + (dt.edits || 0) + ' 次';
      } else if (dt && typeof dt.rate === 'number' && dt.rate > 0) {
        var dev = Math.abs(dt.rate - 1.72) * 100;
        bv = clamp(100 - dev * 4, 0, 100);
        Out.ev['d.bond'] = '定价 ' + dt.rate.toFixed(2) + '% · 偏离 ' + dev.toFixed(0) + ' bp · 改价 ' + (dt.edits || 0) + ' 次';
      }
    }
    Out.val['d.bond'] = bv == null ? null : Math.round(bv);

    /* 课程项目 v156：项目题正确率 30 + 推进状态 40 起。
       原「押注一条融资路线」的选路入口在 692291d 被删，那段 30 分永远拿不到；
       改从 20 道比亚迪项目任务题（quiz 事件带 pbl 字段）的真实正确率取数——
       语义更贴 D 维「风险预判与决策」：同一家公司、四个对手盘、一次只改一个变量。
       23 级历史事件没有 pbl 字段 → 视为无证据，不追溯、不回填。 */
    var ps = evs.filter(function (e) { return e && e.type === 'project'; });
    var pq = evs.filter(function (e) { return e && e.type === 'quiz' && e.pbl; });
    if (ps.length || pq.length) {
      var right = pq.filter(function (e) { return e.correct === true; }).length;
      var rate = pq.length ? right / pq.length : null;
      var stated = ps.some(function (e) { return e.state === 'done' || detOf(e).state === 'done'; });
      var anyState = ps.some(function (e) { return e.state || detOf(e).state; });
      var pqPts = rate == null ? 0 : Math.round(rate * 30);
      Out.val['d.proj'] = Math.min(100, 40 + pqPts + (stated ? 30 : (anyState ? 15 : 0)));
      Out.ev['d.proj'] = (rate == null ? '未答项目题' : ('项目题 ' + right + '/' + pq.length + ' 正确'))
        + ' · ' + (stated ? '已完成' : anyState ? '进行中' : '未启动');
    } else { Out.val['d.proj'] = null; }

    /* 合规情境判断：有决策 + 理由 ≥20 字。
       v161：事件源从「东财转3 一张卡」扩到全案例库——cb_decision 是东财转3
       4.3 实验记录卡的老埋点（保留兼容历史数据），case_decision 是其余 19 个
       案例通用决策卡的埋点。两者同一评分口径，取各次提交的最高分。 */
    var cbs = evs.filter(function (e) {
      return e && (e.type === 'cb_decision' || e.type === 'case_decision');
    });
    var cv = null;
    if (cbs.length) {
      cbs.forEach(function (e) {
        var L = 0;
        try { var d2 = JSON.parse(e.detail || '{}'); L = String(d2.reason || '').length; } catch (x) { L = 0; }
        var v2 = L >= 20 ? 100 : (L > 0 ? 80 : 60);
        cv = cv == null ? v2 : Math.max(cv, v2);
      });
      Out.ev['e.case'] = cbs.length + ' 次情境决策提交';
    }
    /* v173：课堂作答的教师批阅分（answer_scored）挂靠本观测点，教师分优先于理由长度分。
       detail 只有 {score, n} 两个数字（学生端 reportScore 上报，评语原文不进事件）；
       无教师评分时 cbs 口径完全不变，历史数据不受影响。 */
    var asc = evs.filter(function (e) { return e && e.type === 'answer_scored'; });
    if (asc.length) {
      var ad = detOf(asc[asc.length - 1]);
      var av = Number(ad.score);
      if (isFinite(av) && av >= 0 && av <= 100) {
        cv = av;
        Out.ev['e.case'] = '教师批阅 ' + (Number(ad.n) || 1) + ' 稿 · 教师分优先';
      }
    }
    /* v175：智能体工具调用（tool_used）作为过程证据追加到本观测点，只记次数与工具名，
       绝不改 cv 分数口径——没有情境决策/教师分时 e.case 仍为 null，不用工具次数冒充得分。
       detail 只有 {name, cn}，不含算式、参数与对话原文。 */
    var tus = evs.filter(function (e) { return e && e.type === 'tool_used'; });
    if (tus.length) {
      var tn = tus.length;
      var tnames = [];
      tus.forEach(function (e) {
        var td = detOf(e), nm = td.cn || td.name || '';
        if (nm && tnames.indexOf(nm) === -1) tnames.push(nm);
      });
      var tseg = tn + ' 次投行工具调用' + (tnames.length ? '（' + tnames.join('/') + '）' : '');
      Out.ev['e.case'] = Out.ev['e.case'] ? (Out.ev['e.case'] + ' · ' + tseg) : tseg;
    }
    Out.val['e.case'] = cv;

    /* 主题讨论 · 伦理量规（v142）：由 forum-rubric.js 在本机现算并写入 ibank_forum_etalk。
       取数优先级 = 教师复核分 > 系统参考分，全部由该模块算好；这里只读那一个数字，
       不读帖子原文、不猜分。没有本人帖子就保持 null（待采集），不用 0 冒充。 */
    var et = src.etalk || null;
    if (et && typeof et.score === 'number' && et.score >= 0 && et.score <= 100) {
      Out.val['e.talk'] = Math.round(et.score);
      Out.ev['e.talk'] = (et.n || 1) + ' 篇讨论帖 · 系统参考分/教师复核';
    }

    /* 模块使用广度 */
    var seen = {};
    evs.forEach(function (e) { if (e && e.type === 'module' && e.module) seen[e.module] = 1; });
    var nMod = Object.keys(seen).length;
    Out.val['s.cov'] = nMod ? Math.round(clamp(nMod / NCASE * 100, 0, 100)) : null;
    Out.ev['s.cov'] = nMod + ' / ' + NCASE + ' 个模块';

    /* 章节完成度 + 时长 */
    var dk = Object.keys(done).filter(function (k) { return done[k]; }).length;
    var hasDone = Object.keys(done).length > 0;
    var secAll = 0; CHS.forEach(function (c) { secAll += times[c] || 0; });
    var dv = null;
    if (hasDone || secAll >= 60) {
      var prog = hasDone ? dk / CHS.length * 100 : null;
      var tS = secAll >= 60 ? clamp(secAll / CHS.length / 5400 * 100, 0, 100) : null;
      if (prog != null && tS != null) dv = prog * 0.6 + tS * 0.4;
      else dv = prog != null ? prog : tS;
    }
    Out.val['s.done'] = dv == null ? null : Math.round(dv);
    Out.ev['s.done'] = dk + ' / 8 章完成 · ' + (secAll / 3600).toFixed(1) + ' 小时';

    /* 错题消化率 */
    Out.val['s.digest'] = items.length
      ? Math.round(items.filter(function (w) { return w.status === 'mastered'; }).length / items.length * 100) : null;
    Out.ev['s.digest'] = items.length
      ? items.filter(function (w) { return w.status === 'mastered'; }).length + ' / ' + items.length + ' 题已消化' : '';

    /* 韧性：试错收敛 */
    Out.val['r.tries'] = Out.tries ? clamp(100 - (Out.tries - 1) * 12, 0, 100) : null;
    Out.ev['r.tries'] = Out.tries ? '最多重试 ' + Out.tries + ' 次' : '';

    /* R 维 · 回撤期调仓（v154）：只读本机 trade 埋点里的结构化数字。
       23 级历史数据没有该事件 → 保持 null，不追溯、不用示例值冒充。 */
    var trades = evs.filter(function (e) { return e && e.type === 'trade'; });
    if (trades.length) {
      var ddTrades = [], deepest = 0;
      trades.forEach(function (e) {
        var d = null;
        try { d = JSON.parse(e.detail || '{}'); } catch (x) { d = null; }
        if (!d) return;
        var dd = typeof d.dd === 'number' ? d.dd : parseInt(d.dd, 10);
        if (!isFinite(dd)) return;
        if (dd > deepest) deepest = dd;
        if (dd >= 30) ddTrades.push(String(d.side || ''));
      });
      if (ddTrades.length) {
        var hasSell = ddTrades.some(function (x) { return x === 'sell'; });
        var rv = 55 + Math.min(30, ddTrades.length * 6) + (hasSell ? 15 : 0);
        Out.val['r.trade'] = Math.round(clamp(rv, 0, 100));
        Out.ev['r.trade'] = '回撤期调仓 ' + ddTrades.length + ' 笔 · 最深回撤 ' + (deepest / 10).toFixed(1) + '%';
      } else {
        Out.val['r.trade'] = null;   // 有交易但未发生在回撤期：无可观测证据
        Out.ev['r.trade'] = trades.length + ' 笔交易 · 均未发生在回撤期';
      }
    } else { Out.val['r.trade'] = null; }

    /* 尚未接入的观测点一律 null，不用示例值冒充。
       e.talk 于 v142、r.trade 于 v154、d.proj 于 v156 接入，不再列入此处；d.stress 仍待接入。 */
    ['d.stress'].forEach(function (k) { Out.val[k] = null; });

    return Out;
  }

  function hasRealData() {
    return M.n > 0 || Object.keys(M.val).some(function (k) { return M.val[k] != null; });
  }

  /* ---------------- 5. 取数与合成 ---------------- */
  function valOf(o) {
    if (MODE === 'demo') return o.demo == null ? null : o.demo;
    return M.val[o.key] == null ? null : M.val[o.key];
  }
  function evOf(o) {
    if (MODE === 'demo') return '示例数据';
    return M.ev[o.key] || '';
  }
  function dimScore(d) {
    var sum = 0, wp = 0, have = 0;
    d.obs.forEach(function (o) {
      var v = valOf(o);
      if (v == null) return;
      sum += o.p * v; wp += o.p; have++;
    });
    if (!wp) return null;
    var raw = sum / wp;
    /* 证据缺项越多，越把分数往 50 拉：只有一项观测就判 100 分，比判 0 分更容易误导 */
    var missing = (d.obs.length - have) / d.obs.length;
    return raw + (50 - raw) * missing * 0.5;
  }
  function dimEvidence(d) {
    var n = 0;
    d.obs.forEach(function (o) { if (valOf(o) != null) n++; });
    return n;
  }

  /* v155：教师端按同一口径给任意一串事件算五维。
     与 dimScore 的差别只在取数对象（Out 而非全局 M），缺项同样往 50 拉、不用 0 冒充。
     综合分只在五维都有证据时给，缺任一维显示 null —— 与「待采集」口径一致。 */
  function scoreOut(Out) {
    var dims = {}, coverage = {}, haveAll = 0;
    DIMS.forEach(function (d) {
      var sum = 0, wp = 0, have = 0;
      d.obs.forEach(function (o) {
        var v = Out.val[o.key];
        if (v == null || !isFinite(v)) return;
        sum += o.p * v; wp += o.p; have++;
      });
      coverage[d.k] = have;
      haveAll += have;
      var v = null;
      if (wp) {
        var raw = sum / wp, missing = (d.obs.length - have) / d.obs.length;
        v = Math.round(raw + (50 - raw) * missing * 0.5);
      }
      dims[d.k] = v;
    });
    var full = ['K', 'D', 'R', 'E', 'S'].every(function (k) { return dims[k] != null; });
    return {
      dims: dims, coverage: coverage, obsHave: haveAll, obsTotal: TOTAL_OBS,
      total: full ? Math.round(totalOf(dims, dimWeights())) : null
    };
  }

  /* ---------------- 6. 班级示例集（n=42，仅用于敏感性检验） ---------------- */
  function rngOf(seed) {
    return function () {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
  }
  var CLASS = (function () {
    var r = rngOf(20260207), out = [], i;
    var mean = { K: 77.8, D: 63.6, R: 68.5, E: 81.0, S: 71.7 };
    var sd = { K: 8.5, D: 10.2, R: 9.6, E: 7.4, S: 8.8 };
    for (i = 0; i < 42; i++) {
      var o = { id: i + 1 };
      ['K', 'D', 'R', 'E', 'S'].forEach(function (k) {
        var g = (r() + r() + r() - 1.5) / 1.5;
        o[k] = Math.max(38, Math.min(99, mean[k] + g * sd[k]));
      });
      out.push(o);
    }
    return out;
  })();
  var CLASS_AVG = (function () {
    var a = { K: 0, D: 0, R: 0, E: 0, S: 0 };
    CLASS.forEach(function (s) { ['K', 'D', 'R', 'E', 'S'].forEach(function (k) { a[k] += s[k]; }); });
    ['K', 'D', 'R', 'E', 'S'].forEach(function (k) { a[k] /= CLASS.length; });
    return a;
  })();

  function totalOf(s, dw) { return s.K * dw.K / 100 + s.D * dw.D / 100 + s.R * dw.R / 100 + s.E * dw.E / 100 + s.S * dw.S / 100; }
  function levelOf(t) { return t >= 90 ? 5 : t >= 80 ? 4 : t >= 70 ? 3 : t >= 60 ? 2 : 1; }
  var BASE_LV = CLASS.map(function (s) { return levelOf(totalOf(s, { K: 35, D: 25, R: 10, E: 15, S: 15 })); });
  function classStat(dw) {
    var sum = 0, pass = 0, flip = 0;
    CLASS.forEach(function (s, i) {
      var t = totalOf(s, dw);
      sum += t;
      if (t >= 60) pass++;
      if (levelOf(t) !== BASE_LV[i]) flip++;
    });
    return { avg: sum / CLASS.length, pass: pass, n: CLASS.length, flip: flip, flipRate: flip / CLASS.length * 100 };
  }

  /* ---------------- 7. 工具 ---------------- */
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function f1(n) { return n == null ? '—' : (Math.round(n * 10) / 10).toFixed(1); }
  function cssv(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
  function q(id) { return document.getElementById(id); }

  /* ---------------- 8. 权重推导 ---------------- */
  function remainderRound(vals) {
    var fl = vals.map(function (v) { return Math.floor(v); });
    var gap = 100 - fl.reduce(function (a, b) { return a + b; }, 0);
    var order = vals.map(function (v, i) { return { i: i, f: v - Math.floor(v) }; })
      .sort(function (a, b) { return b.f - a.f; });
    for (var k = 0; k < gap; k++) fl[order[k % order.length].i]++;
    return fl;
  }
  var HML_ROUND = remainderRound(GOALS.map(function (g) { return HMLW[g.id]; }));

  function renderWeights() {
    var linkRows = LINKS.map(function (l) {
      var per = l.g.map(function (g) { return g + ' ' + f1(l.p / l.g.length); }).join('　');
      return '<tr><td>' + esc(l.n) + '</td><td class="n">' + l.p + '%</td><td>'
        + l.g.join('、') + '</td><td class="n">' + per + '</td></tr>';
    }).join('');

    var goalRows = GOALS.map(function (g, gi) {
      var back = BACK[g.id], hml = g.hml[0] + g.hml[1];
      var fb = (g.kind === '素养类') ? 'var(--av-warn)' : 'var(--text)';
      return '<tr>'
        + '<td><b>' + esc(g.name) + '</b><div class="av-ev">' + g.kind + ' · 指标点 ' + g.pts + '</div></td>'
        + '<td class="n" style="color:' + fb + '">' + f1(back) + '</td>'
        + '<td class="n">' + g.hml[0] + ' + ' + g.hml[1] + ' = ' + hml + '</td>'
        + '<td class="n">' + f1(hml / HMLSUM * 100) + '%</td>'
        + '<td class="n"><b>' + HML_ROUND[gi] + '</b></td>'
        + '</tr>';
    }).join('');

    q('av-w-table').innerHTML = ''
      + '<table class="av-tbl">'
      + '<thead><tr><th style="width:30%">课程目标</th><th class="n" style="width:20%">表3 反推<br><span style="font-weight:400">（现状）</span></th>'
      + '<th class="n" style="width:20%">H/M/L 赋分</th><th class="n" style="width:15%">归一化</th><th class="n" style="width:15%">取整</th></tr></thead>'
      + '<tbody>' + goalRows
      + '<tr class="sum"><td>合计</td><td class="n">100.0</td><td class="n">' + HMLSUM + '</td><td class="n">100%</td><td class="n">100</td></tr>'
      + '</tbody></table>';

    q('av-w-links').innerHTML = ''
      + '<table class="av-tbl">'
      + '<thead><tr><th style="width:28%">考核环节</th><th class="n" style="width:16%">占总成绩</th><th style="width:22%">支撑目标</th><th class="n" style="width:34%">均分后</th></tr></thead>'
      + '<tbody>' + linkRows
      + '<tr class="sum"><td>合计</td><td class="n">100%</td><td colspan="2">过程性 50 ＋ 期末 50</td></tr>'
      + '</tbody></table>';
  }

  /* ---------------- 8.5 矩阵：五维怎么落到六个考核环节 ----------------
     这张表原来长在「课程项目」页里，位置是错的：项目页该回答"这个项目怎么评"，
     "整门课的分怎么摊到六个环节、每个环节又归到哪一维"属于评价体系本身，
     所以挪到这里，接在权重推导之后。
     行横着加 = 大纲表3 的环节权重（10/10/10/10/10/50），
     列竖着加 = 五维权重（35/25/10/15/15），两个方向都从单元格现算。 */
  var MX = {
    cols: [
      { n: '知识整合', s: '高阶思维' },
      { n: '决策预判', s: '风险与选择' },
      { n: '心理韧性', s: '压力下的稳定' },
      { n: '职业伦理', s: '价值认同' },
      { n: '自主管理', s: '自我调节' }
    ],
    rows: [
      { n: '在线学习', note: '时长 · 模块使用 · 预习完成', v: [null, null, null, null, 10] },
      { n: '单元测验', note: '正确率 · 错题消化 · 变式重做', v: [4, 1, 2, null, 3] },
      { n: '课堂表现', note: '发言 · 角色扮演 · 抽问应答', v: [2, 3, 3, 2, null] },
      { n: '主题讨论', note: '伦理情境判断 + 理由', v: [null, 2, 1, 7, null] },
      { n: '小组报告', note: '项目成果 · rubric 五维评分', v: [2, 1, 4, 1, 2] },
      { n: '期末闭卷', note: '概念 · 综合计算 · 伦理题', v: [27, 18, null, 5, null] }
    ]
  };

  function renderMatrix() {
    var box = q('av-matrix');
    if (!box) return;
    var colSum = MX.cols.map(function (_, j) {
      return MX.rows.reduce(function (a, r) { return a + (r.v[j] || 0); }, 0);
    });
    var grand = colSum.reduce(function (a, x) { return a + x; }, 0);
    var body = MX.rows.map(function (r) {
      var rs = r.v.reduce(function (a, x) { return a + (x || 0); }, 0);
      return '<tr><th scope="row"><b>' + esc(r.n) + '</b><em>' + esc(r.note) + '</em></th>'
        + r.v.map(function (x) { return x == null ? '<td class="ev-mx-z">–</td>' : '<td>' + x + '</td>'; }).join('')
        + '<td class="ev-mx-rt">' + rs + '</td></tr>';
    }).join('');

    box.innerHTML = ''
      + '<div class="ev-mx-wrap"><table class="ev-mx">'
      + '<thead><tr><th class="ev-mx-ch">考核环节<em>单位：分，总分 100</em></th>'
      + MX.cols.map(function (c) {
        return '<th>' + esc(c.n) + '<em>' + esc(c.s) + '</em></th>';
      }).join('')
      + '<th class="ev-mx-rt">环节合计</th></tr></thead>'
      + '<tbody>' + body + '</tbody>'
      + '<tfoot><tr><th class="ev-mx-ch">五维合计<em>五列相加 = 100</em></th>'
      + colSum.map(function (x) { return '<td>' + x + '</td>'; }).join('')
      + '<td class="ev-mx-rt">' + grand + '</td></tr></tfoot>'
      + '</table></div>'
      + '<p class="ev-mx-legend">「–」表示该环节不测这一维，不是缺数据。每行横向相加 = 该环节在成绩单上的权重；每列纵向相加 = 该维在能力报告上的权重。两个方向加起来都是 100，所以不存在两套分数。</p>';
  }

  /* ---------------- 9. 雷达图 ---------------- */
  function radarSVG() {
    var W = 460, H = 356, cx = 230, cy = 184, R = 100;
    var ang = function (i) { return (-90 + i * 72) * Math.PI / 180; };
    var pt = function (i, r) { return [cx + Math.cos(ang(i)) * r, cy + Math.sin(ang(i)) * r]; };
    var poly = function (rs) {
      return rs.map(function (r, i) { var p = pt(i, R * r / 100); return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    };
    var gridC = cssv('--chart-grid') || '#eef2f7';
    var axisC = cssv('--chart-axis') || '#cbd5e1';
    var labelC = cssv('--chart-value') || '#1a2233';
    var subC = cssv('--chart-label') || '#64748b';
    var acc = cssv('--accent') || '#6366f1';
    var warn = cssv('--av-warn') || '#b45309';

    var vals = DIMS.map(function (d) { var v = dimScore(d); return v == null ? 0 : v; });
    var anyNull = DIMS.map(function (d) { return dimScore(d); }).some(function (v) { return v == null; });

    var s = '<svg id="av-radar" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="五维能力雷达图">';
    [20, 40, 60, 80, 100].forEach(function (r) {
      s += '<polygon points="' + poly([r, r, r, r, r]) + '" fill="none" stroke="' + gridC + '" stroke-width="1"/>';
    });
    for (var i = 0; i < 5; i++) {
      var e = pt(i, R);
      s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '" stroke="' + axisC + '" stroke-width="1"/>';
    }
    s += '<polygon points="' + poly([60, 60, 60, 60, 60]) + '" fill="none" stroke="' + subC + '" stroke-width="1.2" stroke-dasharray="5 4" opacity="0.65"/>';
    s += '<polygon points="' + poly([75, 70, 70, 70, 70]) + '" fill="none" stroke="' + warn + '" stroke-width="1.2" stroke-dasharray="2 4" opacity="0.85"/>';
    s += '<polygon points="' + poly(vals) + '" fill="' + acc + '" fill-opacity="0.16" stroke="' + acc + '" stroke-width="2" stroke-linejoin="round"/>';

    vals.forEach(function (v, idx) {
      var p = pt(idx, R * v / 100);
      var hollow = DIMS[idx].line === 0;
      s += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.6" fill="' + (hollow ? 'var(--panel-solid)' : acc) + '" stroke="' + acc + '" stroke-width="1.6"/>';
    });

    DIMS.forEach(function (d, idx) {
      var real = dimScore(d);
      var p = pt(idx, R + 30);
      var anchor = 'middle';
      if (p[0] > cx + 20) anchor = 'start';
      else if (p[0] < cx - 20) anchor = 'end';
      var x = p[0], y = p[1];
      if (anchor === 'start') x += 4;
      if (anchor === 'end') x -= 4;
      var dy = (idx === 0) ? -14 : (p[1] > cy ? 4 : -14);
      s += '<text x="' + x.toFixed(1) + '" y="' + (y + dy).toFixed(1) + '" text-anchor="' + anchor
        + '" font-size="12" font-weight="600" fill="' + labelC + '">' + d.short + '</text>';
      s += '<text x="' + x.toFixed(1) + '" y="' + (y + dy + 15).toFixed(1) + '" text-anchor="' + anchor
        + '" font-size="11.5" fill="' + (d.line === 0 ? subC : labelC) + '">'
        + (real == null ? '待采集' : f1(real) + (d.line === 0 ? '　不计分' : '')) + '</text>';
    });

    var dw = dimWeights();
    var wp = 0, comp = 0;
    DIMS.forEach(function (d, idx) {
      if (d.line <= 0) return;
      var v = dimScore(d);
      if (v == null) return;
      comp += v * dw[d.k] / 100; wp += dw[d.k];
    });
    if (wp > 0) comp = comp / wp * 100;
    s += '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="26" font-weight="700" fill="' + labelC + '">'
      + (wp > 0 ? f1(comp) : '—') + '</text>';
    s += '<text x="' + cx + '" y="' + (cy + 17) + '" text-anchor="middle" font-size="11" fill="' + subC + '">'
      + (anyNull ? '综合达成度（部分维度待采集）' : '综合达成度') + '</text>';
    s += '</svg>';

    q('av-radar-box').innerHTML = '<div class="av-radar-wrap">' + s
      + '<div class="av-legend">'
      + '<span><i style="border-color:' + acc + '"></i>实际得分</span>'
      + '<span><i style="border-color:' + subC + ';border-top-style:dashed"></i>入学基线 60</span>'
      + '<span><i style="border-color:' + warn + ';border-top-style:dotted"></i>达标线（各维不同）</span>'
      + '</div></div>';
    return wp > 0 ? comp : null;
  }

  /* ---------------- 10. 五维明细 + KPI ---------------- */
  function renderProfile() {
    var dw = dimWeights();
    var comp = radarSVG();

    var under = 0, evid = 0;
    SCORED.forEach(function (d) {
      var v = dimScore(d);
      if (v != null && v < d.line) under++;
      evid += dimEvidence(d);
    });
    var pending = 0;
    DIMS.forEach(function (d) { d.obs.forEach(function (o) { if (valOf(o) == null) pending++; }); });

    /* 学生最关心的一句：现在该补哪一维。取有数据的维度里分最低的那个 */
    var worst = null;
    SCORED.forEach(function (d) {
      var v = dimScore(d);
      if (v == null) return;
      if (!worst || v < worst.v) worst = { d: d, v: v };
    });

    q('av-kpis').innerHTML = ''
      + '<div class="av-kpi' + (comp == null ? '' : (comp >= 70 ? ' ok' : ' bad')) + '"><div class="lb">综合达成度</div>'
      + '<div class="v">' + (comp == null ? '待采集' : f1(comp) + '<small>分</small>') + '</div>'
      + '<div class="sub">' + (comp == null ? '先做几道题、走一遍仿真' : '加权自 5 个计分维度') + '</div></div>'
      + '<div class="av-kpi' + (under ? ' bad' : ' ok') + '"><div class="lb">未达标维度</div>'
      + '<div class="v">' + under + '<small>个</small></div>'
      + '<div class="sub">' + (under ? '低于各自达标线' : '均在达标线以上') + '</div></div>'
      + '<div class="av-kpi"><div class="lb">已记录的行为</div>'
      + '<div class="v">' + (TOTAL_OBS - pending) + '<small>/' + TOTAL_OBS + ' 项</small></div>'
      + '<div class="sub">' + (pending ? pending + ' 项还没采到，缺项不拿 0 分冒充' : '全部已采集') + '</div></div>'
      /* 第四张卡原来写的是「量表计入 0%」，那是研究者关心的事，学生看不懂也用不上。
         换成直接回答学生最想知道的一句：现在该补哪一维。 */
      + '<div class="av-kpi' + (worst && worst.v < worst.d.line ? ' bad' : ' ok') + '"><div class="lb">最该补的一维</div>'
      + '<div class="v">' + (worst ? esc(worst.d.short) : '待采集') + '</div>'
      + '<div class="sub">' + (worst ? f1(worst.v) + ' 分 · 达标线 ' + worst.d.line : '先做几道题，这里才有数') + '</div></div>';

    var rows = DIMS.map(function (d) {
      var v = dimScore(d);
      var w = dw[d.k] || 0;
      var on = state.sel === d.k ? ' on' : '';
      var line = d.line;
      var color = v == null ? 'var(--dim)' : (d.line > 0 ? (v >= line ? d.c : 'var(--av-bad)') : 'var(--av-c5)');
      var tick = line > 0 ? '<u style="left:' + line + '%"></u>' : '';
      return '<div class="av-dim' + on + '" data-k="' + d.k + '">'
        + '<div class="nm"><i style="background:' + d.c + '"></i>' + esc(d.name)
        + ' <span class="av-chip' + (d.line > 0 ? '' : ' gray') + '">' + (d.line > 0 ? '权重 ' + f1(w) + '%' : '并入决策') + '</span></div>'
        + '<div class="sc" style="color:' + color + '">' + (v == null ? '待采集' : f1(v))
        + '<small>' + (v == null ? '缺数据' : (d.line > 0 ? '达标 ' + line : '不计分')) + '</small></div>'
        + '<div class="mt">' + esc(d.metric) + '　·　来源：' + esc(d.src) + '</div>'
        + '<div class="av-bar"><i style="width:' + (v == null ? 0 : Math.min(100, v)) + '%;background:' + d.c + '"></i>' + tick + '</div>'
        + '</div>';
    }).join('');

    q('av-dims').innerHTML = rows;
    q('av-dims').querySelectorAll('.av-dim').forEach(function (el) {
      el.addEventListener('click', function () {
        state.sel = el.getAttribute('data-k');
        renderProfile();
      });
    });

    renderDrill();
    renderGoals();
  }

  /* ---------------- 11. 下钻 ---------------- */
  function renderDrill() {
    var d = DIMS.filter(function (x) { return x.k === state.sel; })[0] || DIMS[0];
    var v = dimScore(d);
    var rows = d.obs.map(function (o) {
      var ov = valOf(o);
      var contrib = ov == null ? null : o.p * ov;
      return '<tr><td>' + esc(o.n) + '<div class="av-ev">' + esc(o.s) + '</div></td>'
        + '<td class="n">' + Math.round(o.p * 100) + '%</td>'
        + '<td class="n">' + (ov == null ? '<span class="av-chip gray">待采集</span>' : '<b>' + ov + '</b>') + '</td>'
        + '<td class="n">' + (contrib == null ? '—' : f1(contrib)) + '</td>'
        + '<td class="n" style="color:var(--dim)">' + esc(evOf(o)) + '</td></tr>';
    }).join('');

    var kNote = '';
    if (d.k === 'K') {
      kNote = '<div class="av-note">这一维<b>就是原来的「个人学情画像」</b>，两页已合并：六个业务模块的得分即本维的六个观测点，权重按各模块覆盖的章节数分摊（'
        + MODS.map(function (m) { return m.n + ' ' + Math.round(m.chs.length / MODSUM * 100) + '%'; }).join('、')
        + '）。每个模块由正确率 50%、章节完成度 22%、错题消化率 18%、学习时长 10% 合成，缺项按剩余权重归一化。<br>'
        + '<b>期末闭卷（占总成绩 50%）尚未接入</b>——它在教务系统里，学期末导入后按 40% 权重并入本维，届时达成度才完整。</div>';
    }

    q('av-drill').innerHTML = ''
      + '<div class="av-card">'
      + '<div class="av-dh">' + esc(d.name)
      + ' <span class="av-chip">' + esc(d.tag) + '</span>'
      + (v == null
        ? '<span class="av-chip gray">数据不足，暂不判定</span>'
        : (d.line > 0
          ? '<span class="av-chip' + (v >= d.line ? ' ok' : ' bad') + '">' + (v >= d.line ? '已达达标线 ' + d.line : '低于达标线 ' + d.line) + '</span>'
          : '<span class="av-chip gray">不独立计分，观测值并入决策维度</span>'))
      + '<span class="av-ev" style="margin-left:auto">下钻：分数 → 观测点 → 原始记录</span></div>'
      + '<div class="av-cap" style="font-size:12px;color:var(--dim);margin-bottom:10px">'
      + '度量词：' + esc(d.metric) + '　｜　指标点：' + esc(d.pts) + '　｜　数据来源：' + esc(d.src) + '</div>'
      + '<table class="av-tbl"><thead><tr><th style="width:34%">观测点 / 数据源</th><th class="n" style="width:11%">权重</th>'
      + '<th class="n" style="width:12%">得分</th><th class="n" style="width:12%">加权贡献</th><th class="n" style="width:31%">证据量</th></tr></thead>'
      + '<tbody>' + rows
      + '<tr class="sum"><td>该维度小计</td><td class="n">100%</td><td class="n">' + (v == null ? '—' : f1(v)) + '</td><td class="n">' + (v == null ? '—' : f1(v)) + '</td><td class="n">' + dimEvidence(d) + ' / ' + d.obs.length + ' 项有数据</td></tr>'
      + '</tbody></table>'
      + kNote
      + (d.k === 'R'
        ? '<div class="av-note">本维 10 分来自 <b>G2 内部切分</b>：课程目标 2 的 35 分没有变，其中 25 分记「预判与选择」（定价、项目题判断），10 分记「压力下的稳定性」（反复试错后的收敛、回撤期调仓）。切分依据是证据来源不同，不是把 2-8、2-9 的权重拆开——G2 整体仍挂在 2-8、2-9 上。这 10 分全部来自行为记录，每个数字都能点开看到原始操作。</div>'
        : '')
      + '</div>';
  }

  /* ---------------- 12. 达成度 ---------------- */
  function renderGoals() {
    var w = weights();
    var mine = {};
    ['K', 'D', 'R', 'E', 'S'].forEach(function (k) {
      var d = DIMS.filter(function (x) { return x.k === k; })[0];
      mine[k] = dimScore(d);
    });
    var useReal = mine.K != null && mine.D != null;
    function pick(k) { return mine[k] == null ? CLASS_AVG[k] : mine[k]; }

    var gv = {
      G1: pick('K'),
      G2: pick('D') * 25 / 35 + pick('R') * 10 / 35,
      G3: pick('E') * (state.mix / 100) + pick('S') * (1 - state.mix / 100)
    };
    var cls = { G1: CLASS_AVG.K, G2: CLASS_AVG.D * 25 / 35 + CLASS_AVG.R * 10 / 35, G3: CLASS_AVG.E * (state.mix / 100) + CLASS_AVG.S * (1 - state.mix / 100) };

    var map = {
      G1: '知识整合与高阶思维',
      G2: '风险预判与决策能力（预判 25 ＋ 韧性 10）',
      G3: '价值认同与职业伦理 ＋ 自主学习与自我管理'
    };

    q('av-goals').innerHTML = GOALS.map(function (g) {
      var v = gv[g.id], ww = w[g.id];
      var ok = v >= 65;
      return '<div class="av-goal">'
        + '<div class="gh"><b>' + esc(g.name) + '</b><span class="w">权重 ' + f1(ww) + '%</span></div>'
        + '<div class="gt">指标点 ' + g.pts + '　·　' + esc(map[g.id]) + '</div>'
        + '<div class="gv" style="color:' + (ok ? 'var(--av-good)' : 'var(--av-bad)') + '">'
        + f1(v) + '<small>%　' + (ok ? '达成（阈值 65%）' : '未达成（阈值 65%）') + '</small></div>'
        + '<div class="av-bar" style="margin-top:10px"><i style="width:' + Math.min(100, v) + '%;background:'
        + (ok ? 'var(--av-good)' : 'var(--av-bad)') + '"></i><u style="left:65%"></u></div>'
        + '<div class="av-note" style="margin-top:10px">'
        + (useReal ? '本人得分，基于本机行为事件现算。' : '本机数据不足，暂用班级示例集均分。')
        + '班级示例均分 ' + f1(cls[g.id]) + '%。'
        + (g.id === 'G3' ? '按伦理 : 自主 = ' + state.mix + ' : ' + (100 - state.mix) + ' 加权。' : '')
        + '</div>'
        + '</div>';
    }).join('');
  }

  /* ---------------- 15. 数据源状态条 ---------------- */
  function renderSrc() {
    var box = q('av-src');
    if (!box) return;
    var real = hasRealData();
    if (MODE === 'demo') {
      box.innerHTML = '<span><span class="av-dot"></span>教学大纲表1、表3 实数</span>'
        + '<span><span class="av-dot demo"></span><b>当前为示例数据集</b>：数值用于演示界面与算法，不代表任何真实学生</span>'
        + '<button type="button" class="sim-btn ghost" id="av-mode">切回真实数据</button>';
    } else {
      box.innerHTML = '<span><span class="av-dot"></span>教学大纲表1、表3 实数</span>'
        + '<span><span class="av-dot"></span>金融 2303 班 42 人</span>'
        + '<span><span class="av-dot' + (real ? '' : ' demo') + '"></span>'
        + (real
          ? '本机真实行为：<b>' + M.n + '</b> 条事件，分数实时现算'
          : '<b>本机暂无学习记录</b>：做几道题即可看到真实分数')
        + '</span>'
        + '<button type="button" class="sim-btn ghost" id="av-mode">载入示例数据</button>'
        + (real ? '<button type="button" class="sim-btn ghost" id="av-report">生成我的学情报告</button>' : '');
    }
    var btn = q('av-mode');
    if (btn) btn.onclick = function () { MODE = (MODE === 'demo' ? 'live' : 'demo'); renderAll(); };
    var rbtn = q('av-report');
    if (rbtn) rbtn.onclick = downloadReport;
  }

  /* ---------------- 16. 初始化 ---------------- */
  function renderAll() {
    M = computeM();
    if (!hasRealData()) MODE = 'demo';
    else if (MODE !== 'demo') MODE = 'live';
    renderWeights();
    renderMatrix();
    renderSrc();
    renderProfile();
  }
  renderAll();
  window.__ibankAvRefresh = renderAll;
  /* v154 只读调试接口：供验收注入 trade 事件后核对 r.trade 取数，不改动任何教案口径 */
  window.__ibankEvalDump = function () { return M; };
  /* v155 教师端专用：传入 {evs, done, wb, times, etalk} 返回五维分与证据数。
     只读计算，不改本机 M、不写 localStorage；缺项口径与页面完全一致。 */
  window.__ibankEvalCompute = function (src) {
    var Out = computeFrom(src);
    var s = scoreOut(Out);
    s.val = Out.val;
    s.ev = Out.ev;
    s.n = Out.n;
    return s;
  };

  /* 深链直达 */
  function gotoEval() {
    var b = document.querySelector('.tab-btn[data-page="p-eval"]');
    if (b) b.click();
  }
  if ((location.hash || '').indexOf('p-eval') >= 0) {
    if (document.readyState === 'complete') gotoEval();
    else window.addEventListener('load', gotoEval);
  }

  /* 子页签 */
  var tabs = document.getElementById('av-tabs');
  if (tabs) {
    tabs.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      var t = b.getAttribute('data-t');
      Array.prototype.forEach.call(tabs.querySelectorAll('button'), function (x) {
        x.classList.toggle('on', x === b);
      });
      Array.prototype.forEach.call(root.querySelectorAll('.av-blk'), function (k) {
        var show = (t === 'all') || (k.getAttribute('data-b') === t);
        if (show) k.removeAttribute('hidden'); else k.setAttribute('hidden', '');
      });
      if (t === 'p' || t === 'all') radarSVG();
    });
  }

  var mo = new MutationObserver(function () { renderProfile(); });
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });

  /* ---------------- 17. 学情报告（规则版 · 本机生成不上云） ----------------
     学生在「能力画像」页一键生成自包含 HTML 学情报告：五维 + 六模块 + 错题本 +
     学习行为 → 全部读本机数据现算；「不足与建议」由规则引擎生成（哪维低于达标线、
     哪个模块/章节薄弱 → 对应的站内补救路径），不调用大模型，保证口径与
     「待采集不算 0 分」「证据少往 50 拉」等既有规则一字不差。
     隐私口径：本机拼 HTML、本机下载，不经云端、不上传任何数据。 */
  function reportData() {
    var dw = dimWeights();
    var dims = DIMS.map(function (d) {
      return { k: d.k, short: d.short, name: d.name, score: dimScore(d), line: d.line,
        w: dw[d.k] || 0, metric: d.metric, src: d.src };
    });
    var comp = null, cw = 0, cs = 0;
    SCORED.forEach(function (d) {
      var v = dimScore(d);
      if (v == null) return;
      cs += v * (dw[d.k] || 0) / 100; cw += dw[d.k] || 0;
    });
    if (cw > 0) comp = cs / cw * 100;

    /* qa 行为：与 qa-chain.js 同一取数口径——只读 detail 里的结构化数字，不读原文 */
    var evs = ls('ibank_events_local', []);
    var qa = { n: 0, follow: 0, revise: 0, regen: 0 };
    (Array.isArray(evs) ? evs : []).forEach(function (e) {
      if (!e || e.type !== 'qa') return;
      var d2 = detOf(e);
      qa.n++;
      qa.follow += Number(d2.follow) || 0;
      qa.revise += Number(d2.revise) || 0;
      qa.regen += Number(d2.regen) || 0;
    });

    /* 错题本（排除示例错题，与 computeFrom 同口径） */
    var wb = ls('ibank_wrongbook', null);
    var items = (wb && wb.items && typeof wb.items === 'object')
      ? Object.keys(wb.items).map(function (k) { return wb.items[k]; }) : [];
    items = items.filter(function (w) { return w && !w.isSeed; });
    var byCh = {}, byCause = {};
    items.forEach(function (w) {
      var c = w.chapter || '未知章节';
      byCh[c] = byCh[c] || { total: 0, mastered: 0 };
      byCh[c].total++;
      if (w.status === 'mastered') byCh[c].mastered++;
      if (w.cause) byCause[w.cause] = (byCause[w.cause] || 0) + 1;
    });

    var chain = ls('ibank_qa_chain', []);
    var done = ls('ibank_chapter_done', {});
    var doneN = Object.keys(done).filter(function (k) { return done[k]; }).length;
    var secAll = 0;
    CHS.forEach(function (c) { secAll += num('ibank_time_' + c); });

    var mods = MODS.map(function (m) {
      return { n: m.n, v: M.val['m.' + m.n], ev: M.ev['m.' + m.n] || '', chs: m.chs };
    });
    return { dims: dims, comp: comp, quiz: { n: M.quiz, ok: M.qok },
      wb: { total: items.length, items: items, byCh: byCh, byCause: byCause },
      qa: qa, chain: Array.isArray(chain) ? chain.length : 0,
      doneN: doneN, secAll: secAll, mods: mods, events: M.n };
  }

  function reportAdvice(d) {
    var out = [];
    function push(title, body) { out.push({ t: title, b: body }); }

    /* ① 低于达标线的维度（按分数从低到高排） */
    var weak = d.dims.filter(function (x) { return x.score != null && x.line > 0 && x.score < x.line; })
      .sort(function (a, b) { return a.score - b.score; });
    weak.forEach(function (x) {
      var head = x.short + '（' + f1(x.score) + ' 分，达标线 ' + x.line + '）';
      if (x.k === 'K') {
        var wm = d.mods.filter(function (m) { return m.v != null && m.v < 60; })
          .sort(function (a, b) { return a.v - b.v; });
        var todo = d.wb.items.filter(function (w) { return w.status !== 'mastered'; }).length;
        push('补「' + head + '」',
          (wm.length
            ? '薄弱模块：' + wm.map(function (m) { return m.n + '（' + m.v + ' 分，覆盖 ' + m.chs.join('/') + '）'; }).join('、')
              + '。建议进「实务习题训练」优先重练对应章节；'
            : '各模块暂无低于 60 分的模块，但整体未过达标线。建议均衡作答各章题目；')
          + '打开「错题定位」消化在册错题' + (todo ? '（当前 ' + todo + ' 条未掌握）' : '')
          + '，错题掌握后会计入错题消化率。');
      } else if (x.k === 'D') {
        push('补「' + head + '」',
          '三条采数路径按短板补：① IPO 仿真里有低分步骤的，重走一遍「IPO 定价配售仿真」，对照每步得分复盘定价假设；'
          + '② 簿记定价偏离 1.72% 每 1bp 扣 4 分，用「债券簿记仿真」先算后改价；'
          + '③ 把 20 道比亚迪项目任务题做满并推进项目状态，一次只改一个变量体会决策含义。');
      } else if (x.k === 'E') {
        push('补「' + head + '」',
          '① 到案例库完成 1–2 张决策记录卡：书面理由写满 20 字可得满分档（不足 20 字只有 80 分档），理由要落到合规与职业伦理判断；'
          + '② 在主题讨论发 1 篇带伦理判断的帖子，系统量规会给出参考分。');
      } else if (x.k === 'S') {
        var todo2 = d.wb.items.filter(function (w) { return w.status !== 'mastered'; }).length;
        push('补「' + head + '」',
          '三条观测点按短板补：① 模块使用广度——本学期试未覆盖的模块（如宏观市场、估值实验、案例库）；'
          + '② 章节完成度——在课程学习里积累章节时长并勾选完成标记（当前 ' + d.doneN + '/8 章）；'
          + '③ 错题消化率——在「错题定位」按错因筛出高频错题重练' + (todo2 ? '（' + todo2 + ' 条待消化）' : '') + '。');
      } else if (x.k === 'R') {
        push('补「' + head + '」',
          '韧性采自行为记录：① IPO 仿真先列计算过程再提交，减少盲试（重试越多本项越低）；'
          + '② 参与「模拟交易」，在回撤 ≥3% 的交易日做出调仓决策——回撤期敢于按纪律减仓/止损会计入韧性分。');
      }
    });

    /* ② 待采集的维度：告诉学生去哪里采数，不用 0 分冒充 */
    d.dims.filter(function (x) { return x.score == null; }).forEach(function (x) {
      push('「' + x.short + '」待采集', '本维还没有可采证据，暂时不计分（不用 0 分冒充）。数据来源：' + x.src
        + '。完成对应模块的一次真实作答/仿真后，这里就会出分。');
    });

    /* ③ 错题消化（独立提醒：即使 S 维达标也值得看） */
    var digest = d.wb.total ? Math.round(d.wb.items.filter(function (w) { return w.status === 'mastered'; }).length / d.wb.total * 100) : null;
    if (digest != null && digest < 60) {
      var topCause = Object.keys(d.wb.byCause).sort(function (a, b) { return d.wb.byCause[b] - d.wb.byCause[a]; })[0];
      push('错题消化率偏低（' + digest + '%）',
        '在册错题 ' + d.wb.total + ' 条仅掌握 ' + d.wb.items.filter(function (w) { return w.status === 'mastered'; }).length
        + ' 条' + (topCause ? '，最高频错因是「' + topCause + '」' : '')
        + '。建议每周固定一次「错题定位」重练，同知识点变式题做对才算真正消化。');
    }

    /* ④ 答疑探究行为（成果链：提问 → 改问 → 迭代 → 质疑修正） */
    if (d.qa.n === 0) {
      push('还没有用过 AI 答疑', '向学伴提一个本章问题试试：追问、修改问法、质疑答案的过程都会自动留痕，进「探究成果链」，计入自主学习证据。');
    } else if (d.qa.revise === 0 && d.qa.regen === 0) {
      push('答疑中还没有迭代与质疑', '你已提问 ' + d.qa.n + ' 次但从未修改问法或重新生成。试着换一种更具体的问法、或对 AI 答案提出质疑并要求修正——这正是成果链要记录的高阶思维行为。');
    }

    /* ⑤ 做得好的给一句肯定（最多 2 条，避免报告变成表扬稿） */
    var good = d.dims.filter(function (x) { return x.score != null && x.line > 0 && x.score >= x.line; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 2);
    good.forEach(function (x) {
      push('保持：' + x.short, f1(x.score) + ' 分，已过达标线 ' + x.line + '。' + x.metric + '。');
    });

    if (!out.length) push('数据太少，先去学习', '完成几道章节习题、走一遍 IPO 仿真后再来生成报告，建议会更有针对性。');
    return out.slice(0, 10);
  }

  function buildReportHtml(d) {
    var now = new Date();
    var stamp = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2)
      + ' ' + ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
    var digest = d.wb.total
      ? Math.round(d.wb.items.filter(function (w) { return w.status === 'mastered'; }).length / d.wb.total * 100) : null;

    var dimRows = d.dims.map(function (x) {
      var st = x.score == null ? '待采集'
        : (x.line <= 0 ? '不计分' : (x.score >= x.line ? '达标' : '未达标'));
      var color = x.score == null ? '#64748b' : (x.line > 0 && x.score < x.line ? '#b91c1c' : '#0f766e');
      return '<tr><td><b>' + esc(x.name) + '</b><div class="sub">' + esc(x.metric) + '</div></td>'
        + '<td class="n" style="color:' + color + '">' + (x.score == null ? '待采集' : f1(x.score)) + '</td>'
        + '<td class="n">' + (x.line > 0 ? x.line : '—') + '</td>'
        + '<td class="n">' + (x.w ? f1(x.w) + '%' : '—') + '</td>'
        + '<td class="n">' + st + '</td></tr>';
    }).join('');

    var modRows = d.mods.map(function (m) {
      return '<tr><td>' + esc(m.n) + '<div class="sub">' + esc(m.chs.join(' / ')) + '</div></td>'
        + '<td class="n">' + (m.v == null ? '待采集' : m.v) + '</td>'
        + '<td>' + esc(m.ev) + '</td></tr>';
    }).join('');

    var chRows = Object.keys(d.wb.byCh).map(function (c) {
      var o = d.wb.byCh[c];
      return '<tr><td>' + esc(c) + '</td><td class="n">' + o.total + '</td><td class="n">' + o.mastered + '</td></tr>';
    }).join('') || '<tr><td colspan="3">错题本为空（答错题目后自动入本）</td></tr>';

    var advice = reportAdvice(d).map(function (a, i) {
      return '<li><b>' + esc(a.t) + '</b><br>' + esc(a.b) + '</li>';
    }).join('');

    var qaLine = d.qa.n === 0 ? '未使用'
      : d.qa.n + ' 次提问 · 追问 ' + d.qa.follow + ' · 改问 ' + d.qa.revise + ' · 重生成 ' + d.qa.regen;

    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<title>iBank 学情报告 ' + stamp + '</title><style>'
      + 'body{font-family:"Microsoft YaHei",system-ui,sans-serif;color:#1a2233;max-width:760px;margin:24px auto;padding:0 16px;line-height:1.6;font-size:14px}'
      + 'h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:26px 0 10px;border-left:4px solid #4f46e5;padding-left:10px}'
      + '.meta{color:#64748b;font-size:12px;margin-bottom:6px}'
      + '.kpis{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0}'
      + '.kpi{flex:1;min-width:150px;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px}'
      + '.kpi .v{font-size:22px;font-weight:700}.kpi .k{font-size:12px;color:#64748b}'
      + 'table{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0}'
      + 'th,td{border:1px solid #e2e8f0;padding:6px 9px;text-align:left;vertical-align:top}'
      + 'th{background:#f1f5f9}.n{text-align:center}.sub{color:#64748b;font-size:11px}'
      + 'ol{padding-left:20px}ol li{margin:10px 0;padding-left:6px}'
      + '.foot{margin-top:26px;padding-top:10px;border-top:1px solid #e2e8f0;color:#64748b;font-size:11px}'
      + '@media print{body{margin:0 auto}}'
      + '</style></head><body>'
      + '<h1>iBank 个人学情报告</h1>'
      + '<div class="meta">生成时间：' + esc(stamp) + ' ｜ 数据口径：本机真实行为事件现算，与「能力画像」页同源同口径</div>'
      + '<div class="kpis">'
      + '<div class="kpi"><div class="k">综合达成度</div><div class="v">' + (d.comp == null ? '待采集' : f1(d.comp)) + '</div></div>'
      + '<div class="kpi"><div class="k">作答</div><div class="v">' + d.quiz.n + '<small style="font-size:12px;color:#64748b"> 题 · 正确率 ' + (d.quiz.n ? Math.round(d.quiz.ok / d.quiz.n * 100) + '%' : '—') + '</small></div></div>'
      + '<div class="kpi"><div class="k">错题消化率</div><div class="v">' + (digest == null ? '—' : digest + '%') + '<small style="font-size:12px;color:#64748b"> ' + d.wb.total + ' 条在册</small></div></div>'
      + '<div class="kpi"><div class="k">章节完成</div><div class="v">' + d.doneN + '<small style="font-size:12px;color:#64748b">/8 章 · ' + (d.secAll / 3600).toFixed(1) + ' 小时</small></div></div>'
      + '</div>'
      + '<h2>一、五维达成明细</h2>'
      + '<table><thead><tr><th style="width:34%">维度（达标线按教学大纲）</th><th class="n">得分</th><th class="n">达标线</th><th class="n">权重</th><th class="n">状态</th></tr></thead>'
      + '<tbody>' + dimRows + '</tbody></table>'
      + '<h2>二、六个业务模块掌握度</h2>'
      + '<table><thead><tr><th style="width:30%">模块</th><th class="n">得分</th><th>证据</th></tr></thead>'
      + '<tbody>' + modRows + '</tbody></table>'
      + '<h2>三、错题分布</h2>'
      + '<table><thead><tr><th>章节</th><th class="n">在册</th><th class="n">已消化</th></tr></thead>'
      + '<tbody>' + chRows + '</tbody></table>'
      + '<h2>四、不足与建议</h2>'
      + '<ol>' + advice + '</ol>'
      + '<h2>五、学习行为留痕</h2>'
      + '<table><tbody>'
      + '<tr><td>AI 答疑探究（成果链）</td><td>' + esc(qaLine) + '</td></tr>'
      + '<tr><td>已保存的成果链</td><td>' + d.chain + ' 条（本机）</td></tr>'
      + '<tr><td>行为事件总数</td><td>' + d.events + ' 条</td></tr>'
      + '</tbody></table>'
      + '<div class="foot">本报告由本机学习行为数据现算生成，全程未经过云端、未上传任何数据；「待采集」表示证据不足暂不计分，不用 0 分冒充。'
      + '建议部分由规则引擎按「低于达标线 / 薄弱模块 / 错题消化 / 探究行为」四类生成，与教学大纲口径一致。打印本页即可存档（Ctrl+P）。</div>'
      + '</body></html>';
  }

  function downloadReport() {
    if (MODE === 'demo') {
      try { if (typeof ibankToast === 'function') ibankToast('当前为示例数据，切回真实数据后再生成报告'); } catch (e) {}
      return;
    }
    var data = reportData();
    var html = buildReportHtml(data);
    try {
      var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'iBank学情报告-' + new Date().toISOString().slice(0, 10) + '.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      try { if (typeof ibankToast === 'function') ibankToast('学情报告已生成（仅本机，未上传云端）'); } catch (e) {}
    } catch (e) { /* 隐私模式 Blob 受限：静默降级，不影响页面 */ }
  }

  /* 只读测试钩子：供验收核对报告取数，不改任何状态 */
  window.__ibankReportDump = function () { return reportData(); };
})();
