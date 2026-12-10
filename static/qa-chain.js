/* ===================================================================
   探究成果链（专家建议④ · v141）
   —— 把「提问 → 改问 → 迭代 → 质疑修正」这条链做成看得见、可保存、
      可回放、可删除的产物。
   —— 两层数据，隐私口径分明：
      ① 过程统计：只读本机 ibank_events_local 里 qa 事件的结构化数字
         （q_len / turn / follow / revise / regen / sid，v140 已埋），
         全程不读、不存提问原文；云端也只收这些数字。
      ② 对话原文：只有学生主动点「保存这一轮」才从 window.__ibankQaDump()
         取走当前对话快照，落到本机 ibank_qa_chain；随时可删、可导出。
   —— 面板容器在 index.html 里带 data-i18n-skip：展示的是学生自己的
      中文原文，不参与英文翻译；本文件文案也只走中文，不做双语表。
   —— 纯本机、不碰云端、不改数据库；失败一律静默降级，不影响答疑主流程。
   =================================================================== */
(function () {
  'use strict';

  var root = document.getElementById('qc-panel');
  if (!root) return;

  var STORE = 'ibank_qa_chain';        // 学生主动保存的对话原文（本机）
  var RVKEY = 'ibank_qa_review';       // v154：学生显式提交的质疑/修正（本机）
  var SHKEY = 'ibank_qa_share';        // v156：教师可见摘要的授权状态（本机，可撤销）
  var SMKEY = 'ibank_qa_summary';      // v172：学生自写的探究小结（本机，授权后随统计上传）
  var EVKEY = 'ibank_events_local';    // 行为埋点（本机镜像，只读统计）
  var MAX_ITEMS = 30;                  // 最多留 30 条成果链，防本机膨胀
  /* v172：小结是学生自己的反思产出，不是 AI 对话原文、不是原始提问原文。
     两个下拉标签用中文存（与成果链原文同口径，面板 data-i18n-skip 不翻译学生 UGC）。 */
  var WHY_OPTS = ['', '问得太宽', '说法不准', '想换个角度', 'AI 答偏了'];
  var DOUBT_OPTS = ['', '算错了', '依据不足', '口径不符', '逻辑不通', '没答到点上'];

  function q(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function toast(s) { try { if (typeof ibankToast === 'function') ibankToast(s); } catch (e) {} }
  /* v154：面板带 data-i18n-skip，双语由本模块自己按 <html lang> 渲染；
     中文态文案与 v141 断言逐字一致，英文态只在这些节点上生效。 */
  function L(zh, en) { return document.documentElement.lang === 'en' ? en : zh; }
  function reviews() { var a = ls(RVKEY, []); return Array.isArray(a) ? a : []; }
  function saveReviews(a) { try { localStorage.setItem(RVKEY, JSON.stringify(a.slice(-200))); } catch (e) {} }
  function fmt(ts) {
    try { var d = new Date(ts); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2)
      + '-' + ('0' + d.getDate()).slice(-2) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
    catch (e) { return ''; }
  }

  /* ---------- ① 过程统计：只读 qa 埋点里的数字 ---------- */
  function qaEvents() {
    var evs = ls(EVKEY, []);
    if (!Array.isArray(evs)) return [];
    return evs.filter(function (e) { return e && e.type === 'qa'; });
  }
  /* v175：智能体工具调用（tool_used）独立于 qa 事件统计——不混进提问次数，
     只记次数；detail 里的工具名只用于 E 维证据串，本模块不读、不展示原文。 */
  function toolEvents() {
    var evs = ls(EVKEY, []);
    if (!Array.isArray(evs)) return [];
    return evs.filter(function (e) { return e && e.type === 'tool_used'; });
  }
  function parseDetail(e) {
    if (!e || !e.detail) return {};
    try { return JSON.parse(e.detail); } catch (x) { return {}; }
  }
  function stats() {
    var evs = qaEvents(), s = {
      n: evs.length, turns: 0, follow: 0, revise: 0, regen: 0,
      lenSum: 0, sids: {}, lastTs: 0
    };
    evs.forEach(function (e) {
      var d = parseDetail(e);
      // 平均「提问」字数只取 q_len（v140 埋的结构化数字），不读任何原文；
      // e.chars 是回答字数，语义不同，不计入这里。
      var ql = typeof d.q_len === 'number' ? d.q_len : parseInt(d.q_len, 10);
      if (isFinite(ql)) s.lenSum += ql;
      if (d.turn === 1 || d.turn === '1') s.turns++;
      if (d.follow === 1 || d.follow === '1') s.follow++;
      if (d.regen === 1 || d.regen === '1') s.regen++;
      // revise 是与上一问的相似度 0-100：>=50 视为「在上一问基础上改问重提」
      var rv = typeof d.revise === 'number' ? d.revise : parseInt(d.revise, 10);
      if (rv >= 50) s.revise++;
      if (d.sid) s.sids[String(d.sid)] = 1;
      if (e.ts > s.lastTs) s.lastTs = e.ts;
    });
    s.sessions = Object.keys(s.sids).length;
    s.avgQ = s.n ? Math.round(s.lenSum / s.n) : 0;
    s.toolN = toolEvents().length;   // v175：智能体工具调用次数（独立于提问统计）
    return s;
  }

  function renderStats() {
    var s = stats(), box = q('qc-stats');
    if (!box) return;
    var cards = [
      { k: L('累计提问', 'Questions'), v: s.n, u: L('次', 'x') },
      { k: L('学习会话', 'Sessions'), v: s.sessions, u: L('段', 'sess') },
      { k: L('追问', 'Follow-ups'), v: s.follow, u: L('次', 'x') },
      { k: L('改问重提', 'Rephrased'), v: s.revise, u: L('次', 'x') },
      { k: L('要求重生成', 'Regenerated'), v: s.regen, u: L('次', 'x') },
      { k: L('工具调用', 'Tool calls'), v: s.toolN, u: L('次', 'x') },
      { k: L('平均提问', 'Avg. length'), v: s.avgQ, u: L('字', 'chars') }
    ];
    box.innerHTML = cards.map(function (c) {
      return '<div class="qc-stat"><div class="qc-stat-v">' + c.v + '<small>' + c.u + '</small></div>'
        + '<div class="qc-stat-k">' + esc(c.k) + '</div></div>';
    }).join('');

    var badge = q('qc-badge'), sub = q('qc-sum-sub');
    if (badge) badge.textContent = s.n ? (s.n + (L(' 次提问留痕', ' answers logged'))) : L('尚无记录', 'No records yet');
    if (sub) sub.textContent = s.n
      ? L('已留痕 ' + s.n + ' 次 · ' + s.sessions + ' 段会话 · 追问 ' + s.follow + ' 次 · 改问 ' + s.revise + ' 次',
         s.n + ' logged · ' + s.sessions + ' sessions · ' + s.follow + ' follow-ups · ' + s.revise + ' rephrasings')
      : L('提问 → 改问 → 迭代 → 质疑修正，全过程留痕',
         'Ask → rephrase → iterate → challenge: the whole chain, visible');

    var dim = q('qc-dim');
    if (dim) {
      if (!s.n) {
        dim.innerHTML = '<div class="qc-dim-empty">' + L('还没有提问记录。去上面问一个问题，回来就能看到过程统计。',
          'No questions logged yet. Ask one above, then come back to see your process log.') + '</div>';
      } else {
        var parts = [];
        if (s.follow) parts.push(L('有 <b>' + s.follow + '</b> 次追问——你在沿着同一个问题深挖',
          '<b>' + s.follow + '</b> follow-ups — you dug deeper into the same question'));
        if (s.revise) parts.push(L('有 <b>' + s.revise + '</b> 次改问重提——你在调整提问方式而不是照单全收',
          '<b>' + s.revise + '</b> rephrasings — you adjusted how you ask instead of accepting the first answer'));
        if (s.regen) parts.push(L('有 <b>' + s.regen + '</b> 次要求重生成——你对答案提出了质疑',
          '<b>' + s.regen + '</b> regenerations — you challenged the answer'));
        if (s.toolN) parts.push(L('AI 自主调用了 <b>' + s.toolN + '</b> 次投行计算工具——每一步依据都可在回答的「依据与过程」里回看',
          'The AI made <b>' + s.toolN + '</b> tool calls on its own — each step is reviewable under “Evidence & process”'));
        dim.innerHTML = '<div class="qc-dim-h">' + L('从数字看你的探究习惯', 'Your inquiry habits in numbers') + '</div><div class="qc-dim-b">'
          + (parts.length ? parts.join(L('；', '; ')) + L('。', '.') : L('目前是单轮提问，试着追问一句或换个说法再问，过程留痕会更丰富。',
             'Single-turn so far. Try a follow-up or rephrase the question to make your chain richer.'))
          + '</div>';
      }
    }
  }

  /* ---------- ② 对话原文：仅学生主动保存 ---------- */
  function items() { var a = ls(STORE, []); return Array.isArray(a) ? a : []; }
  function saveItems(a) { try { localStorage.setItem(STORE, JSON.stringify(a.slice(-MAX_ITEMS))); } catch (e) { toast('保存失败：本机存储空间不足'); } }

  function renderList() {
    var box = q('qc-list'), arr = items();
    if (!box) return;
    if (!arr.length) {
      box.innerHTML = '<div class="qc-empty">' + L('还没有保存的成果链。上面的对话问完后，点「保存这一轮对话」把原文存到这里——不点就不存。',
        'No saved chain yet. After a conversation, tap “Save this conversation” to keep the transcript here — nothing is stored unless you do.') + '</div>';
      return;
    }
    box.innerHTML = arr.map(function (it, i) {
      var turns = (it.items || []).filter(function (m) { return m.role === 'user'; }).length;
      return '<details class="qc-item" data-i="' + i + '">'
        + '<summary><span class="qc-i-no">#' + (arr.length - i) + '</span>'
        + '<span class="qc-i-t">' + esc(it.title || ('第 ' + turns + ' 轮探究')) + '</span>'
        + '<span class="qc-i-meta">' + turns + ' 轮 · ' + fmt(it.ts) + '</span></summary>'
        + '<div class="qc-i-body">' + (it.items || []).map(function (m) {
            return '<div class="qc-msg ' + (m.role === 'user' ? 'u' : 'b') + '"><span class="qc-who">'
              + (m.role === 'user' ? '我' : 'AI 学伴') + '</span><div class="qc-txt">' + esc(m.content) + '</div></div>';
          }).join('') + '</div></details>';
    }).join('');
  }

  /* ---------- ③ 显式质疑 / 修正（v154） ---------- */
  function ensureReviewSection() {
    var body = root.querySelector('.qc-body');
    if (!body || q('qc-review-sec')) return;
    var sec = document.createElement('div');
    sec.className = 'qc-sec'; sec.id = 'qc-review-sec';
    sec.innerHTML = '<h4 id="qc-rv-h"></h4>'
      + '<div class="qc-rv-intro" id="qc-rv-intro"></div>'
      + '<div class="qc-reviews" id="qc-reviews"></div>';
    body.appendChild(sec);
  }

  function renderReviews() {
    var box = q('qc-reviews'); if (!box) return;
    var arr = reviews();
    if (!arr.length) {
      box.innerHTML = '<div class="qc-empty">' + L('还没有质疑或修正记录。在 AI 回答下方点「⚑ 质疑」或「✎ 修正」，写下理由即可留痕。',
        'No challenges or fixes yet. Tap “⚑ Challenge” or “✎ Revise” under an AI answer and write your reason.') + '</div>';
      return;
    }
    box.innerHTML = arr.slice().reverse().map(function (r) {
      var t = r.type === 'revise' ? L('修正', 'Fix') : L('质疑', 'Challenge');
      return '<div class="qc-rv"><div class="qc-rv-h"><span class="qc-rv-tag">' + esc(t)
        + '</span><span class="qc-rv-ts">' + fmt(r.ts) + '</span></div>'
        + '<div class="qc-rv-b">' + esc(r.reason) + '</div></div>';
    }).join('');
  }

  /* ---------- v172 探究小结：学生自写反思，本机保存；授权后随统计上传 ---------- */
  function summary() {
    var v = ls(SMKEY, null);
    return (v && typeof v === 'object' && !Array.isArray(v)) ? v : null;
  }
  function saveSummary(v) {
    try {
      if (v) localStorage.setItem(SMKEY, JSON.stringify(v));
      else localStorage.removeItem(SMKEY);
      return true;
    } catch (e) { toast(L('保存失败：本机存储空间不足', 'Save failed: local storage is full')); return false; }
  }
  function fillSelect(sel, opts, cur) {
    if (!sel) return;
    sel.innerHTML = opts.map(function (o) {
      return '<option value="' + esc(o) + '"' + (o === cur ? ' selected' : '') + '>' + esc(o || L('（未选择）', '(none)')) + '</option>';
    }).join('');
  }
  function renderSummary() {
    var s = summary();
    var goal = q('qc-sm-goal'), why = q('qc-sm-why'), doubt = q('qc-sm-doubt'), take = q('qc-sm-takeaway');
    if (goal) goal.value = s ? (s.goal || '') : '';
    if (take) take.value = s ? (s.takeaway || '') : '';
    fillSelect(why, WHY_OPTS, s ? s.why : '');
    fillSelect(doubt, DOUBT_OPTS, s ? s.doubt : '');
    var st = q('qc-sm-state');
    if (st) st.textContent = s
      ? L('已保存 · ' + fmt(s.ts) + ' · 授权后老师可见这段小结', 'Saved ' + fmt(s.ts) + ' — visible to your teacher once you consent')
      : L('尚未填写。这段小结由你自己写，老师看到的不是 AI 原文。', 'Not written yet. This is your own reflection, not the AI transcript.');
  }
  function saveSummaryFromForm() {
    var goal = q('qc-sm-goal'), take = q('qc-sm-takeaway');
    var g = String((goal && goal.value) || '').trim().slice(0, 60);
    var t = String((take && take.value) || '').trim().slice(0, 200);
    var why = String((q('qc-sm-why') && q('qc-sm-why').value) || '').slice(0, 20);
    var doubt = String((q('qc-sm-doubt') && q('qc-sm-doubt').value) || '').slice(0, 20);
    if (!g && !t) { toast(L('至少写一句小结再保存', 'Write at least one line before saving')); return false; }
    var prev = summary();
    var rec = { ts: Date.now(), goal: g, why: why, doubt: doubt, takeaway: t, rev: (prev ? (prev.rev || 1) + 1 : 1) };
    if (!saveSummary(rec)) return false;
    renderSummary();
    resyncShare();
    toast(L('小结已保存到本机', 'Summary saved on this device'));
    return true;
  }
  function clearSummary() {
    if (!summary()) { toast(L('还没有小结可删除', 'No summary to delete')); return false; }
    if (!window.confirm(L('确定删除这段探究小结吗？本机删除；已上传的快照会在下次续传时更新。',
      'Delete this reflection? It is removed locally; the shared snapshot updates on next sync.'))) return false;
    saveSummary(null);
    renderSummary();
    resyncShare();
    toast(L('小结已删除', 'Summary deleted'));
    return true;
  }
  /* 打包成 JSON 字符串交给 track 的 detail（app-auth 只对 sum 放宽到 500）。
     总长限 400 留足余量；不含 AI 回答、原始提问或质疑理由原文。 */
  function summaryWire() {
    var s = summary(); if (!s) return '';
    var pkg = { g: (s.goal || '').slice(0, 60), w: (s.why || '').slice(0, 20),
      d: (s.doubt || '').slice(0, 20), t: (s.takeaway || '').slice(0, 200), ts: s.ts || 0 };
    return JSON.stringify(pkg).slice(0, 400);
  }

  function applyLabels() {
    var h4 = root.querySelectorAll('.qc-sec h4');
    if (h4[0]) h4[0].innerHTML = L('① 过程统计 <span class="qc-tag">自动 · 只记数字</span>',
      '① Process log <span class="qc-tag">Automatic · numbers only</span>');
    if (h4[1]) h4[1].innerHTML = L('② 我的成果链 <span class="qc-tag">主动保存 · 可删</span>',
      '② My chain <span class="qc-tag">Saved by you · deletable</span>');
    var sh = q('qc-share-h');
    if (sh) sh.innerHTML = L('④ 教师可见摘要 <span class="qc-tag">主动授权 · 可撤销</span>',
      '④ Teacher-visible summary <span class="qc-tag">user-consented · revocable</span>');
    var smh = q('qc-summary-h');
    if (smh) smh.innerHTML = L('探究小结 <span class="qc-tag">自写 · 可编辑</span>',
      'My reflection <span class="qc-tag">your words · editable</span>');
    var smlead = q('qc-sm-lead');
    if (smlead) smlead.textContent = L(
      '用自己的话写：我想弄清什么、为什么改问、质疑了哪类问题、最后得出什么结论。这是你自己的思考产出——不是 AI 原文，也不是原始提问；请勿写姓名学号。授权后老师能看到这段文字。',
      'In your own words: what you wanted to find out, why you rephrased, what kind of answer you challenged, and what you concluded. This is your own reflection — not the AI transcript and not your raw question. Please do not include personal details. Once you consent, your teacher can read it.');
    var h3 = q('qc-rv-h');
    if (h3) h3.innerHTML = L('③ 质疑与修正 <span class="qc-tag">显式留痕 · 本机</span>',
      '③ Challenges & fixes <span class="qc-tag">Explicit · on this device</span>');
    var intro = q('qc-rv-intro');
    if (intro) intro.textContent = L('对答案不同意？点一下、写清楚理由——这条链才算真正经过你的思考。',
      'Disagree with an answer? Say so, and explain why — that is what turns a transcript into your own chain.');
    var lead = root.querySelector('.qc-lead');
    if (lead) lead.innerHTML = L(
      '系统只自动记录<b>次数与轮次</b>（不问你写了什么）；<b>对话原文只有你自己点「保存这一轮」才会存到本机</b>，随时可删、可导出。<b>你可以另写一段「探究小结」</b>——那是你自己的话，授权后才给老师看；AI 对话原文与质疑理由原文不上传。',
      'The system logs <b>counts and turns only</b> (not what you wrote); <b>the transcript is saved to this device only when you tap “Save this conversation”</b>, and can be deleted or exported any time. <b>You can also write a reflection in your own words</b> — shared only if you consent; the AI transcript and your challenge reasons are never uploaded.');
    var st = q('qc-save'), ex = q('qc-export'), cl = q('qc-clear');
    if (st) st.textContent = L('保存这一轮对话', 'Save this conversation');
    if (ex) ex.textContent = L('导出成果链', 'Export chain');
    if (cl) cl.textContent = L('清空', 'Clear');
    var tt = root.querySelector('.qc-sum-t');
    if (tt) tt.textContent = L('探究成果链', 'Inquiry chain');
    renderShare();
  }

  /* ---------- v156 ④ 教师可见摘要：学生主动授权，只传数字 ---------- */
  function shared() { return ls(SHKEY, null); }
  /* v157：把当前统计压成一份脱敏快照（数字 + 指纹）。指纹用于「数字变了才续传」。 */
  function sharePayload(s, rv) {
    var ch = rv.filter(function (r) { return r.type === 'challenge'; }).length;
    var fx = rv.filter(function (r) { return r.type === 'revise'; }).length;
    var sm = summaryWire();
    /* v172：小结内容变了也要续传（学生改了结论但数字没动的情况）。
       只在学生真写了小结时才追加第 9 段——没写小结时 sig 与 v140 起的 8 段格式
       逐字节一致，老快照与既有断言都不受影响。 */
    var parts = [s.n, s.follow, s.revise, s.regen, ch, fx, s.sessions, s.avgQ];
    /* v175：工具调用次数进指纹，学生仅调用工具（提问数不变）时也能续传给教师。
       放末尾且只加一段，v172 的小结段逻辑不变。 */
    parts.push(s.toolN || 0);
    if (sm) parts.push(sm.length + ':' + sm.slice(-24));
    return { ch: ch, fx: fx, sum: sm, sig: parts.join('|') };
  }
  /* v157：授权状态下新提问 / 新质疑后自动续传最新快照（仍只传数字，原文不出本机）。
     教师端按学生取最新一条，旧快照自动被覆盖，不会重复累加。60 秒节流防刷事件表。 */
  var lastResync = 0;
  function resyncShare() {
    var v = shared(); if (!v) return;
    var now = Date.now();
    if (now - lastResync < 60000) return;
    var s = stats(), rv = reviews(), pl = sharePayload(s, rv);
    if (pl.sig === v.sig) return;
    lastResync = now;
    if (typeof window.__ibankTrack === 'function') {
      try {
        window.__ibankTrack('qa_share', {
          n: s.n, turns: s.turns, follow: s.follow, revise: s.revise, regen: s.regen,
          challenge: pl.ch, fix: pl.fx, sessions: s.sessions, avgq: s.avgQ, rv: rv.length,
          tools: s.toolN || 0,
          sum: pl.sum || undefined
        });
      } catch (e) { /* 上报失败不影响本机授权状态 */ }
    }
    try { localStorage.setItem(SHKEY, JSON.stringify({ ts: now, n: s.n, sig: pl.sig })); } catch (e) {}
    renderShare();
  }
  function renderShare() {
    var btn = q('qc-share'), state = q('qc-share-state'), note = q('qc-share-note');
    if (note) note.textContent = L(
      '默认不上传。授权后把提问等次数，连同你写的「探究小结」发给教师看板；AI 对话原文与质疑理由原文永远只在本机。',
      'Off by default. Once authorized, your counts plus the reflection you wrote reach the teacher dashboard. The AI transcript and your challenge reasons stay on this device.');
    if (!btn) return;
    var on = !!shared();
    btn.textContent = on ? L('撤销授权', 'Revoke access') : L('授权上传脱敏摘要', 'Share anonymized summary');
    btn.classList.toggle('primary', !on);
    if (state) {
      var v = shared();
      state.textContent = on
        ? L('已授权 · ' + fmt(v.ts) + ' 上传，教师可见统计与你写的小结', 'Shared ' + fmt(v.ts) + ' — teacher sees counts and your reflection')
        : L('未授权 · 教师看不到你的成果链', 'Not shared — your chain is invisible to the teacher');
    }
  }
  window.__ibankQaShare = function () {
    var btn = q('qc-share');
    if (!btn) return false;
    if (shared()) {
      try { localStorage.removeItem(SHKEY); } catch (e) {}
      renderShare();
      toast(L('已撤销授权，教师端不再显示你的摘要', 'Access revoked — your summary is no longer shown'));
      return true;
    }
    var s = stats(), rv = reviews(), pl = sharePayload(s, rv);
    if (!s.n && !rv.length) { toast(L('还没有提问记录，无需授权', 'Nothing to share yet')); return false; }
    /* 只发数字：次数、字数、会话数。理由原文与对话原文一律不进 detail。 */
    if (typeof window.__ibankTrack === 'function') {
      try {
        window.__ibankTrack('qa_share', {
          n: s.n, turns: s.turns, follow: s.follow, revise: s.revise, regen: s.regen,
          challenge: pl.ch, fix: pl.fx, sessions: s.sessions, avgq: s.avgQ, rv: rv.length,
          tools: s.toolN || 0,
          sum: pl.sum || undefined
        });
      } catch (e) { /* 上报失败不阻断授权状态 */ }
    }
    try { localStorage.setItem(SHKEY, JSON.stringify({ ts: Date.now(), n: s.n, sig: pl.sig })); } catch (e) {}
    renderShare();
    toast(L('已授权上传脱敏摘要，随时可撤销', 'Summary shared — you can revoke any time'));
    return true;
  };

  /* 供答疑页「⚑ 质疑 / ✎ 修正」按钮调用：理由只落本机，云端只收长度数字。 */
  window.__ibankQaReviewSave = function (type, reason, aid, qLen, aLen) {
    reason = String(reason || '').trim();
    if (reason.length < 4) { toast(L('理由至少写 4 个字', 'Please write at least 4 characters')); return false; }
    var rec = {
      ts: Date.now(), type: type === 'revise' ? 'revise' : 'challenge',
      aid: aid || 0, reason: reason.slice(0, 600), q_len: qLen || 0, a_len: aLen || 0,
      sid: (window.__ibankSess && window.__ibankSess.sid && window.__ibankSess.sid()) || ''
    };
    var arr = reviews(); arr.push(rec); saveReviews(arr);
    if (typeof window.__ibankTrack === 'function') {
      try {
        window.__ibankTrack('qa_review', {
          typ: rec.type === 'challenge' ? 1 : 2,
          reason_len: rec.reason.length, q_len: rec.q_len, a_len: rec.a_len, sid: rec.sid
        });
      } catch (e) { /* 上报失败不阻断本地留痕 */ }
    }
    renderReviews(); renderStats();
    resyncShare();   // v157：质疑/修正计数变了，已授权就把最新数字续传给教师端
    toast(rec.type === 'challenge'
      ? L('已记录质疑，可在成果链查看', 'Challenge saved — see it in your inquiry chain')
      : L('已记录修正，可在成果链查看', 'Revision saved — see it in your inquiry chain'));
    return true;
  };

  function bind() {
    var save = q('qc-save'), exp = q('qc-export'), clear = q('qc-clear'), share = q('qc-share');
    if (share) share.addEventListener('click', window.__ibankQaShare);
    var smSave = q('qc-sm-save'), smClear = q('qc-sm-clear');
    if (smSave) smSave.addEventListener('click', saveSummaryFromForm);
    if (smClear) smClear.addEventListener('click', clearSummary);
    if (save) save.addEventListener('click', function () {
      var dump = (typeof window.__ibankQaDump === 'function') ? window.__ibankQaDump() : [];
      var u = dump.filter(function (m) { return m.role === 'user'; });
      if (!u.length) { toast('当前还没有对话可保存，先问一个问题'); return; }
      var s = stats();
      var rec = {
        ts: Date.now(), sid: (window.__ibankSess && window.__ibankSess.sid && window.__ibankSess.sid()) || '',
        title: (u[0].content || '').slice(0, 28),
        turns: u.length,
        meta: { follow: s.follow, revise: s.revise, regen: s.regen },
        items: dump
      };
      var arr = items(); arr.push(rec); saveItems(arr);
      var panel = q('qc-panel'); if (panel) panel.open = true;
      renderList(); renderStats();
      toast('已保存到我的成果链（仅本机），可随时删除或导出');
    });

    if (exp) exp.addEventListener('click', function () {
      var arr = items();
      if (!arr.length && !reviews().length) { toast(L('还没有保存的成果链', 'No saved chain yet')); return; }
      var md = ['# 探究成果链 / Inquiry chain', '', L('> 导出时间：', '> Exported: ') + fmt(Date.now()) + '　' + L('共', '') + ' ' + arr.length + ' ' + L('条', 'items'), ''];
      arr.forEach(function (it, idx) {
        md.push('## ' + (idx + 1) + '. ' + (it.title || '第 ' + it.turns + ' 轮探究'));
        md.push('-' + fmt(it.ts) + ' · ' + it.turns + ' 轮对话', '');
        (it.items || []).forEach(function (m) {
          md.push('**' + (m.role === 'user' ? '我' : 'AI 学伴') + '：**');
          md.push(String(m.content || '').trim(), '');
        });
      });
      var rvs = reviews();
      if (rvs.length) {
        md.push('## ' + L('质疑与修正 / Challenges & fixes', 'Challenges & fixes'), '');
        rvs.forEach(function (r, i) {
          md.push((i + 1) + '. ' + (r.type === 'revise' ? L('修正', 'Fix') : L('质疑', 'Challenge'))
            + ' · ' + fmt(r.ts));
          md.push('   ' + String(r.reason || '').trim(), '');
        });
      }
      try {
        var blob = new Blob([md.join('\n')], { type: 'text/markdown;charset=utf-8' });
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = 'iBank-探究成果链-' + new Date().toISOString().slice(0, 10) + '.md';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        toast('成果链已导出为 Markdown');
      } catch (e) { toast('导出失败：' + (e && e.message ? e.message : '未知错误')); }
    });

    if (clear) clear.addEventListener('click', function () {
      if (!items().length && !reviews().length) { toast(L('成果链已经是空的', 'The chain is already empty')); return; }
      if (!window.confirm(L('确定清空本机的全部成果链（含质疑与修正）吗？此操作不可撤销（云端不受影响）。',
        'Clear the entire chain on this device (including challenges and fixes)? This cannot be undone; the cloud is unaffected.'))) return;
      try { localStorage.removeItem(STORE); localStorage.removeItem(RVKEY); } catch (e) {}
      renderList(); renderReviews(); renderStats(); toast(L('已清空本机成果链', 'Local chain cleared'));
    });

    var panel = q('qc-panel');
    if (panel) panel.addEventListener('toggle', function () { if (panel.open) { renderStats(); renderList(); renderReviews(); } });
  }

  function renderAll() { renderStats(); renderList(); renderReviews(); renderSummary(); }
  ensureReviewSection();
  applyLabels();
  bind();
  renderAll();
  // v170：打开页面即续传 —— 已授权且数字有变时自动补传最新脱敏快照。
  // 此前续传只挂在「答疑发送成功」与「质疑/修正保存」两个时机，学生若长期不再提问，
  // 云端最新快照可能停在旧版（v156 时代 detail 被网关摘掉的空快照）上，
  // 教师端「授权摘要」就一直显示 0。resyncShare 自带 sig 比对 + 60 秒节流，
  // 反复加载/刷新不会刷事件表，数字没变就一秒安静返回。
  try { resyncShare(); } catch (e) {}
  try { window.addEventListener('ibk:lang', function () { applyLabels(); renderAll(); }); } catch (e) {}
  // 供外部（答疑发送成功后）刷新统计，也供验收脚本调用；
  // v157：resync 供答疑发送成功后调用 —— 已授权且数字有变时自动续传快照
  window.__ibankQaChain = {
    refresh: renderAll, resync: resyncShare, stats: stats,
    count: function () { return items().length; },
    /* v172：供验收与调试的只读/受控接口；save 签名与界面按钮同口径 */
    summary: summary, summaryWire: summaryWire,
    saveSummary: saveSummaryFromForm, clearSummary: clearSummary
  };
})();
