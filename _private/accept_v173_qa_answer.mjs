/* v173 验收：课堂作答（学生写 → 教师批阅 → 分数回流 E 维）
 *
 * 运行：node _private/run_v111.mjs accept_v173_qa_answer.mjs
 *
 * 检查点：
 *  [0] 静态：DOM / 脚本 / SQL 策略 / SW 名单 / 五维接线齐全
 *  [1] 浏览器：两个面板挂载、0 JS 错误、无横向溢出（1440 / 390）
 *  [2] 隐私：学生端只读自己的行；评语原文不进 events；RLS 由 SQL 保证
 *  [3] 口径：answer_scored 挂靠 e.case 且教师分优先；无分时不冒充
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('./tools/node_modules/playwright-core');

const BASE = 'http://127.0.0.1:8761/';
let pass = 0, fail = 0;
const log = (ok, t, d) => { ok ? (pass++, console.log('  ✓ ' + t + (d ? '  → ' + d : ''))) : (fail++, console.log('  ✗ ' + t + (d ? '  → ' + d : ''))); };
const section = s => console.log('\n' + s);

/* ---------- [0] 静态 ---------- */
section('[0] 静态接线');
const html = fs.readFileSync('index.html', 'utf8');
const ans = fs.readFileSync('static/qa-answer.js', 'utf8');
const grade = fs.readFileSync('static/qa-grade.js', 'utf8');
const evalc = fs.readFileSync('static/eval-core.js', 'utf8');
const auth = fs.readFileSync('static/app-auth.js', 'utf8');
const css = fs.readFileSync('static/app.css', 'utf8');
const sw = fs.readFileSync('sw.js', 'utf8');
const sql = fs.readFileSync('db/qa_answers.sql', 'utf8');
const core = fs.readFileSync('static/app-core.js', 'utf8');   // v175 过程留痕
const chain = fs.readFileSync('static/qa-chain.js', 'utf8');
const aichat = fs.readFileSync('ai-chat.html', 'utf8');

log(html.includes('id="qa-answer-box"') && html.includes('id="qa-grade-fold"'), '学生作答面板与教师批阅面板都已挂载');
log(html.includes('id="qa-prompt"') && html.includes('id="qa-body"') && html.includes('id="qa-submit"'), '学生作答表单字段齐全');
log(html.includes('id="qa-grade-class"') && html.includes('id="qa-grade-refresh"'), '教师批阅筛选与刷新控件齐全');
log(/src="static\/qa-answer\.js(\?v=\d+)?"/.test(html) && /src="static\/qa-grade\.js(\?v=\d+)?"/.test(html), '两个脚本已引用（兼容 ?v= 破缓存版本）');
log(/<details[^>]*id="qa-answer-box"[^>]*data-i18n-skip/.test(html), '面板走 i18n-skip，学生 UGC 不被翻译');
log(ans.includes("__ibankTrack('answer_scored'"), '学生端上报 answer_scored');
log(ans.includes(".eq('uid', state.uid)"), '学生端只读自己的作答（RLS 之外的前端约束）');
log(!/comment\s*:\s*r\.comment/.test(ans) && !/comment/.test(ans.match(/__ibankTrack\([^)]*\)/g) || [''])[0], '评语原文不进 events');
log(/isTeacher\(\)/.test(grade) && grade.includes("console") === false, '教师模块有身份判定且无多余日志');
log(grade.includes('score: v, comment: comment, scored_by: state.uid'), '教师只写评分三列');
log(sql.includes('create table if not exists public.qa_answers'), 'SQL 建表语句存在');
log((sql.match(/create policy qa_answers/g) || []).length === 3, 'SQL 有 read/insert/update 三条 RLS 策略');
log(sql.includes('uid = public.uc_uid() or public.uc_is_teacher()'), 'RLS：仅本人与教师可读');
log(sql.includes('create trigger trg_qa_answers_guard'), '有列级守护触发器（学生不能自评）');
log(evalc.includes("e.type === 'answer_scored'"), 'eval-core 接入 answer_scored');
log(evalc.indexOf("'answer_scored'") > evalc.indexOf('cbs.forEach'), '教师分在理由长度分之后覆盖（教师分优先）');
log(auth.includes('answer_scored: 1'), '教师端五维事件白名单纳入 answer_scored');
log(css.includes('.qaa-item') && css.includes('.qag-item'), '学生与教师样式齐全');
log(/CACHE_VERSION = 'ibank-v\d+'/.test(sw) && sw.includes('qa-answer\\.js') && sw.includes('qa-grade\\.js'), 'SW 有版本且两脚本进预缓存');

