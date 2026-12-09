/* ===================================================================
   课堂作答 · 教师批阅（v173 · 专家建议③过程性评价）
   ------------------------------------------------------------
   教师端后台折叠面板：按班级列出学生作答最新稿，给分 + 写评语。
   写表只动 score / comment / scored_by，正文与身份字段由 SQL 触发器守护。

   隐私：教师本人操作不进 events（沿用 __ibankIsAdmin 既有约定）；
   分数回流五维由学生端读到分数后经 __ibankTrack('answer_scored') 上报，
   本模块只传数字给前端展示，评语原文不进任何统计表。
   =================================================================== */
(function () {
  'use strict';

  var root = document.getElementById('qa-grade-fold');
  if (!root) return;

  var state = { uid: '', rows: [], all: [], busy: false, scope: '' };

  function q(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cloud() { return window.__ibankCloud || null; }
  function db() { var c = cloud(); return c ? c.db : null; }
  function toast(s) { try { if (typeof ibankToast === 'function') ibankToast(s); } catch (e) {} }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmt(s) {
    if (!s) return '';
    var t = new Date(s).getTime();
    if (isNaN(t)) return '';
    var o = new Date(t);
    return (o.getMonth() + 1) + '-' + pad(o.getDate()) + ' ' + pad(o.getHours()) + ':' + pad(o.getMinutes());
  }
  function isTeacher() { return window.__ibankIsAdmin === true; }

  async function loadIdentity() {
    var c = cloud();
    if (!c || c.offline) return;
    try {
      var s = await c.auth.getSession();
      state.uid = s && s.data && s.data.session && s.data.session.user ? s.data.session.user.id : '';
    } catch (e) { state.uid = ''; }
  }

  /* ---------- 取数：教师 RLS 可读全部；只展示每生每稿的最新一条 ---------- */
  async function load() {
    var d = db();
    if (!d || !isTeacher()) { render(); return; }
    try {
      var r = await d.from('qa_answers').select('*').order('updated_at', { ascending: false }).limit(2000);
      var all = (r && r.data) || [];
      state.all = all; // 全量留档：用于展开同一uid+prompt的历史稿，教师可见演进过程
      // 同一 prompt + uid 只留最新一稿用于批阅（数组已按时间倒序）
      var seen = {}, out = [];
      all.forEach(function (x) {
        if (!x || !x.uid) return;
        var k = x.uid + '|' + (x.prompt || x.id);
        if (seen[k]) return;
        seen[k] = 1;
        out.push(x);
      });
      state.rows = out;
    } catch (e) {
      state.rows = [];
      toast('作答读取失败（可能还没建表）');
    }
    render();
  }

  function filtered() {
    if (!state.scope) return state.rows;
    return state.rows.filter(function (r) { return String(r.class_name || '') === state.scope; });
  }

  function render() {
    var box = q('qa-grade-body');
    if (!box) return;
    if (!isTeacher()) {
      box.innerHTML = '<div class="um-empty">仅教师可批阅。</div>';
      return;
    }
    // 班级下拉：从当前数据里取，跟随年级筛选（24级及以后口径由 SQL 侧保证数据新鲜）
    var sel = q('qa-grade-class');
    if (sel) {
      var classes = {};
      state.rows.forEach(function (r) { if (r.class_name) classes[r.class_name] = 1; });
      var cur = state.scope;
      sel.innerHTML = '<option value="">全部班级</option>' + Object.keys(classes).sort().map(function (c) {
        return '<option value="' + esc(c) + '"' + (c === cur ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('');
    }

    var rows = filtered();
    var pending = rows.filter(function (r) { return typeof r.score !== 'number'; }).length;
    var kpi = q('qa-grade-kpi');
    if (kpi) kpi.innerHTML = '<span>共 <b>' + rows.length + '</b> 份 · 待批 <b>' + pending + '</b> 份 · 已批 <b>' + (rows.length - pending) + '</b> 份</span>';

    if (!rows.length) {
      box.innerHTML = '<div class="um-empty">还没有学生作答，或尚未建表。请先执行 <code>db/qa_answers.sql</code>。</div>';
      return;
    }

    // 同一 uid+prompt 的全部稿，按 rev 倒序（最新在前），供教师看过程演进
    function historyOf(r) {
      return state.all.filter(function (x) {
        return x && x.uid === r.uid && String(x.prompt || x.id) === String(r.prompt || r.id);
      }).sort(function (a, b) { return (Number(b.rev) || 1) - (Number(a.rev) || 1); });
    }

    box.innerHTML = rows.map(function (r) {
      var graded = typeof r.score === 'number';
      var lv = graded ? (r.score >= 80 ? 'A' : r.score >= 60 ? 'B' : 'C') : '';
      var hist = historyOf(r).slice(1); // 除最新稿外的历史稿
      var histHtml = hist.length
        ? '<details class="qag-history"><summary>历史稿 ' + hist.length + ' 篇（过程留痕，点开逐稿回看）</summary>'
          + hist.map(function (h) {
              var hg = typeof h.score === 'number';
              return '<div class="qag-hist-row">'
                + '<span class="qag-hist-rev">第 ' + (Number(h.rev) || 1) + ' 稿</span>'
                + '<span class="qag-hist-time">' + esc(fmt(h.updated_at)) + '</span>'
                + (hg ? '<span class="qag-hist-score">' + esc(h.score) + ' 分</span>' : '')
                + '<div class="qag-hist-body">' + esc((h.body || '').replace(/\s+/g, ' ').slice(0, 300)) + ((h.body || '').length > 300 ? '…' : '') + '</div>'
                + (hg ? '<div class="qag-hist-cmt">批阅：' + esc(h.comment || '（未写评语）') + '</div>' : '')
                + '</div>';
            }).join('') + '</details>'
        : '';
      return '<article class="qag-item' + (graded ? ' is-graded' : '') + '" data-qag-id="' + esc(r.id) + '">'
        + '<div class="qag-h"><span class="qag-who">' + esc(r.author_name || '同学') + '</span>'
        + '<span class="qag-cls">' + esc(r.class_name || '未选班级') + '</span>'
        + '<span class="qag-rev">第 ' + (Number(r.rev) || 1) + ' 稿 · 最新</span>'
        + '<span class="qag-time">' + esc(fmt(r.updated_at)) + '</span>'
        + (graded ? '<span class="qag-score lv-' + lv + '">' + esc(r.score) + '</span>' : '<span class="qag-wait">待批阅</span>')
        + '</div>'
        + '<div class="qag-prompt">' + esc(r.prompt || '') + '</div>'
        + '<div class="qag-body">' + esc(r.body || '') + '</div>'
        + (graded ? '<div class="qag-cmt">批阅：' + esc(r.comment || '（未写评语）') + '</div>' : '')
        + '<div class="qag-form">'
        + '<input type="number" min="0" max="100" class="qag-score-in" data-qag-score="' + esc(r.id) + '" value="' + (graded ? esc(r.score) : '') + '" placeholder="0–100" aria-label="分数">'
        + '<input type="text" maxlength="1000" class="qag-cmt-in" data-qag-cmt="' + esc(r.id) + '" value="' + esc(r.comment || '') + '" placeholder="评语（选填，最多 1000 字）">'
        + '<button type="button" class="qag-save" data-qag-save="' + esc(r.id) + '">保存批阅</button>'
        + '</div>'
        + histHtml
        + '</article>';
    }).join('');
  }

  async function save(id) {
    var d = db();
    if (!d || !isTeacher()) { toast('只有教师可以批阅'); return; }
    var si = document.querySelector('[data-qag-score="' + id + '"]');
    var ci = document.querySelector('[data-qag-cmt="' + id + '"]');
    var v = parseInt(si && si.value, 10);
    if (!isFinite(v) || v < 0 || v > 100) { toast('请输入 0–100 的分数'); if (si) si.focus(); return; }
    var comment = String((ci && ci.value) || '').trim().slice(0, 1000);
    if (state.busy) return;
    state.busy = true;
    try {
      var r = await d.from('qa_answers').update({
        score: v, comment: comment, scored_by: state.uid
      }).eq('id', id);
      if (r && r.error) throw r.error;
      toast('批阅已保存；学生下次打开答疑页会看到分数与评语');
      await load();
    } catch (e) {
      toast('保存失败：' + ((e && e.message) || '请稍后再试'));
    } finally { state.busy = false; }
  }

  function bind() {
    var box = q('qa-grade-body');
    if (box) box.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-qag-save]') : null;
      if (b) save(b.getAttribute('data-qag-save'));
    });
    var sel = q('qa-grade-class');
    if (sel) sel.addEventListener('change', function () { state.scope = sel.value || ''; render(); });
    var rf = q('qa-grade-refresh');
    if (rf) rf.addEventListener('click', function () { load(); });
    root.addEventListener('toggle', function () { if (root.open) load(); });
  }

  function init() { bind(); loadIdentity().then(load); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__ibankQaGrade = {
    rows: function () { return state.rows.slice(); },
    all: function () { return state.all.slice(); },
    reload: load,
    save: save,
    isTeacher: isTeacher
  };
})();
