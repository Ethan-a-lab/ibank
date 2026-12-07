/* ===================================================================
   课堂作答 · 学生端（v173 · 专家建议③过程性评价 / ④成果链）
   ------------------------------------------------------------
   一条记录 = 一名学生对一道题的一次作答 + 教师的一次批阅。
   依赖 db/qa_answers.sql 建的表；复用 app-auth.js 暴露的 __ibankCloud，
   绝不另起 cloudbase.init —— 新实例的匿名会话不同，写表会被 RLS 拒。

   隐私口径（与 qa-chain.js 一致）：
     · 作答正文只有作者本人和教师可读（RLS select 限定），同学互不可见；
     · 教师评语只在学生自己的界面显示，不进 events；
     · 回流五维只上报 {score, n} 两个数字，走 __ibankTrack('answer_scored')，
       E 维 e.case 观测点据此出分，权重与推导表零改动。

   双语：面板容器带 data-i18n-skip（内容是学生自己写的中文 UGC），
   标签由本模块按 <html lang> 自渲染，并监听 ibk:lang。
   =================================================================== */
(function () {
  'use strict';

  var root = document.getElementById('qa-answer-box');
  if (!root) return;

  var LS_SIG = 'ibank_answer_score_sig';   // 上次回流五维的签名，防止重复埋点
  var state = { uid: '', prof: null, rows: [], busy: false, loaded: false };

  function q(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function L(zh, en) { return document.documentElement.lang === 'en' ? en : zh; }
  function cloud() { return window.__ibankCloud || null; }
  function db() { var c = cloud(); return c ? c.db : null; }
  function toast(s) { try { if (typeof ibankToast === 'function') ibankToast(s); } catch (e) {} }
  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function setLs(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmt(s) {
    if (!s) return '';
    var t = new Date(s).getTime();
    if (isNaN(t)) return '';
    var o = new Date(t);
    return (o.getMonth() + 1) + '-' + pad(o.getDate()) + ' ' + pad(o.getHours()) + ':' + pad(o.getMinutes());
  }

  /* ---------- 身份：只读复用 app-auth 的会话，不新开实例 ---------- */
  async function loadIdentity() {
    var c = cloud();
    if (!c || c.offline) return;
    try {
      var s = await c.auth.getSession();
      state.uid = s && s.data && s.data.session && s.data.session.user ? s.data.session.user.id : '';
    } catch (e) { state.uid = ''; }
    if (!state.uid) { state.prof = null; return; }
    try {
      var r = await c.db.from('profiles').select('role, name, class_name').eq('id', state.uid);
      var row = (r && r.data && r.data[0]) || null;
      state.prof = row ? { role: row.role || 'student', name: row.name || '', class_name: row.class_name || '' }
        : { role: 'student', name: '', class_name: '' };
    } catch (e) { state.prof = { role: 'student', name: '', class_name: '' }; }
  }

  function askLogin() {
    if (typeof window.__ibankAskLogin === 'function') {
      window.__ibankAskLogin(L('提交作答需要登录：登录后你的回答才会记在你名下，也只有你和老师能看到。',
        'Sign in to submit: your answer will be saved under your name, visible only to you and your teacher.'));
    } else { toast(L('请先登录', 'Please sign in first')); }
  }

  /* ---------- 取数：只读自己的行，RLS 保证教师之外看不到别人的 ---------- */
  async function load() {
    var d = db();
    if (!d || !state.uid) { state.rows = []; render(); return; }
    try {
      var r = await d.from('qa_answers').select('*').eq('uid', state.uid).order('updated_at', { ascending: false }).limit(200);
      state.rows = (r && r.data) || [];
    } catch (e) {
      state.rows = [];
      toast(L('作答读取失败（可能还没建表），请联系老师', 'Could not load answers — the table may not exist yet'));
    }
    state.loaded = true;
    render();
    reportScore();
  }

  /* ---------- 教师评分回流五维：只传数字，签名去重 ---------- */
  function reportScore() {
    var scored = state.rows.filter(function (r) { return typeof r.score === 'number' && r.score >= 0 && r.score <= 100; });
    if (!scored.length) return;
    // 每题取最新一稿（数组按 updated_at 倒序，先出现的即最新）
    var seen = {}, vals = [];
    scored.forEach(function (r) {
      var k = String(r.prompt || r.id);
      if (seen[k]) return;
      seen[k] = 1;
      vals.push(r.score);
    });
    if (!vals.length) return;
    var avg = Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length);
    var sig = avg + '|' + vals.length;
    if (sig === ls(LS_SIG, '')) return;
    setLs(LS_SIG, sig);
    if (typeof window.__ibankTrack === 'function') {
      try { window.__ibankTrack('answer_scored', { score: avg, n: vals.length }); } catch (e) {}
    }
    if (typeof window.__ibankAvRefresh === 'function') { try { window.__ibankAvRefresh(); } catch (e) {} }
  }

  /* ---------- 提交 / 修订 ---------- */
  async function submit() {
    if (!state.uid) { askLogin(); return; }
    var d = db();
    if (!d) { toast(L('云服务不可用，作答仅能本机暂存', 'Cloud unavailable')); return; }
    var pi = q('qa-prompt'), bi = q('qa-body'), btn = q('qa-submit');
    var prompt = String((pi && pi.value) || '').trim().slice(0, 200);
    var body = String((bi && bi.value) || '').trim().slice(0, 8000);
    if (!prompt) { toast(L('请填写题目', 'Enter the question')); if (pi) pi.focus(); return; }
    if (body.length < 10) { toast(L('作答至少写 10 个字', 'Write at least 10 characters')); if (bi) bi.focus(); return; }
    if (state.busy) return;
    state.busy = true;
    if (btn) { btn.disabled = true; btn.textContent = L('提交中…', 'Submitting…'); }
    try {
      var r = await d.from('qa_answers').insert({
        uid: state.uid,
        author_name: (state.prof && state.prof.name) || ('同学' + String(state.uid).slice(-4)),
        class_name: (state.prof && state.prof.class_name) || '',
        prompt: prompt,
        body: body,
        rev: 1
      });
      if (r && r.error) throw r.error;
      if (bi) bi.value = '';
      toast(L('作答已提交', 'Answer submitted'));
      await load();
    } catch (e) {
      toast(L('提交失败：' + ((e && e.message) || '请稍后再试'), 'Submit failed: ' + ((e && e.message) || 'try again')));
    } finally {
      state.busy = false;
      if (btn) { btn.disabled = false; btn.textContent = L('提交作答', 'Submit answer'); }
    }
  }

  async function revise(id, prompt, body, rev) {
    if (!state.uid) { askLogin(); return; }
    var d = db();
    if (!d) return;
    var txt = window.prompt(L('修改你的作答（同一题的新一稿，旧稿保留）', 'Revise your answer (a new version; the old one is kept)'), body);
    if (txt == null) return;
    txt = String(txt).trim().slice(0, 8000);
    if (txt.length < 10) { toast(L('作答至少写 10 个字', 'Write at least 10 characters')); return; }
    try {
      var r = await d.from('qa_answers').update({ body: txt, rev: (Number(rev) || 1) + 1 }).eq('id', id);
      if (r && r.error) throw r.error;
      toast(L('新一稿已保存', 'New version saved'));
      await load();
    } catch (e) {
      toast(L('修订失败：已批阅的作答不能改，请就同一题重新提交一稿', 'Cannot edit a graded answer — submit a new version instead'));
    }
  }

  /* ---------- 渲染 ---------- */
  function render() {
    var box = q('qa-answer-list');
    if (!box) return;
    var head = q('qa-answer-head'), gate = q('qa-answer-gate');

    if (!state.uid) {
      if (gate) gate.classList.remove('hidden');
      if (head) head.textContent = L('登录后查看你的作答与批阅', 'Sign in to see your answers and feedback');
      box.innerHTML = '';
      applyLabels();
      return;
    }
    if (gate) gate.classList.add('hidden');
    if (head) head.textContent = state.rows.length
      ? L('共 ' + state.rows.length + ' 稿 · 已批阅 ' + state.rows.filter(function (r) { return typeof r.score === 'number'; }).length + ' 稿',
        state.rows.length + ' versions · ' + state.rows.filter(function (r) { return typeof r.score === 'number'; }).length + ' graded')
      : L('还没有作答。写下第一稿吧。', 'No answers yet. Write your first one.');

    box.innerHTML = state.rows.map(function (r) {
      var graded = typeof r.score === 'number';
      var lv = graded ? (r.score >= 80 ? 'A' : r.score >= 60 ? 'B' : 'C') : '';
      return '<article class="qaa-item' + (graded ? ' is-graded' : '') + '" data-qaa-id="' + esc(r.id) + '">'
        + '<div class="qaa-h"><span class="qaa-rev">' + L('第 ' + (Number(r.rev) || 1) + ' 稿', 'v' + (Number(r.rev) || 1)) + '</span>'
        + '<span class="qaa-time">' + esc(fmt(r.updated_at)) + '</span>'
        + (graded ? '<span class="qaa-score lv-' + lv + '">' + esc(r.score) + '</span>' : '<span class="qaa-wait">' + L('待批阅', 'Pending') + '</span>')
        + '</div>'
        + '<div class="qaa-prompt">' + esc(r.prompt || '') + '</div>'
        + '<div class="qaa-body">' + esc((r.body || '').replace(/\s+/g, ' ').slice(0, 240)) + ((r.body || '').length > 240 ? '…' : '') + '</div>'
        + (graded ? '<div class="qaa-cmt"><b>' + L('教师评语', 'Teacher feedback') + '</b>：' + esc(r.comment || L('（未写评语）', '(no comment)')) + '</div>' : '')
        + (graded ? '' : '<button type="button" class="qaa-revise" data-qaa-revise="' + esc(r.id) + '">' + L('修订这一稿', 'Revise') + '</button>')
        + '</article>';
    }).join('');
    applyLabels();
  }

  function applyLabels() {
    var t = q('qa-answer-title');
    if (t) t.textContent = L('课堂作答 · 批阅反馈', 'Class answers · feedback');
    var lead = q('qa-answer-lead');
    if (lead) lead.innerHTML = L(
      '写下你的判断与依据，可反复修订留痕；<b>作答只有你和老师能看到</b>，同学之间互不可见。教师批阅后，分数计入 E 维「情境判断与理由」观测点，评语原文不上云。',
      'Write your judgment and reasoning; you can revise and keep every version. <b>Only you and your teacher can see it</b> — classmates cannot. Once graded, the score feeds the E-dimension observation point; the written feedback is never uploaded.');
    var pm = q('qa-prompt'); if (pm) pm.placeholder = L('题目 / 任务，例如：比亚迪 2011 年 IPO 定价为何低于估值区间？', 'Question or task, e.g. why was BYD\'s 2011 IPO priced below the valuation range?');
    var bm = q('qa-body'); if (bm) bm.placeholder = L('写下你的判断、依据与推理过程（至少 10 字）…', 'Write your judgment, evidence and reasoning (at least 10 characters)…');
    var sb = q('qa-submit'); if (sb && !state.busy) sb.textContent = L('提交作答', 'Submit answer');
    var rf = q('qa-answer-refresh'); if (rf) rf.textContent = L('刷新', 'Refresh');
    var gb = q('qa-answer-gate-btn'); if (gb) gb.textContent = L('登录后作答', 'Sign in to answer');
    boxLabels();
  }
  function boxLabels() {
    var items = document.querySelectorAll('.qaa-revise');
    for (var i = 0; i < items.length; i++) items[i].textContent = L('修订这一稿', 'Revise');
    var waits = document.querySelectorAll('.qaa-wait');
    for (var j = 0; j < waits.length; j++) waits[j].textContent = L('待批阅', 'Pending');
    var cmts = document.querySelectorAll('.qaa-cmt b');
    for (var k = 0; k < cmts.length; k++) cmts[k].textContent = L('教师评语', 'Teacher feedback') + '：';
  }

  function bind() {
    var sb = q('qa-submit'); if (sb) sb.addEventListener('click', submit);
    var rf = q('qa-answer-refresh'); if (rf) rf.addEventListener('click', function () { load(); });
    var gb = q('qa-answer-gate-btn'); if (gb) gb.addEventListener('click', askLogin);
    var box = q('qa-answer-list');
    if (box) box.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-qaa-revise]') : null;
      if (!b) return;
      var id = b.getAttribute('data-qaa-revise');
      var row = state.rows.filter(function (r) { return String(r.id) === String(id); })[0];
      if (row) revise(row.id, row.prompt, row.body, row.rev);
    });
    root.addEventListener('toggle', function () { if (root.open && state.uid) load(); });
    window.addEventListener('ibk:lang', applyLabels);
  }

  function init() { bind(); applyLabels(); loadIdentity().then(load); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* 只读调试接口：供冒烟验证核对取数与回流，不改动任何数据 */
  window.__ibankQaAnswer = {
    rows: function () { return state.rows.slice(); },
    reportScore: reportScore,
    reload: load,
    identity: function () { return { uid: state.uid, prof: state.prof }; }
  };
})();