/* ---------- [0b] v174 多稿留痕 ---------- */
section('[0b] 多稿留痕（v174）');
log(sql.includes('trg_qa_answers_rev') && sql.includes('before insert'), 'SQL 有 BEFORE INSERT 触发器自动编排稿号');
log(/coalesce\(max\(rev\),\s*0\)\s*\+\s*1/.test(sql), '触发器按同题 max(rev)+1 递增，杜绝重号');
log(!/\.update\(\{\s*body:/.test(ans), '学生端修订不再 UPDATE 覆盖正文（留痕成立）');
log((ans.match(/\.insert\(payload\)/g) || []).length >= 2, '学生端提交与修订都走 INSERT 追加新稿');
log(ans.includes('function nextRev'), '有前端稿号兜底（云端未加触发器时也能递增）');
log(ans.includes('qaa-history') && ans.includes('groups: groupByPrompt'), '学生端按题目分组并可展开历史稿');
log(grade.includes('state.all = all') && grade.includes('qag-history') && grade.includes('function historyOf'), '教师端保留全量稿并可逐稿回看过程');
log(grade.includes("if (r && r.error) throw r.error") && grade.includes('score: v, comment: comment, scored_by: state.uid'), '教师批阅仍只写评分三列、只针对最新稿');
log(css.includes('.qaa-history') && css.includes('.qag-history'), '历史稿折叠区样式齐全');
log(html.includes('qa-answer.js?v=174') && html.includes('qa-grade.js?v=174'), '两脚本带 ?v=174 破缓存');
log((sw.match(/app\.css\?v=\d+/) || [''])[0] === (html.match(/app\.css\?v=\d+/) || [''])[0], 'SW 预缓存 app.css 版本与页面一致');

/* ---------- [0c] v175 智能体过程留痕 ---------- */
section('[0c] 智能体过程留痕（v175）');
log(/__ibankTrack\('tool_used'/.test(core), '主站答疑：工具调用埋点 tool_used');
log(/__ibankTrack\('tool_used'/.test(aichat) && aichat.includes('typeof window.__ibankTrack'), '独立页埋点带 typeof 防护（未引 auth 时静默跳过）');
log(/tool_used:\s*1/.test(auth), '教师端事件白名单纳入 tool_used');
log(/type === 'tool_used'/.test(evalc) && /次投行工具调用/.test(evalc), 'e.case 证据串追加工具调用（不改分数）');
log(evalc.indexOf("type === 'tool_used'") > evalc.indexOf("type === 'answer_scored'"), '工具证据在教师分之后追加（顺序不覆盖分数）');
log(chain.includes('function toolEvents') && chain.includes('s.toolN = toolEvents()'), '成果链独立统计 tool_used（不混入提问数）');
log(chain.includes("L('工具调用'") && chain.includes('tools: s.toolN'), '成果链统计卡与授权摘要都含工具次数');
log(auth.includes("tools: num('tools')") && auth.includes("'sessions', 'tools'"), '教师端摘要新增工具调用列');
log(/name:\s*ev\.name \|\| '', cn:\s*ev\.cn/.test(core), '埋点 detail 只含工具名（不含算式/对话原文）');
log(/app-core\.js\?v=\d+/.test(html) && /app-auth\.js\?v=\d+/.test(html) && /eval-core\.js\?v=\d+/.test(html) && /qa-chain\.js\?v=\d+/.test(html), '四核心脚本带 ?v= 破缓存（版本兼容）');
log(/app-core\.js\?v=\d+/.test(sw) && /qa-chain\.js\?v=\d+/.test(sw), 'SW 预缓存对齐核心脚本版本');
log(aichat.includes('生成内容仅供学习参考') && /local[\s\S]{0,120}本地知识库[\s\S]{0,120}不构成投资建议/.test(core), '独立页与本地回落分支都补了免责');

/* ---------- [0d] v176 智能体 Word 报告 ---------- */
section('[0d] 智能体 Word 报告（v176）');
log(html.includes('id="qc-export-word"'), '成果链有「导出智能体报告（Word）」按钮');
log(chain.includes('function exportWord') && chain.includes("type: 'application/msword"), '导出用 application/msword MIME（纯前端零依赖）');
log(chain.includes("'.doc'") && chain.includes('\\ufeff'), '下载 .doc 后缀且带 UTF-8 BOM（中文不乱码）');
log(chain.includes('智能学伴 · 探究成果报告') && chain.includes('FINANCE INTELLIGENT AGENT'), '报告有智能体品牌抬头');
log(chain.includes('function reportSerial') && chain.includes('IB-AGENT-'), '报告有唯一编号（出具感）');
log(chain.includes('生成引擎') && chain.includes('glm-4-flash'), '报告署名生成引擎（一眼是智能体出具）');
log(chain.includes('function buildReportHtml') && chain.includes('学伴观察'), '报告有依据真实数据的学伴观察归纳');
log(chain.includes('function toolNames') && chain.includes('TOOL_DESC'), '报告列智能体工具调用清单');
log(chain.includes('三、探究过程链'), '报告含过程链表');
log(chain.includes('本报告在本机浏览器生成') && chain.includes('原文均未上传云端'), '报告含本机生成与隐私签章');
log(/__ibankQaChain\s*=\s*\{[\s\S]*exportWord/.test(chain), '导出接口已暴露供验收核对');
log(/qa-chain\.js\?v=\d+/.test(html) && /qa-chain\.js\?v=\d+/.test(sw), 'qa-chain 带 ?v= 且 SW 预缓存对齐');
log(/CACHE_VERSION = 'ibank-v\d+'/.test(sw), 'SW 版本存在');

/* ---------- [0e] v177 报告入口显眼化 ---------- */
section('[0e] 报告入口显眼化（v177）');
log(html.includes('id="qc-report-cta"') && html.includes('class="qc-report-cta"'), '报告入口 CTA 卡片存在');
log(html.includes('id="qc-report-title"') && html.includes('id="qc-report-sub"'), 'CTA 标题与说明节点存在');
log(html.includes('class="qc-report-cta-btn" id="qc-export-word"'), '导出按钮已移入 CTA（大按钮）');
log(css.includes('.qc-report-cta') && css.includes('.qc-report-cta-icon') && css.includes('.qc-report-cta-btn'), 'CTA 卡片样式（渐变/AI 徽章/大按钮）齐全');
log(css.includes('body.dark:not(.light) .qc-report-cta') && css.includes('@media (max-width: 720px)'), 'CTA 有暗色主题与移动端适配');
log(chain.includes("'智能学伴 · 一键出具探究成果报告'") && chain.includes("'生成并下载 Word 报告 →'"), 'CTA 文案有中英双语');

/* ---------- [1] 浏览器 ---------- */
section('[1] 浏览器冒烟');
const browser = await chromium.launch({ channel: 'msedge', args: ['--no-proxy-server'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String((e && e.message) || e)));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });

await page.goto(BASE + '?selftest=1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1400);

log(await page.locator('#qa-answer-box').count() === 1, '答疑页作答面板可见');
log(await page.locator('#qa-grade-fold').count() === 1, '后台批阅面板存在');
log(await page.evaluate(() => typeof window.__ibankQaAnswer === 'object'), '学生模块接口已暴露');
log(await page.evaluate(() => typeof window.__ibankQaGrade === 'object'), '教师模块接口已暴露');
log(await page.evaluate(() => typeof window.__ibankEvalCompute === 'function'), '五维计算接口可用');
log(await page.evaluate(() => typeof window.__ibankQaAnswer.groups === 'function'), '学生端分组接口已暴露（留痕可核对）');
log(await page.evaluate(() => typeof window.__ibankQaGrade.all === 'function'), '教师端全量稿接口已暴露（过程可核对）');

// 纯函数口径：无 answer_scored 时 e.case 保持 null（不冒充）
const noScore = await page.evaluate(() => {
  const r = window.__ibankEvalCompute({ evs: [] });
  return r && r.val && r.val['e.case'] == null;
});
log(noScore, '无证据时 e.case 保持待采集（null）');

// 挂靠：教师分优先于理由长度分
const teacherFirst = await page.evaluate(() => {
  const evs = [
    { type: 'case_decision', detail: JSON.stringify({ reason: '这一段理由超过二十个字应当给满分但不能盖过教师分' }), ts: 1 },
    { type: 'answer_scored', detail: JSON.stringify({ score: 73, n: 2 }), ts: 2 }
  ];
  const out = window.__ibankEvalCompute({ evs });
  return out && out.val ? out.val['e.case'] : null;
});
log(teacherFirst === 73, '教师批阅 73 分覆盖理由长度分（教师分优先）→ ' + teacherFirst);

// 极端值不冒充：越界分数忽略
const badScore = await page.evaluate(() => {
  const evs = [{ type: 'answer_scored', detail: JSON.stringify({ score: 999, n: 1 }), ts: 1 }];
  const out = window.__ibankEvalCompute({ evs });
  return out && out.val ? out.val['e.case'] : 'error';
});
log(badScore == null, '越界分数被忽略，不冒充');

// v175：仅有工具调用时，e.case 分数仍为 null（不用工具次数冒充得分），但证据串出现工具名
const toolEvidence = await page.evaluate(() => {
  const evs = [
    { type: 'tool_used', detail: JSON.stringify({ name: 'calculate_conversion_value', cn: '转股价值' }), ts: 1 },
    { type: 'tool_used', detail: JSON.stringify({ name: 'calculate_issue_price', cn: '市盈率定价' }), ts: 2 }
  ];
  const out = window.__ibankEvalCompute({ evs });
  return { val: out && out.val ? out.val['e.case'] : 'error', ev: out && out.ev ? out.ev['e.case'] : '' };
});
log(toolEvidence.val == null, '仅工具调用时 e.case 分数仍为 null（不冒充得分）');
log(/投行工具调用/.test(toolEvidence.ev) && /转股价值/.test(toolEvidence.ev), '工具调用进 E 维证据串（含工具名）→ ' + toolEvidence.ev);

// v176：报告接口可用 + 报告内容含智能体出具要素（用真实本机数据生成）
log(await page.evaluate(() => typeof window.__ibankQaChain.buildReportHtml === 'function'), '报告生成接口已暴露');
const report = await page.evaluate(() => {
  const r = window.__ibankQaChain.buildReportHtml();
  return { html: r.html, serial: r.serial };
});
log(/IB-AGENT-\d{8}-[0-9A-F]{4}/.test(report.serial), '报告编号格式正确 → ' + report.serial);
log(report.html.includes('智能学伴 · 探究成果报告') && report.html.includes('生成引擎'), '报告 HTML 含品牌抬头与生成引擎署名');
log(report.html.includes('学伴观察') && report.html.includes('探究过程链'), '报告含学伴观察与过程链');
log(report.html.includes('本报告在本机浏览器生成'), '报告含本机生成/隐私签章');
log(!/<script/i.test(report.html), '报告 HTML 无脚本注入（安全）');

// v177：CTA 卡片渲染 + 按钮可见
await page.evaluate(() => { var p = document.getElementById('qc-panel'); if (p) p.open = true; });
await page.waitForTimeout(150);
const cta = await page.evaluate(() => {
  var el = document.getElementById('qc-report-cta'), btn = document.getElementById('qc-export-word');
  if (!el || !btn) return null;
  var cs = getComputedStyle(btn), ec = getComputedStyle(el);
  return {
    title: (document.getElementById('qc-report-title') || {}).textContent || '',
    btnH: cs.height, btnBg: cs.backgroundImage || '',
    ctaBg: ec.backgroundImage || '',
    styled: parseFloat(cs.height) >= 38 && /gradient/.test(cs.backgroundImage)
  };
});
log(!!cta && cta.styled, 'CTA 大按钮样式生效（高≥38 + 渐变底）' + (cta ? ' → ' + cta.btnH : ''));
log(!!cta && /智能学伴|Study Partner/i.test(cta.title), 'CTA 标题渲染 → ' + (cta ? cta.title : '无'));

// 布局
const overflow1440 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
log(overflow1440 <= 2, '1440 无横向溢出 → ' + overflow1440);

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
const overflow390 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
log(overflow390 <= 2, '390 无横向溢出 → ' + overflow390);

log(errs.length === 0, '0 JS 错误' + (errs.length ? ' → ' + errs.slice(0, 3).join(' | ') : ''));

await browser.close();
console.log('\n合计 ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
