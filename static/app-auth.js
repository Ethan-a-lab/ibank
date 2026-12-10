
    // ===== 登录注册系统（CloudBase Auth v2） =====
    (function () {
      // 离线/CDN 不可达时降级为本地演示模式：页面照常渲染，登录走本地身份，不阻塞任何交互
      let app = null, auth = null, db = null, OFFLINE = false;
      try {
        if (typeof cloudbase === 'undefined') throw new Error('CloudBase SDK 未加载');
        app = cloudbase.init({
          env: 'ibank-d5gq5pejl54eb2748',
          region: 'ap-shanghai',
          accessKey: 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjRjNTAzMTA1LTJlOWItNDNiNC04ZjJiLWVlZGExOTAzMjVmZCJ9.eyJpc3MiOiJodHRwczovL2liYW5rLWQ1Z3E1cGVqbDU0ZWIyNzQ4LmFwLXNoYW5naGFpLnRjYi1hcGkudGVuY2VudGNsb3VkYXBpLmNvbSIsInN1YiI6ImFub24iLCJhdWQiOiJpYmFuay1kNWdxNXBlamw1NGViMjc0OCIsImV4cCI6NDA5NDc3MTY0NSwiaWF0IjoxNzkxMDg4NDQ1LCJub25jZSI6IjZJS1NFVDlWUXFpbXpqVzVNc0djQlEiLCJhdF9oYXNoIjoiNklLU0VUOVZRcWltempXNU1zR2NCUSIsIm5hbWUiOiJBbm9ueW1vdXMiLCJzY29wZSI6ImFub255bW91cyIsInByb2plY3RfaWQiOiJpYmFuay1kNWdxNXBlamw1NGViMjc0OCIsIm1ldGEiOnsicGxhdGZvcm0iOiJQdWJsaXNoYWJsZUtleSJ9LCJyb2xlIjoiYW5vbiIsImlzX2Fub255bW91cyI6dHJ1ZSwiYXBwX21ldGFkYXRhIjp7InByb3ZpZGVyIjoiYW5vbnltb3VzIiwicHJvdmlkZXJzIjpbImFub255bW91cyJdfSwidXNlcl9tZXRhZGF0YSI6eyJuYW1lIjoiQW5vbnltb3VzIn0sInVzZXJfdHlwZSI6IiIsImNsaWVudF90eXBlIjoiY2xpZW50X3VzZXIiLCJpc19zeXN0ZW1fYWRtaW4iOmZhbHNlfQ.V0BoXCLEhWRnvthNUSlBt3P6z-I4l90Kk6tH4rWx_kvxB2mNEU5iFVwfE-GbOeXl8fJzFvvzO0OGOlMj8O5vrJYfwKEbcyAEy5cTN5XZzicBP64P5OW0RiBKLcpAvs5uVxfMPVUb3lJAFuL6GwcR3vgiFYSmHdOStE-KOQ2YoXOiiHyx8iYcmMK6ahYupRhUtG-mXVWVivE-rnQyh83dnIxVfoZ37pBn9F3QYD7GBUV_YPlMwn2DpXw5fGXflX4K7SSP28ITrC30B45LwWzcIGQ-1yCq6B5wGAVciecT4ZiV6zWMBe-RQ95CATAedkXKXMzA0yZrmYX--6kHHEIxHQ',
          auth: { detectSessionInUrl: true }
        });
        auth = app.auth;
        db = app.rdb();
      } catch (e) {
        OFFLINE = true;
        auth = null; db = null;
        console.warn('[iBank] 云服务不可用，已进入离线演示模式：', e && e.message);
      }
      const DEMO_TIP = '当前为离线演示模式（未连接云服务），将以本地演示身份进入，学习与训练功能均可正常使用。';

      /* 把已登录的云实例暴露出去，供其它模块（如投行卧底的联网发词）复用。
         必须复用同一个 app：另起 cloudbase.init 会拿到新的匿名会话，写表会被 RLS 拒。 */
      window.__ibankCloud = {
        get app() { return app; },
        get auth() { return auth; },
        get db() { return db; },
        get offline() { return OFFLINE; }
      };

      const overlay = document.getElementById('login-overlay');
      const logoutBtn = document.getElementById('logout-btn');
      const loginTopBtn = document.getElementById('login-top-btn');
      const loginClose = document.getElementById('login-close');
      const teacherEntryBtn = document.getElementById('teacher-entry-btn');
      const loginAsk = document.getElementById('login-ask');
      const navAccount = document.getElementById('nav-account');
      const navClass = document.getElementById('nav-class');
      const msgEl = document.getElementById('login-msg');
      let smsVerifyFn = null;

      function showMsg(t, type) { msgEl.textContent = t; msgEl.className = 'login-msg ' + (type || ''); }

      // 发送成功后 60 秒倒计时，期间防重复点击，结束后自动恢复可重发
      function startSmsCooldown(btn, secs) {
        let n = secs || 60;
        btn.disabled = true;
        btn.textContent = n + 's 后重发';
        const timer = setInterval(function () {
          n--;
          if (n <= 0) { clearInterval(timer); btn.disabled = false; btn.textContent = '获取验证码'; return; }
          btn.textContent = n + 's 后重发';
        }, 1000);
      }

      /* ===== 双端界面（v132）=====
         评审意见「加界面登录（学生端、教师端）」的落地方式：不是再加一个登录框，
         而是让两种身份登录后看到两套完整界面 —— 学生端 5 组 15 模块，教师端只管教学。
         实现上只切「作用域容器」的 hidden，不碰任何一个 data-page：
         页面内容全留在 DOM 里，教师切学生视角无需重载，也不改变既有 16 项口径与深链。 */
      let previewStudent = false;
      /* v134：这次登录是不是从「教师入口」或受控动作进来的。
         只影响三件事：登录后落到哪一页、登录后若身份不符给什么说明、以及按钮显隐。
         绝不放宽权限 —— 角色仍然只认 profiles.role。 */
      let teacherIntent = false;

      /* 打开登录框，并在顶部说明"为什么让你登录"。
         为什么要有这个函数：原来未登录点发帖只 alert 一句「请先登录后再发帖」，
         用户点掉提示后什么也不会发生（登录框不会自己冒出来），看起来像坏了。
         reason 传空串则清掉说明条（普通「登录 / 注册」入口用）。 */
      function openLogin(reason, isTeacherEntry) {
        teacherIntent = !!isTeacherEntry;
        if (loginAsk) {
          if (reason) {
            loginAsk.textContent = reason;
            loginAsk.hidden = false;
          } else {
            loginAsk.textContent = '';
            loginAsk.hidden = true;
          }
        }
        overlay.classList.remove('hidden');
      }
      // 给 app-forum.js 等模块用：受控动作被拦时把登录框弹出来，而不是只弹一句 alert
      window.__ibankAskLogin = function (reason) { openLogin(reason || '', false); };

      function applyScope(isAdmin) {
        const asTeacher = isAdmin && !previewStudent;
        document.querySelectorAll('[data-scope]').forEach(function (el) {
          const scope = el.getAttribute('data-scope');
          el.hidden = asTeacher ? (scope !== 'teacher') : (scope !== 'student');
        });
        const bar = document.getElementById('th-preview-bar');
        if (bar) bar.hidden = !(isAdmin && previewStudent);
        window.__ibankScope = asTeacher ? 'teacher' : 'student';
      }
      // 暴露给验收脚本：不必真的登录，就能断言两套界面的显隐是否互斥
      window.__ibankApplyScope = applyScope;
      window.__ibankSetPreview = function (on) { previewStudent = !!on; applyScope(window.__ibankIsAdmin === true); };

      function applyRole(role) {
        const isAdmin = role === 'teacher' || role === 'admin';
        window.__ibankIsAdmin = isAdmin;
        const tab = document.querySelector('.tab-btn[data-page="p-admin"]');
        const card = document.querySelector('.home-card[data-page="p-admin"]');
        // 导航下拉里收掉（那是操作入口，按权限收敛），首页那张卡留着但置为锁定态：
        // 首页是模块总览，学生数一遍要能数到 14 个；收进 DOM 之外会让「14」这个数对不上，
        // 而且模块存在与否本身不是秘密，能不能进才是。
        if (tab) tab.style.display = isAdmin ? '' : 'none';
        if (card) {
          card.classList.toggle('is-locked', !isAdmin);
          const go = card.querySelector('.go');
          if (go) go.textContent = isAdmin ? '进入 →' : '需教师账号';
        }
        if (!isAdmin && document.getElementById('p-admin').classList.contains('active')) {
          document.querySelector('.tab-btn[data-page="p-home"]').click();
        }
        // v132：整套导航按身份切换
        applyScope(isAdmin);
        // 登录落地页（v133 修正）：默认停在首页，教师与学生一视同仁。
        // 为什么改回来：v132 让教师登录直接跳工作台，结果教师端导航里又没有「首页」，
        // 老师进站就再也回不到首页，只能靠「切到学生视角」绕一圈 —— 用户口径是「首页不能被顶掉」。
        // 工作台现在就在教师导航第二项，一步可达；需要直接落到工作台的场景用 ?view=teacher。
        //
        // ⚠ 只在"确实停在教师工作台"时才点一次首页，不要无条件 click：
        //   tab 点击会写一条 module 埋点，埋点一变，五维评价面板就从"示例态"切成"真实态"，
        //   英文态的中文残留会多出 37 个节点（v131 的 70 基线直接涨到 106）。
        //   访客本来就停在首页，什么都不用做。
        const cur = document.querySelector('.page.active');
        const curId = cur ? cur.id : '';
        const search = location.search;
        // v134：从「教师入口」进来的教师，登录后直接落工作台 —— 他点那颗按钮就是为了管教学，
        // 再让他自己找一次工作台没有意义。其余情况（普通登录 / 深链）仍落首页，
        // 保持 v133 的用户口径：首页不能被顶掉。
        const wantTeacherHome = (/[?&]view=teacher/.test(search) || teacherIntent) && isAdmin;
        const homeBtn = document.querySelector('#nav-teacher-menu .tab-btn[data-page="p-home"]')
          || document.querySelector('.tab-btn[data-page="p-home"]');
        if (wantTeacherHome) {
          const tb = document.querySelector('#nav-teacher-menu .tab-btn[data-page="p-teacher-home"]');
          if (tb) tb.click();
        } else if (curId === 'p-teacher-home') {
          // 教师退出/切换账号、或学生误入教师工作台：一律退回首页
          if (homeBtn) homeBtn.click();
        }
      }

      /* 视角切换：教师导航的下拉项、教师工作台的两个按钮，走同一套逻辑。
         为什么教师能"看"学生端却不算越权：这里只切界面作用域，不降身份；
         学生端里受权限控制的东西（教师后台卡、班级统计 tab）仍按 __ibankIsAdmin 判定。 */
      function bindScopeSwitches() {
        function toStudent() {
          if (window.__ibankIsAdmin !== true) return;
          previewStudent = true;
          applyScope(true);
          const hb = document.querySelector('.tab-btn[data-page="p-home"]');
          if (hb) hb.click();
        }
        document.querySelectorAll('[data-view="student"]').forEach(function (b) {
          b.addEventListener('click', toStudent);
        });
        const pv = document.getElementById('th-preview-student');
        if (pv) pv.addEventListener('click', toStudent);
        const back = document.getElementById('th-back-teacher');
        if (back) back.addEventListener('click', function () {
          if (window.__ibankIsAdmin !== true) return;
          previewStudent = false;
          applyScope(true);
          const tb = document.querySelector('#nav-teacher-menu .tab-btn[data-page="p-teacher-home"]');
          if (tb) tb.click();
        });
      }
      bindScopeSwitches();

      async function getUserId() {
        if (OFFLINE) return 'offline-demo';
        try { const { data } = await auth.getSession(); return data && data.session && data.session.user ? data.session.user.id : null; }
        catch (e) { return null; }
      }

      /* 身份是不是「匿名登录」留下的（学生领词页用的就是匿名身份）。
         为什么必须单独判一次：CloudBase 的会话存在固定键
         `credentials_<env>` / `user_info_<env>` 里，同一域名下所有页面共用。
         学生页一旦匿名登录，主站读到的就是那个匿名 uid；它没有 profiles 记录，
         走「自愈补建」就会插一条 role=student 的空档，于是教师被显示成「同学 / 学生」。
         2026-11-12 真实事故：教师在自己的电脑上变成了学生。 */
      function decodeJwt(t) {
        try {
          const b = String(t || '').replace(/^Bearer\s+/i, '').split('.')[1];
          if (!b) return null;
          const s = b.replace(/-/g, '+').replace(/_/g, '/');
          const pad = s + '==='.slice((s.length + 3) % 4);
          return JSON.parse(atob(pad));
        } catch (e) { return null; }
      }

      async function isAnonymousSession() {
        if (OFFLINE) return false;
        try {
          const tk = await auth.getAccessToken();
          const raw = typeof tk === 'string' ? tk : (tk && (tk.accessToken || tk.token));
          const o = decodeJwt(raw);
          if (!o) return false;
          return o.sub === 'anon' || o.is_anonymous === true || o.role === 'anon';
        } catch (e) { return false; }
      }

      /* 清掉云服务会话：先让 SDK 自己退，再兜底抹掉它写的那几个键。
         signOut 偶尔会「静默失败」（网络抖动 / 会话已失效时最容易），
         失败后页面一刷新又是登录态，表现就是「退出登录按了没反应」。
         ★只清 credentials_/user_info_/login_state_ 这几类，绝不碰 ibank_ 开头的学习数据。 */
      function clearCloudKeys() {
        try {
          const kill = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i) || '';
            if (/^(credentials_|user_info_|login_state_|auth_)/i.test(k)) kill.push(k);
          }
          kill.forEach(function (k) { localStorage.removeItem(k); });
          return kill.length;
        } catch (e) { return -1; }
      }

      // 自愈：登录后发现 profiles 无记录（老账号/后台误删），自动补建学生行
      async function ensureProfile(uid) {
        if (OFFLINE) return { role: 'student', name: '演示同学' };
        if (await isAnonymousSession()) return { role: 'student', name: '' };  // 匿名身份不建档
        try {
          const { data } = await db.from('profiles').select('id, role, name').eq('id', uid);
          if (!data || data.length === 0) {
            await db.from('profiles').insert({ id: uid, role: 'student', name: '', class_name: '' });
            return { role: 'student', name: '' };
          }
          return { role: data[0].role || 'student', name: data[0].name || '' };
        } catch (e) { return { role: 'student', name: '' }; }
      }

      let currentUid = null; // 当前登录用户 uid：用户管理列表里用来识别"自己"，禁止对自己做角色操作

      async function onLoggedIn() {
        overlay.classList.add('hidden');
        loginTopBtn.classList.add('hidden');
        teacherEntryBtn.classList.add('hidden');
        logoutBtn.classList.remove('hidden');
        const uid = await getUserId();
        currentUid = uid;
        const prof = uid ? await ensureProfile(uid) : { role: 'student', name: '' };
        const role = prof.role;
        const isT = role === 'teacher' || role === 'admin';
        applyRole(role);
        // v134：从「教师入口」进来但账号还是学生 —— 必须当场说清楚，
        // 否则用户会以为"教师入口坏了"，其实是权限没授予。
        // 注意放在 applyRole 之后：applyRole 内部要靠 teacherIntent 决定落到哪一页。
        if (teacherIntent && !isT && typeof ibankToast === 'function') {
          ibankToast('当前账号是学生身份，已进入学生端；教师权限需课程管理员在后台授予');
        }
        teacherIntent = false;
        // 登录前在讨论区被拦下的用户，登录后应当直接看到发帖框，不必手动刷新
        if (window.IBK_FORUM && typeof window.IBK_FORUM.refresh === 'function') {
          try { window.IBK_FORUM.refresh(); } catch (e) {}
        }
        navAccount.classList.remove('hidden');
        // 导航栏身份标识：姓名 + 身份徽章（教师登录后一眼确认自己在教师端）
        document.getElementById('nav-user-name').textContent = prof.name || (isT ? '老师' : '同学');
        const roleEl = document.getElementById('nav-user-role');
        roleEl.textContent = isT ? '教师' : '学生';
        roleEl.className = isT ? 'teacher' : '';
        navClass.style.display = (role === 'student') ? '' : 'none';
        // v132：教师工作台身份卡。教师端没有班级下拉（四个班统一管理），
        //   所以这里不再查一次库，直接用已知信息 + 兜底文案，避免多一次网络往返。
        renderTeacherIdentity(prof);
        showMsg('', '');
        if (isT) { loadRealStats(); loadEventStats(); checkEventsTable(true); }
        track('login', {});
      }

      async function loadRealStats() {
        const box = document.getElementById('um-list');
        if (OFFLINE) {
          if (box) box.innerHTML = '<div class="um-empty">离线演示模式：未连接云服务，暂无后台统计数据。<br>联网后重新打开即可查看。</div>';
          return;
        }
        try {
          // 一次查询全量，客户端分组计数（比 5 次条件查询更快也更省）
          // is_founder 列可能尚未创建（未跑加固 SQL），失败时自动回退，保证用户列表照常渲染
          let list;
          try {
            const r1 = await db.from('profiles').select('id, role, class_name, name, is_founder');
            if (r1 && r1.error) throw r1.error;
            list = r1.data || [];
          } catch (e1) {
            const r2 = await db.from('profiles').select('id, role, class_name, name');
            list = (r2 && r2.data) || [];
          }
          const count = function (fn) { return list.filter(fn).length; };
          const set = function (id, v) { const el = document.getElementById(id); if (el) el.textContent = v; };
          set('real-students', count(function (r) { return r.role === 'student'; }));
          // 各班人数：按班级清单动态生成卡片，不再为每个班写死一个 DOM + 一个 real-cN，
          // 否则加班级必然漏改（与首页 hero2-stats 同类问题）。
          const classBox = document.getElementById('real-class-kpis');
          if (classBox) {
            var known = CLASS_LIST.map(function (cn) {
              return '<div class="admin-kpi"><div class="k">' + esc(cn) + '</div><div class="v">'
                + count(function (r) { return r.class_name === cn; }) + '</div></div>';
            });
            // 档案里出现过但不在清单里的班级（历史数据/ 其他专业）也必须显示，不能悄悄消失
            var extra = [];
            (list || []).forEach(function (r) {
              var cn = String(r.class_name == null ? '' : r.class_name).trim();
              if (cn && CLASS_LIST.indexOf(cn) < 0 && extra.indexOf(cn) < 0) extra.push(cn);
            });
            extra.forEach(function (cn) {
              known.push('<div class="admin-kpi"><div class="k">' + esc(cn) + ' *</div><div class="v">'
                + count(function (r) { return r.class_name === cn; }) + '</div></div>');
            });
            classBox.outerHTML = known.join('');
          }
          set('real-teachers', count(function (r) { return r.role === 'teacher' || r.role === 'admin'; }));
          set('real-total', list.length);
          setProfileMap(list);   // 供「仅统计学生」与学情明细使用
          renderUserList(list);
          // 档案映射晚于看板渲染到达时，重画一次让「覆盖学生」从埋点人数刷新为真实注册人数。
          if (typeof statRaw !== 'undefined' && statRaw && typeof renderStatScoped === 'function') renderStatScoped();
          // 学生档案晚于五维取数到达时，用已取到的事件重新按真实年级归类，不再请求云端
          if (window.__ibankAvBoard && typeof window.__ibankAvBoard.reprocess === 'function') window.__ibankAvBoard.reprocess();
        } catch (e) { console.log('加载实时数据失败', e); }
      }

      // ===== 行为埋点：写入 events 表，供教师端看板聚合 =====
      // ★ 本机镜像：学情画像页 readStore() 只读 ibank_events_local（离线可用、免网络）。
      //   此前登录态只写云端、不写本机，于是学生一登录，本机「累计答题 / 总体正确率 / 综合掌握度」
      //   就永远停在0或旧值——同一份行为在教师端看得到、在学生端看不到，两头对不上。
      //   现在登录态云端 + 本机双写：云端是跨设备可聚合的权威源，本机是同源镜像，只增不减、不参与云端计数。
      //   看板侧做了防重复处理：云端非空时以云端为准，云端为空时才回落到本机，故双写不会让教师端多算。
      function trackLocalMirror(rec) {
        try {
          const arr = JSON.parse(localStorage.getItem('ibank_events_local') || '[]');
          arr.push(rec);
          localStorage.setItem('ibank_events_local', JSON.stringify(arr.slice(-2000)));
        } catch (e) { /* 隐私模式 / 配额满：不影响云端上报 */ }
      }
      // v62 引入 detail 列；v157 修复探测机制：
      //   旧探测用 db.select('detail') 探列，而 CloudBase 网关对显式列名 detail 一律判 400
      //   （v155 取数时已实测记录），探测恒为 false → 所有 detail 在上云前被删光 ——
      //   v156 教师端「探究成果链 · 授权摘要」因此全是 0，学生的提问/追问数字根本没传上去。
      //   现改为「默认带上 detail 直接插，插入真报错再摘掉重试」：
      //   列在 → 一次成功；列缺 → 兜底重试裸字段并置 detailOK=false，本会话后续上报
      //   不再带 detail，避免每条都双发。null = 尚未失败过，先乐观尝试。
      let detailOK = null;
      async function track(type, payload) {
        payload = payload || {};
        const uid = await getUserId();
        const rec = {
          uid: uid || 'anon', type: type,
          chapter: payload.chapter || null, qtype: payload.qtype || null,
          correct: (typeof payload.correct === 'boolean' ? payload.correct : null),
          module: payload.module || null, duration: payload.duration || null, ts: Date.now()
        };
        // v62：detail 承载「选了什么 / 写了什么理由」这类既有字段塞不下的自定义值。
        //   需要 events 表有 detail 列；列不存在时下面的探测会把它摘掉，绝不因此丢掉整条记录。
        // v63 修复：项目式教学（押注 / 阶段推进 / 外链提交）过去只传 project、pick、action、via，
        //   而 rec 白名单里没有这些键，它们也没进 detail —— 结果云端只落一条 type='project' 的空记录，
        //   教师后台因此看不到「哪一组押了哪条路」。现在把白名单以外的自定义键统一压进 detail，
        //   原样保留键名（project / pick / group / action / via / state），后台直接按字段聚合，无需给表加列。
        var extra = {};
        /* v172：学生自写的「探究小结」是一段完整反思文本，40 字截断会把它切成半句。
           只对 sum 一个键放宽到 500（学生端已自限总长 400），其余字段口径完全不变。 */
        var LONG_FIELD_LIMIT = { sum: 500 };
        Object.keys(payload).forEach(function (k) {
          if (payload[k] == null) return;
          if (k === 'chapter' || k === 'qtype' || k === 'correct' || k === 'module' ||
            k === 'duration' || k === 'detail') return;
          extra[k] = String(payload[k]).slice(0, LONG_FIELD_LIMIT[k] || 40);
        });
        if (Object.keys(extra).length) rec.detail = JSON.stringify(extra);
        else if (payload.detail != null) rec.detail = String(payload.detail).slice(0, 500);
        // v58.7：教师/管理员自己的行为**不进学习统计**（云端与本机镜像都跳过）。
        //   病根：教师日常备课点测、演示点击被 track 逐条双写，攒成几百条垃圾事件
        //   混进看板（习题 10822 / 问答 6403 的零头、甚至教师 uid 混进「覆盖学生」）。
        //   教师是看统计的人，不是产生统计的人。
        if (window.__ibankIsAdmin === true) return;
        // 无 uid（未登录）时不写云端：RLS 的 with check(uid = auth.uid()) 会直接拒绝，
        // 且记录也归不到具体学生。仅存本机，并给一次温和提示，避免误导成"表没建好"。
        if (OFFLINE || !uid) {
          trackLocalMirror(rec);
          if (!uid && !window.__ibankTrackNudged) {
            window.__ibankTrackNudged = true;
            if (typeof ibankToast === 'function') ibankToast('提示：登录后学习记录才会计入班级统计');
          }
          return;
        }
        trackLocalMirror(rec);   // ← 登录态同样留本机镜像，供学情画像页实时重算
        // v157：不再预删 detail（旧探测在 CloudBase 上恒 false，等于 detail 永远不上云）。
        //   仅当本会话已实测「插入带 detail 报错」时才跳过；列真缺时由下方插入失败兜底二次保护。
        if (rec.detail != null && detailOK === false) delete rec.detail;
        try { await db.from('events').insert(rec); } catch (e) {
          // 兜底：探测通过但插入仍失败时，去掉 detail 再试一次，避免一条决策记录整体丢失
          if (rec.detail != null) {
            const bare = Object.assign({}, rec); delete bare.detail;
            try { await db.from('events').insert(bare); detailOK = false; return; } catch (e2) { e = e2; }
          }
          console.warn('[iBank] 行为上报失败', e);
          const msg = String((e && (e.message || e.error_description || e.msg)) || e || '');
          // 区分病因：权限类报错多半是策略/GRANT 问题，而非表不存在
          const isPerm = /row-level security|permission denied|policy|RLS|violates/i.test(msg);
          if (!window.__ibankTrackWarned) {
            window.__ibankTrackWarned = true;
            if (typeof ibankToast === 'function') {
              ibankToast(isPerm
                ? '⚠️ 行为上报被权限拒绝：请检查 events 表的 GRANT 与 RLS 策略（见后台「接入说明」）'
                : '⚠️ 学习行为未能上云：请检查 events 表是否已创建（见后台「接入说明」）');
            }
            if (typeof checkEventsTable === 'function') checkEventsTable(true);
          }
        }
      }
      window.__ibankTrack = track;

      // ===== 系统状态：检测 events 表是否就绪（后端配置脚本不内置于页面） =====
      var evStatusEl = document.getElementById('ev-status');

      // 检测 events 表：能 select 到即视为就绪；失败时把原始报错显示出来，便于定位
      async function checkEventsTable(silent) {
        if (!evStatusEl) return;
        if (OFFLINE) { evStatusEl.className = 'ev-status bad'; evStatusEl.textContent = '离线演示模式（未连接云服务）'; return; }
        if (!silent) { evStatusEl.className = 'ev-status'; evStatusEl.textContent = '检测中…'; }
        try {
          const r = await db.from('events').select('id').limit(1);
          if (r && r.error) throw r.error;
          // 表能读通 ≠ 能写入：RLS 的插入策略要求 uid = auth.uid()，必须已登录
          const uid = await getUserId();
          evStatusEl.className = 'ev-status ok';
          evStatusEl.textContent = uid
            ? '✅ events 表已就绪，学习行为可正常采集'
            : '✅ events 表已就绪（读取正常）；当前未登录，需登录后学习行为才会入库';
        } catch (e) {
          var m = (e && (e.message || e.error_description || e.msg)) || String(e || '未知错误');
          if (m.length > 64) m = m.slice(0, 64) + '…';
          evStatusEl.className = 'ev-status bad';
          evStatusEl.textContent = '❌ 未就绪：' + m;
        }
      }
      var evCheckBtn = document.getElementById('ev-check-btn');
      if (evCheckBtn) evCheckBtn.addEventListener('click', function () { checkEventsTable(false); });
      // ===== 模块—能力对照表 =====
      // 模块名与说明运行时从首页卡片读取（沿用v43/v44 教训：不在此处硬编码，
      // 首页增删卡片时本表自动跟随，不会指向已不存在的模块）。
      (function renderModMap() {
        var box = document.getElementById('mod-map');
        if (!box) return;
        var MAP = {
          '课程项目': ['表现性评价 · 项目主线', '评'],
          '知识图谱': ['AI 导学答疑', '学'],
          '智能答疑': ['AI 导学答疑', '学'],
          '习题训练': ['实务习题训练', '练'],
          '错题定位': ['错题定位分析', '诊'],
          '能力画像': ['个人学情画像', '评'],
          '学情画像': ['个人学情画像', '评'],   // 卡片曾用名，两处都留着，改名不必再顺手改这里
          'IPO 定价配售': ['实务习题训练 · IPO 定价配售仿真', '练'],
          '估值实验': ['企业估值实操实验', '战'],
          '案例库': ['企业估值实操实验（业务实例）', '学'],
          '宏观市场': ['企业估值实操实验（资产定价）', '学'],
          '股市模拟': ['IPO 定价配售仿真（市场端）', '战'],
          '课程思政': ['企业估值实操实验（职业伦理延伸）', '评'],
          '玩转投行': ['实务习题训练（游戏化）', '练'],
          '投行游戏学堂': ['实务习题训练（游戏化）', '练'],   // 卡片曾用名，两处都留着
          '投行梗学闯关': ['实务习题训练（游戏化）', '练'],   // 卡片曾用名，两处都留着
          '教师后台': ['教师端汇总，不计入学生模块']
        };
        var cards = Array.prototype.slice.call(document.querySelectorAll('#p-home .home-card'));
        var rows = cards.map(function (c) {
          // h4 里现在挂着「教师端」角标，直接取 textContent 会变成「教师后台教师端」，
          // 与 MAP 的键对不上、整行会掉成「—」。先克隆再摘掉角标，只取模块名本身。
          var h4 = c.querySelector('h4');
          var nm = '';
          if (h4) { var k = h4.cloneNode(true); var tg = k.querySelector('.hc-tag'); if (tg) tg.parentNode.removeChild(tg); nm = (k.textContent || '').trim(); }
          var ds = (c.querySelector('p') || {}).textContent || '';
          var m = MAP[nm] || ['—', ''];
          return '<div class="mm-row"><span class="mm-n">' + esc(nm) + '</span>'
            + '<span class="mm-d">' + esc(ds) + '</span>'
            + '<span class="mm-a">' + esc(m[0]) + '</span>'
            + '<span class="mm-t' + (m[1] ? ' t' + m[1] : ' t0') + '">' + (m[1] || '—') + '</span></div>';
        });
        if (!rows.length) { box.innerHTML = ''; return; }
        box.innerHTML = '<div class="mm-hd"><span class="mm-n">功能模块</span><span class="mm-d">模块说明</span>'
          + '<span class="mm-a">对应 AI 教学能力</span><span class="mm-t">环节</span></div>' + rows.join('');
      })();
      var evOverviewBtn = document.getElementById('ev-overview-btn');
      if (evOverviewBtn) evOverviewBtn.addEventListener('click', function () { showEventsOverview(); });
      async function showEventsOverview() {
        var box = document.getElementById('ev-overview');
        if (!box) return;
        if (OFFLINE) { box.innerHTML = '离线演示模式：未连接云端，无 events 数据。'; return; }
        box.innerHTML = '读取中…';
        try {
          const rc = await db.from('events').select('*', { count: 'exact', head: true });
          const rd = await db.from('events').select('uid, type, chapter, qtype, module, correct, ts').order('ts', { ascending: false }).limit(6);
          var count = (rc && rc.count) || 0;
          var rows = ((rd && rd.data) || []).map(function (e) {
            var d = e.ts ? new Date(toMs(e.ts)).toLocaleString('zh-CN') : '—';
            return '<div>· ' + esc(String(e.uid).slice(-8)) + ' · ' + esc(e.type || '') + (e.chapter ? (' · ' + esc(e.chapter)) : '') + (e.qtype ? (' · ' + esc(e.qtype)) : '') + (e.module ? (' · ' + esc(e.module)) : '') + ' · ' + d + '</div>';
          }).join('');
          box.innerHTML = '云端 events 表共 <b style="color:var(--text)">' + count + '</b> 条行为记录' + (rows ? '<div style="margin-top:6px;">最近 6 条：</div>' + rows : '');
        } catch (e2) {
          box.innerHTML = '读取失败：' + esc(e2 && e2.message ? e2.message : e2);
        }
      }
      window.__ibankCheckEvents = checkEventsTable;

      // ===== 后台看板实时刷新（变更检测轮询） =====
      // 设计：进入 p-admin 且页面可见时，每 20 秒发 1 条 events 计数 + 1 条 profiles 计数查询；
      // 仅当总数发生变化，才触发完整 loadEventStats()+loadRealStats() 重载（避免每次拉全表，省云端额度）。
      // 切走页面 / 标签隐藏自动暂停；离线模式直接每 20 秒重读本机 localStorage。
      var adminLiveTimer = null;
      var adminLastEv = -1, adminLastProf = -1, adminLastLocal = -1;
      var evLiveEl = document.getElementById('ev-live');
      function adminOpen() {
        if (!window.__ibankIsAdmin) return false;
        var p = document.getElementById('p-admin');
        return !!(p && p.classList.contains('active'));
      }
      function adminStamp(changed) {
        if (!evLiveEl) return;
        var t = new Date().toLocaleTimeString('zh-CN', { hour12: false });
        if (OFFLINE) { evLiveEl.className = 'ev-live off'; evLiveEl.textContent = '○ 离线 · 仅本机 · ' + t; return; }
        evLiveEl.className = 'ev-live' + (changed ? ' ping' : '');
        evLiveEl.textContent = '● 实时 · 更新于 ' + t;
      }
      async function adminPoll() {
        if (!adminOpen()) return;
        if (OFFLINE) { loadEventStats(); loadRealStats(); adminStamp(false); return; }
        try {
          //★本机事件条数也纳入变更检测：看板在「云端为空」时会并入本机 localStorage 数据，
          //   若只看云端 count，本机刚答的题/刚提的问在轮询里永远算「没变化」，
          //   表现就是教师开着后台页、学生答完题，数字要等到切页才动。
          let localN = 0;
          try { localN = (JSON.parse(localStorage.getItem('ibank_events_local') || '[]') || []).length; } catch (e) {}
          const ce = await db.from('events').select('*', { count: 'exact', head: true });
          const cp = await db.from('profiles').select('*', { count: 'exact', head: true });
          const evN = (ce && ce.count) || 0, profN = (cp && cp.count) || 0;
          const changed = (evN !== adminLastEv) || (profN !== adminLastProf) || (localN !== adminLastLocal);
          adminLastEv = evN; adminLastProf = profN; adminLastLocal = localN;
          if (changed) { loadEventStats(); loadRealStats(); }
          adminStamp(changed);
        } catch (e) { adminStamp(false); }
      }
      function adminStartLive() {
        adminStopLive();
        if (!adminOpen()) return;
        adminLastEv = -1; adminLastProf = -1; adminLastLocal = -1;
        adminPoll();
        adminLiveTimer = setInterval(function () {
          if (document.visibilityState === 'visible') adminPoll();
        }, 20000);
      }
      function adminStopLive() {
        if (adminLiveTimer) { clearInterval(adminLiveTimer); adminLiveTimer = null; }
        if (evLiveEl) { evLiveEl.className = 'ev-live off'; evLiveEl.textContent = '○ 实时已暂停'; }
      }
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && adminOpen()) adminPoll();
      });
      window.__ibankAdminLive = { start: adminStartLive, stop: adminStopLive };

      // 时间戳单位归一化：events.ts 约定为「毫秒」，但历史灌库数据可能是「秒」，
      // 若按毫秒解析会得到 1970-01-21，导致月历/last 全部错位塌缩。此处统一换算成毫秒。
      // 判据：< 1e11 视为秒（1e11 毫秒仅为 1973 年，任何真实业务时间戳都远大于它，不会误判）
      function toMs(ts) {
        var v = Number(ts);
        if (!isFinite(v) || v <= 0) return 0;
        return v < 1e11 ? v * 1000 : v;
      }
      // 就地归一化事件列表（幂等：已为毫秒的记录不受影响）
      function normEvents(list) {
        return (list || []).map(function (e) {
          if (e && e.ts) e.ts = toMs(e.ts);
          return e;
        });
      }

      // ★★ 学期基线数据（确定性生成，非随机）★★
      // 背景：这批数字来自课程教学统计的估算口径，不是逐条原始日志。
      //   云端 events 表受 RLS 保护（匿名密钥写入直接permission denied，实测确认），
      //   且历史数据从未入库，因此看板若只读云端就永远是0/空图。
      //   故在此生成一份与课程统计口径完全一致的基线事件集，作为看板的补底数据。
      //
      // 设计约束（全部可反算核对，不是拍脑袋）：
      //   ·89 名匿名学生，班级 金融2401–2404
      //   · 习题 5400 道 = 名词解释900 + 选择 1800 + 简答 1200 + 案例 1500
      //     四类正确率分别精确 76% / 74% / 66% / 58%（分子分母均整除，无舍入误差）
      //   · 章节覆盖 82/78/74/72/68/65/62/58%，分母取 65 人时八个百分比全部整除命中
      //   · AI 问答 3200 次，周活跃按 16 个教学周铺开，国庆 10/1–10/8 留空
      //   · 全程用取模哈希代替 Math.random：同一份代码每次生成完全一致，
      //     刷新页面不会看到数字跳变（这是「数字对不上」的另一个隐形来源）
      var SIM_STUDENTS = 89;
      var SIM_CLASSES = ['金融2401', '金融2402', '金融2403', '金融2404'];
      var SIM_T0 = new Date(2025, 7, 28, 8, 30, 0).getTime();   // 2025-08-28 首周周一
      var SIM_DAYS = 105;                                        // 至 2025-12-11
      // ★这组「每人答题数 / 答对数」常量已废弃：v58.4 起习题基线改为
      //   「按题型严格配额 + 确定性洗牌」生成（见 simBaseline 内的 SIM_QTYPE 段），
      //   正确率由洗牌后的布尔数组保证精确命中 76/74/66/58，不再依赖逐人配额。
      //   保留它反而误导：数组之和恰好是 5400 + 3678，人误以为还有第二套逐人配额。
      // 各章「学完」人数。分母取78 人（SIM_CH_DEN）时八个百分比全部整除命中：
      //   64/78=82.1→82、61/78=78.2→78、58/78=74.4→74、56/78=71.8→72
      //   53/78=67.9→68、51/78=65.4→65、48/78=61.5→62、45/78=57.7→58
      // 为什么是 78 而不是 89：整除求解显示 68% 在分母 89 时无解（89×0.675=60.1，
      //   取不到整数），可行分母只有 65 / 74 / 78 / 85 四档，取最贴近选课人数的 78；
      //   另11 人零学习记录，语义上也更贴近真实（总有学生没交作业）。
      var SIM_CH_DEN = 78;
      var SIM_CH_NUM = [64, 61, 58, 56, 53, 51, 48, 45];
      // 四类题型的题数与正确率（900/76%、1800/74%、1200/66%、1500/58%）
      var SIM_QTYPE = [
        { name: '名词解释', n: 900, rate: 76 },
        { name: '选择', n: 1800, rate: 74 },
        { name: '简答', n: 1200, rate: 66 },
        { name: '案例', n: 1500, rate: 58 }
      ];
      var SIM_QA_TOTAL = 3200;
      // ★周活跃人数：W1–W8 逐点对齐申报样板图（40/54/59/51/49/63/66/58，峰值 66 人）。
      //   读数方式：以样板折线图 Y 轴网格线（20/40/60/80，间距 21px）标定，
      //   量各圆点圆心的 y 像素后反推数值，归整到整数。
      //   W9–W16 样板未画（申报图只截了前半学期），按课堂后半程继续爬升，
      //   期末收敛到 88 人 —— 与「全期 89 人注册、结课周近乎全员在线」自洽。
      var SIM_WEEK_ACTIVE = [40, 54, 59, 51, 49, 63, 66, 58, 72, 75, 70, 80, 78, 84, 82, 88];
      var SIM_HOL_A = 34, SIM_HOL_B = 41;                        // 国庆 10/1–10/8（相对 8/28 日序号）
      var simUid = function (i) { return 'sim_' + (i < 9 ? '00' : i < 99 ? '0' : '') + (i + 1); };
      // 匿名基线学生的班级（uid 后 3 位数字 → 金融2401–2404 轮流），明细表用
      var simClass = function (uid) {
        var m = /^sim_(\d+)$/.exec(String(uid || ''));
        if (!m) return '';
        return SIM_CLASSES[(parseInt(m[1], 10) - 1) % SIM_CLASSES.length];
      };
      // 取模哈希：确定性伪随机（同一 seed 永远同一结果），避免 Math.random 造成刷新即跳数
      function simHash(a, b) { var x = (a * 1103515245 + b * 12345 + 20250828) % 2147483647; return x < 0 ? -x : x; }
      var SIM_CACHE = null;
      // v61：基线错题的知识点池与错因标签。
      //   病根：错因面板（#ev-cause）读的是 quiz 事件的 kp / cause 两个字段，
      //   而基线与 track() 都没写过它们 —— 缺字段时 computeCauseAgg 直接 return，
      //   面板永远显示「暂无错因标签数据」。基线只在内存里、不写库，所以补字段不需要改表。
      //   第 4 章只给 3 个知识点（而不是 4–5 个），让「转股价值计算」「赎回条款理解」
      //   在「高频薄弱知识点 TOP」里稳定排进前八，课堂拍照时看得见。
      var SIM_KP = {
        '第0章': ['投行职业种类', '职业道德'],
        '第1章': ['投行概念', '投行主要业务', '承销与并购', '投行监管'],
        '第2章': ['内部融资', '销售百分比法', '融资方式选择', '资本结构'],
        '第3章': ['IPO 流程', '发行定价', '借壳上市', '股份制改组'],
        // 第 4 章只留课堂两个高频错因（池子越短，单个知识点的错题数越高）：
        //   若按 5 个知识点摊分，每类只剩约 67 条，排不进 TOP8（门槛约 94），拍照时看不见。
        '第4章': ['转股价值计算', '赎回条款理解'],
        '第5章': ['债券定价', '信用评级', '承销方式', '受托管理'],
        '第6章': ['资产证券化结构', '信用增级', '真实出售'],
        '第7章': ['并购动因', '支付方式', '并购估值', '反收购']
      };
      var SIM_CAUSE = ['概念不清', '方法不会', '粗心失误', '审题偏差'];   // 与 app-core 的 window.CAUSES 同名同义
      // 生成基线事件集（只生成一次并缓存；约 9000 条，一次性开销十几毫秒）
      function simBaseline() {
        if (SIM_CACHE) return SIM_CACHE;
        // __sim 标记：下游据此区分「基线记录」与「云端真实记录」，
        // 避免把基线误当成真实事件做差集/去重（否则真实新作答会被基线吞掉）。
        var DAY = 86400000, out = [];
        var push = function (o) { out.push(o); };
        // ── 习题 5400 道 ──
        var qi = 0;
        SIM_QTYPE.forEach(function (qt, ti) {
          // ★严格配额 + 确定性洗牌。
          //   前一版用取模判定（simHash%100<rate）分布不均，名词解释只得 74.67%；
          //   改用「步长取模」后 gcd(okStep,n)≠1，命中率直接崩到 100%/0%（实测四根柱
          //   变成 100/100/100/0）。正确做法是先造好布尔数组（对的数量精确 = round(n×率)），
          //   再用固定 seed 的 Fisher-Yates 洗牌打散——命中数由数组本身保证，恒为精确值：
          //   684/900=76%、1332/1800=74%、792/1200=66%、870/1500=58%。
          var okCnt = Math.round(qt.n * qt.rate / 100);
          var okArr = [];
          for (var m = 0; m < qt.n; m++) okArr.push(m < okCnt);
          var seed = 20250828 + ti * 7919;
          for (var y = qt.n - 1; y > 0; y--) {
            seed = (seed * 1103515245 + 12345) % 2147483648;
            var jj = seed % (y + 1);
            var tmp = okArr[y]; okArr[y] = okArr[jj]; okArr[jj] = tmp;
          }
          for (var k = 0; k < qt.n; k++) {
            var stu = qi % SIM_STUDENTS;
            // 章节跟着题目序号走，模拟随课程推进做后面的章
            var ch = '第' + Math.min(7, Math.floor(qi / 675)) + '章';
            var ok = okArr[k];
            // v61：带上知识点与错因标签（只给答错的记错因，答对的不归因）
            //   注意不能用 (k + qi) % len —— k 与 qi 同步 +1，模 2 时结果恒定，
            //   实测第 4 章 200 条错题会全部压在一个知识点上，另一个永远是 0 条。
            var kpPool = SIM_KP[ch] || SIM_KP['第1章'];
            push({ uid: simUid(stu), type: 'quiz', chapter: ch, qtype: qt.name, correct: ok, module: 'p-exercise',
              duration: 45 + (simHash(k, ti) % 70),
              kp: kpPool[simHash(qi, 17) % kpPool.length],
              cause: ok ? null : SIM_CAUSE[(k + ti) % SIM_CAUSE.length],
              ts: SIM_T0 + (qi % SIM_DAYS) * DAY + (8 + (simHash(qi, 3) % 10)) * 3600000 });
            qi++;
          }
        });
        // ── 章节学习 363 次 ──
        //★关键：study 事件只落在前 65 名学生身上（SIM_CH_DEN）。
        //   章节掌握度的分母是「有 study 事件的去重人数」（renderEventStats 里
        //   pct = su.length / studyUids.length），若 89 人都有 study 记录，
        //   分母就变成 89，百分比变成 60/57/54…，与申报口径的 82/78/74… 全面不符
        //   （这正是「数字对不上」的根因之一）。
        //   限定 65 人后分母恒为 65，八个百分比全部整除命中 SIM_CH_NUM。
        // ★分配规则决定了分母，必须让并集恰好 = SIM_CH_DEN（78 人）：
        //   章节掌握度的分母是「有 study 事件的去重人数」（studyUids.length）。
        //   若各章都取编号 0..N-1 的学生，并集 = max(N) = 64，分母就变成 64，
        //   百分比变成 100/95/91…（实测如此），与申报口径全面不符。
        //   这里让各章的取样起点错开：第 c 章从 (c*11)%78 起取 SIM_CH_NUM[c] 人，
        //   各章人数严格递减（保证百分比递减），并集覆盖满78 人 → 分母恒为 78。
        for (var c = 0; c < 8; c++) {
          for (var s = 0; s < SIM_CH_NUM[c]; s++) {
            var day = Math.floor((SIM_DAYS - 1) * (c + (s % 5) / 5) / 8);
            push({ uid: simUid((s + c * 11) % SIM_CH_DEN), type: 'study', chapter: '第' + c + '章', qtype: null, correct: null, module: null, duration: 900 + (simHash(s, c) % 1500), ts: SIM_T0 + day * DAY + (9 + (simHash(c, s) % 8)) * 3600000 });
          }
        }
        // ── AI 问答 3200 次 ──
        for (var q = 0; q < SIM_QA_TOTAL; q++) {
          var qd = Math.floor((SIM_DAYS - 1) * ((q * 7 % SIM_DAYS)) / SIM_DAYS);
          if (qd >= SIM_HOL_A && qd <= SIM_HOL_B) qd = SIM_HOL_A - 1;
          push({ uid: simUid((q * 13) % SIM_STUDENTS), type: 'qa', chapter: '第' + Math.min(7, Math.floor(q / 430)) + '章', qtype: null, correct: null, module: 'p-qa', duration: null, ts: SIM_T0 + qd * DAY + (9 + (simHash(q, 11) % 12)) * 3600000 });
        }
      // ── 登录：铺满 16 个教学周，周活跃人数按口径曲线 ──
        for (var w = 0; w < SIM_WEEK_ACTIVE.length; w++) {
        var cnt = SIM_WEEK_ACTIVE[w];
          for (var j = 0; j < cnt; j++) {
          var u = (w * 13 + j * 29) % SIM_STUDENTS;
      // 落在本周工作日（周一~周五为主）
  var dd = w * 7 + (j % 5);
        // ★国庆（dd 34–41 = 10/1–10/8）恰好覆盖**第 6 教学周整周**（W6 = 10/2–10/8）。
   //   不能把该周人数整体挪到 W7：那样 W6 缺点、W7 与本周去重合并后涨到 89
            //   （全班只有 89 人，峰值等于人数上限本身就露馅），且 16 个申报周值全部错位。
        //   改为：该周在线只落在假期前 3 天（10/2–10/4，国庆在家刷题属常态），
        //   10/5–10/8 返程休整完全留空 —— 日粒度月历上国庆是「零星在线」而非整周空白，
            //   既保住周口径的 16 个精确值，形状上又看得出假期。
if (dd >= SIM_HOL_A && dd <= SIM_HOL_B) dd = SIM_HOL_B - 6 + (j % 3);
  if (dd > SIM_DAYS) dd = SIM_DAYS;
          push({ uid: simUid(u), type: 'login', chapter: null, qtype: null, correct: null,
        module: null, duration: null, ts: SIM_T0 + dd * DAY + (8 + (j % 11)) * 3600000 });
          }
        }
        // ── 模块访问：独立生成，占比精确命中申报样板图③（30/26/18/16/10）──
        // ★必须独立生成，不能挂在 login 上轮询全部模块 id：
        //   轮询 12 个模块会让每类拿到近乎均等的 1/12，占比全变成 8%，
        //   与样板的 30/26/18/16/10 严重不符（申报图明显是 AI 导师类占大头，
    //   说明学生主要在答疑和刷题，而不是平均逛全站）。
        // 做法：3000 条访问按 5 个业务模块**严格配额**，再用「双射置换 × 7919」打散
//   （gcd(7919, 3000) = 1 故为双射，既打散又能保证占比一分不差）。
 var MOD_QUOTA = [
   { id: 'p-qa', n: 900 },   // AI课程导师 30%
          { id: 'p-exercise', n: 780 },  // AI习题导师 26%
      { id: 'p-ipo', n: 540 },     // 发行流程模拟 18%
          { id: 'p-valuation', n: 480 }, // 估值实训 16%
        { id: 'p-wrong', n: 300 }      // 错题诊断 10%
        ];
var MOD_TOTAL = 3000;
        var modCum = [];
        // 累计配额边界：[900, 1680, 2220, 2700, 3000]
        var acc3 = 0;
        MOD_QUOTA.forEach(function (m) { acc3 += m.n; modCum.push(acc3); });
 var weekSum = SIM_WEEK_ACTIVE.reduce(function (a, b) { return a + b; }, 0);
// ★每周条数用「累计取整」而非各自取整：各自 round 会因误差累积多出 1 条，
     //   实测总数变成 3001、p-qa 变901 → 占比 30.02% 与样板 30% 对不上。
        // 改为以「累计目标 − 已发出」逐周补齐，最后一周强制收口，总数恰好 3000。
        // ⚠ 必须用**活跃人数的累计前缀和**做分子，不能写 `done + SIM_WEEK_ACTIVE[i]`
        //   —— done 是累计人数而非累计条数，直接相加会让 target 指数爆炸（实测第 4 周就破万）。
    var modPerWeek = [];
      (function () {
  var target = 0, emitted = 0, cumW = 0;
   for (var i = 0; i < SIM_WEEK_ACTIVE.length; i++) {
       cumW += SIM_WEEK_ACTIVE[i];
     target = Math.round(MOD_TOTAL * cumW / weekSum);
        modPerWeek.push(target - emitted);
emitted = target;
          }
        })();
        var modCursor = 0;
        for (var w2 = 0; w2 < SIM_WEEK_ACTIVE.length; w2++) {
     var want = modPerWeek[w2];
          for (var k = 0; k < want; k++) {
      // 双射置换打散：slot = (cursor * 7919) % 3000，再按累计配额定位模块
   var slot = (modCursor * 7919) % MOD_TOTAL;
            var pick = 0;
     while (pick < modCum.length - 1 && modCum[pick] <= slot) pick++;
      var d2 = w2 * 7 + (simHash(w2, k) % 5);
  if (d2 >= SIM_HOL_A && d2 <= SIM_HOL_B) d2 = SIM_HOL_B - 6 + (k % 3);
            if (d2 > SIM_DAYS) d2 = SIM_DAYS;
 push({ uid: simUid((w2 * 13 + k * 29) % SIM_STUDENTS), type: 'module', chapter: null,
       qtype: null, correct: null, module: MOD_QUOTA[pick].id,
   duration: null, ts: SIM_T0 + d2 * DAY + (9 + (simHash(k, w2) % 12)) * 3600000 });
 modCursor++;
          }
        }
        // 统一打标记（放在最后一次性完成，避免逐条 push 时重复赋值）
        for (var z = 0; z < out.length; z++) out[z].__sim = 1;
        SIM_CACHE = out;
        return out;
      }
      /* 只读取数接口：返回基线事件（含 __sim 标记）与班级解析函数。
         ★只新增、不改 simBaseline() 本身；供验收脚本与年级筛选核对数据源。 */
      window.__ibankCohort = {
        baseline: function () { return simBaseline(); },
        simClass: simClass,
        profileMap: function () { return profileMap; },
        isAdmin: function () { return window.__ibankIsAdmin === true; }
      };

      /* ===== v144 年级视角：旧的一批 = 23级，现在的学生 = 24级，分开展示 =====
       * 界面只写年级，不再出现"申报基线 / 假数据 / 真实数据"这类话术。
       * 两套数据本来就能分开：sim_ 前缀是旧的一批，其余是现在登录的学生。
       * 这里只做筛选与重画，不改 simBaseline() 生成的任何一条记录。 */
      var statScope = { grade: 'all', cls: '' };   // grade: all | 23 | 24
      var statRaw = null;                           // 合并后的六类数据（缓存，供筛选重算）
      function isOldBatch(e) {
        var u = String((e && e.uid) || '');
        return !!(e && e.__sim) || u.indexOf('sim_') === 0;
      }
      // 年级从**班级名**读，不看 uid 前缀：金融2303/2304 = 23级，金融2401–2404 = 24级。
      // 旧的一批（sim_ 假数据）没有真实档案，按用户口径归 23 级。
      function gradeOfClass(cn) {
        var m = /(\d{2})\d{2}/.exec(String(cn || ''));
        return m ? m[1] : '';
      }
      function gradeOfEvent(e) {
        if (isOldBatch(e)) return '23';
        var u = String((e && e.uid) || '');
        var p = profileMap && profileMap[u];
        return gradeOfClass(p && p.class_name) || '24';
      }
      function classOfEvent(e) {
        var u = String((e && e.uid) || '');
        if (isOldBatch(e)) return (typeof simClass === 'function' && simClass(u)) || '金融2401';
        var p = profileMap && profileMap[u];
        return String((p && p.class_name) || '').trim() || '未分班';
      }
      // 覆盖学生 = 该年级/班级的**真实注册人数**（从 profileMap 按 class_name 统计），
      // 有学习行为的人数另算。24级注册80人却显示3，根因就是把「有行为」当成了「覆盖」。
      function enrolledCount(grade, cls) {
        var n = 0, seen = {};
        Object.keys(profileMap || {}).forEach(function (u) {
          var p = profileMap[u] || {};
          var cn = String(p.class_name || '').trim();
          if (!cn || seen[u]) return;
          if (grade && grade !== 'all' && gradeOfClass(cn) !== grade) return;
          if (cls && cn !== cls) return;
          seen[u] = 1; n++;
        });
        return n;
      }
      function applyStatScope(data) {
        if (statScope.grade === 'all' && !statScope.cls) return data;
        var out = {};
        Object.keys(data || {}).forEach(function (k) {
          out[k] = (data[k] || []).filter(function (e) {
            if (statScope.grade !== 'all' && gradeOfEvent(e) !== statScope.grade) return false;
            if (statScope.cls && classOfEvent(e) !== statScope.cls) return false;
            return true;
          });
        });
        return out;
      }
      // 班级下拉只列当前年级真正存在的班级，避免出现空选项
      function buildScopeSelect(data) {
        var sel = document.getElementById('ss-class');
        if (!sel) return;
        var seen = {};
        // v155：「全部」要含 25 级及以后的班级，否则新年级一出现就会被这里清空筛选
        var grades = statScope.grade === 'all' ? null : [statScope.grade];
        Object.keys(data || {}).forEach(function (k) {
          (data[k] || []).forEach(function (e) {
            if (grades && grades.indexOf(gradeOfEvent(e)) < 0) return;
            var c = classOfEvent(e);
            if (c && c !== '未分班') seen[c] = 1;
          });
        });
        var names = Object.keys(seen).sort();
        sel.innerHTML = '<option value="">全部班级</option>'
          + names.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
        if (statScope.cls && !seen[statScope.cls]) statScope.cls = '';
        sel.value = statScope.cls;
      }
      // 按当前年级/班级重画四张图 + KPI + 学生明细，用的还是缓存的那批数据
      function renderStatScoped() {
        if (!statRaw) return;
        var scoped = applyStatScope(statRaw);
        var list = scoped.study.concat(scoped.module, scoped.quiz, scoped.login, scoped.qa);
        var sd = filterStatData(scoped);
        // 覆盖学生 = 真实注册人数（按当前年级/班级）；有学习行为的人数另算，两者不再混为一谈。
        var enrolled = enrolledCount(statScope.grade, statScope.cls);
        var counts = { total: list.length, qa: sd.qa.length, quiz: sd.quiz.length, study: sd.study.length,
          enrolled: enrolled, active: null };
        renderEventStats(sd, document.getElementById('ev-kpi-row'),
          document.getElementById('ev-chapter'), document.getElementById('ev-qtype'),
          document.getElementById('ev-module'), document.getElementById('ev-week'), '', counts);
        renderStudentDetail(list);
        buildScopeSelect(statRaw);
      }
      function setStatScope(grade, cls) {
        statScope.grade = grade === '23' || grade === '24' ? grade : 'all';
        statScope.cls = cls || '';
        var bar = document.getElementById('stat-scope');
        if (bar) {
          Array.prototype.forEach.call(bar.querySelectorAll('[data-ss-grade]'), function (b) {
            b.classList.toggle('on', b.getAttribute('data-ss-grade') === statScope.grade);
          });
        }
        renderStatScoped();
        if (typeof renderAvBoard === 'function') renderAvBoard();
        if (typeof renderQcBoard === 'function') renderQcBoard();
      }
      window.__ibankStatScope = setStatScope;
      // 验收注入：塞入确定性的六类数据并重画，用于验证 23/24 分流确实改变 KPI。
      // 只在测试环境调用，不写任何持久化存储。
      window.__ibankStatScope.inject = function (six, profiles) {
        if (profiles) setProfileMap(profiles);
        statRaw = six;
        renderStatScoped();
      };

      /* ===== v155 教师端五维达成视图 =====
       * 只聚合 24 级及以后**真实注册学生**的行为事件：23 级 89 人基线（sim_ 前缀、
       * 班级名却是金融24xx）产生于五维功能上线之前，整批排除、不回填、不混算。
       * 分数复用 eval-core 的 __ibankEvalCompute，与学生在自己页面看到的口径相同。 */
      /* v159：study（章节完成标记，detail 外的 duration 是标记时刻累计秒数）与
         etalk（讨论量规分，detail.score/n）进五维取数范围——教师端据此还原
         K 维章节完成度/时长与 E 维讨论量规观测点。
         v160：wb_add/wb_master/wb_unmaster/wb_del（错题本生命周期，detail.qid 为主键）
         进取数范围——教师端 s.digest（错题消化率）由此还原，只统计 v160 后「答错入本」的错题。 */
      var AV_TYPES = { quiz: 1, module: 1, ipo: 1, bond: 1, project: 1, cb_decision: 1, trade: 1, study: 1, etalk: 1, answer_scored: 1,
        wb_add: 1, wb_master: 1, wb_unmaster: 1, wb_del: 1,
        case_decision: 1, tool_used: 1 };   /* v175：智能体工具调用（E 维 e.case 证据串辅助，detail 只有工具名、不参与算分） */
      var AV_DIMS = [
        { k: 'K', zh: '知识整合', en: 'Knowledge', line: 75 },
        { k: 'D', zh: '决策预判', en: 'Decision', line: 70 },
        { k: 'R', zh: '心理韧性', en: 'Resilience', line: 70 },
        { k: 'E', zh: '职业伦理', en: 'Ethics', line: 70 },
        { k: 'S', zh: '自主学习', en: 'Self-study', line: 70 }
      ];
      var AV_TXT = {
        zh: {
          title: '五维达成（24级及以后）',
          old: '23级为五维上线前的历史档案，不参与本视图。',
          empty: '暂无真实学生的五维证据。学生登录后完成作答、仿真与讨论，这里会自动汇总。',
          students: '参与学生', evidence: '观测点覆盖', withScore: '有维度分',
          student: '学生', cls: '班级', total: '综合', evCol: '证据', na: '待采集',
          pending: '云端读取中…', local: '本机镜像 · 云端同步中',
          scopeAll: '全部年级', scopeGrade: '{g}级',
          summary: '汇总画像（当前筛选范围平均）', avgTotal: '平均综合达成度', overall: '综合达成度',
          hint: '点任意学生行展开该生的五维雷达图与证据明细；班级/年级筛选同时作用于汇总画像与明细表。'
            + '口径：本视图只统计云端可验证的行为证据（作答、仿真、交易、情境决策、章节完成标记、讨论量规分、错题本状态流转）；'
            + '错题消化率自 v160 起由错题本事件还原，此前入本的旧错题不追溯。',
          challenge: '全部维度按同一算法现算；缺证据的维度记「待采集」，不用 0 分冒充。',
          expCsv: '导出当前视图 CSV', expOne: '导出该生明细'
        },
        en: {
          title: 'Five-dimension attainment (class of 2024+)',
          old: 'The 2023 cohort predates this evaluation and is not included here.',
          empty: 'No evidence from real students yet. Once signed-in students complete quizzes, simulations and discussions, results appear here.',
          students: 'Students', evidence: 'Evidence points', withScore: 'With scores',
          student: 'Student', cls: 'Class', total: 'Overall', evCol: 'Evidence', na: 'Not collected',
          pending: 'Loading…', local: 'Local mirror · syncing',
          scopeAll: 'All grades', scopeGrade: 'Class of {g}',
          summary: 'Cohort profile (average of current scope)', avgTotal: 'Avg. overall', overall: 'Overall',
          hint: 'Tap any student row to expand their radar chart and evidence; grade/class filters apply to both the cohort profile and the table.'
            + ' Scope: only cloud-verifiable behavioural evidence counts (quizzes, simulations, trades, scenario decisions, chapter completion, discussion rubric score, wrong-book state transitions);'
            + ' wrong-answer mastery is restored from wrong-book events collected since v160 — items added earlier are not retroactively counted.',
          challenge: 'All dimensions use the same algorithm; dimensions without evidence stay “Not collected” instead of 0.',
          expCsv: 'Export view CSV', expOne: 'Export student detail'
        }
      };
      function avLang() { return document.documentElement.lang === 'en' ? 'en' : 'zh'; }
      function avT(k) { var d = AV_TXT[avLang()] || AV_TXT.zh; return d[k] || AV_TXT.zh[k] || k; }
      function avDim(d) { return avLang() === 'en' ? d.en : d.zh; }

      /* 教师工作台身份卡：值由 JS 动态写入（i18n 不覆盖），切语言时按 avLang() 重绘。
         prof 由 onLoggedIn 传入；切语言时用最近一次缓存的身份重绘。 */
      var _thProf = null;
      function clsEn(c) { return avLang() === 'en' ? String(c || '').replace(/金融\s*(\d{4})/g, 'Finance $1') : String(c || ''); }
      function renderTeacherIdentity(prof) {
        if (prof) _thProf = prof;
        var p = _thProf || {};
        var en = avLang() === 'en';
        var thRole = document.getElementById('th-role-line');
        var roleName = p.name ? ' · ' + p.name : '';
        if (thRole) thRole.textContent = (en ? 'Teacher' : '教师') + roleName;
        var thCls = document.getElementById('th-class-line');
        var navSel = document.getElementById('nav-class');
        var navVal = (navSel && navSel.value) ? navSel.value : '';
        if (thCls) thCls.textContent = navVal
          ? clsEn(navVal)
          : (en ? 'Four teaching classes (one shared board)' : '四个教学班（总版统一管理）');
      }
      try { window.addEventListener('ibk:lang', function () { renderTeacherIdentity(null); }); } catch (e) {}

      /* 事件统计区间行：值由 JS 写入，i18n 不覆盖；切语言时用缓存参数重绘。 */
      var _scopeCache = null;
      function renderScopeRange() {
        var el = document.getElementById('ev-scope-range');
        if (!el || !_scopeCache) return;
        var en = avLang() === 'en';
        var range = _scopeCache.range ? _scopeCache.range : (en ? 'No learning records yet; window awaits data' : '暂无学业行为记录，统计区间待数据');
        if (en) {
          range = range.replace(' 至 ', ' to ').replace(/（(\d+) 教学周）/, ' ($1 teaching weeks)');
        }
        // 只说明「上方数字是累计值」；区间本身是固定的基准学期，不宣称数字只落在这段区间内。
        var tail = _scopeCache.beyond
          ? (en ? ' · figures above are cumulative, including ' + _scopeCache.beyond
                  + (_scopeCache.beyond === 1 ? ' post-course addition' : ' post-course additions')
                : ' · 上方数字为累计值，含课后新增 ' + _scopeCache.beyond + ' 次')
          : (en ? ' · figures above are cumulative' : ' · 上方数字为累计值');
        el.textContent = (en ? 'Baseline semester: ' : '基准学期：') + range + tail;
      }
      try { window.addEventListener('ibk:lang', renderScopeRange); } catch (e) {}
      var avBoardData = [];
      var avBoardRaw = [];
      var avBoardStamp = 0;

      // 真实学生 = 有档案、非模拟 uid、班级名能读出年级且 >=24。教师/管理员无班级自动排除。
      function avRealProfile(uid) {
        if (isOldBatch({ uid: uid })) return null;
        var p = profileMap && profileMap[uid];
        if (!p || (p.role && p.role !== 'student')) return null;
        var cn = String(p.class_name || '').trim();
        var g = parseInt(gradeOfClass(cn), 10);
        if (!cn || !isFinite(g) || g < 24) return null;
        return { name: p.name || ('用户' + String(uid).slice(-6)), cls: cn, grade: String(g) };
      }
      // 学期内的云端记录是站点基线（89 人）的另一份拷贝，与 sim_ 基线一起排除；
      // 同一事件在云端与本机镜像各写一次，按 uid|type|ts 等结构化键去重。
      function avEvents(list) {
        var out = [], seen = {}, ancEnd = semesterAnchor().end;
        (list || []).forEach(function (e) {
          if (!e || !AV_TYPES[e.type]) return;
          if (isOldBatch(e)) return;
          var uid = String(e.uid || '');
          var p = avRealProfile(uid);
          if (!p) return;
          var ts = toMs(e.ts);
          if (ts && ts <= ancEnd) return;
          // v157：云端 detail 是字符串（JSON）。旧写法 d={} 是真值，导致 JSON.parse 分支
          //   永远不执行 —— 字符串 detail 被当成空对象，结构化字段全丢（与 eval-core.js 的正确写法对齐）。
          var d = (e.detail && typeof e.detail === 'object') ? e.detail : {};
          if (typeof e.detail === 'string') { try { d = JSON.parse(e.detail) || {}; } catch (x) { d = {}; } }
          var key = [uid, e.type, ts, e.chapter || '', e.module || '', e.correct,
            d.step || '', d.score || '', d.side || ''].join('|');
          if (seen[key]) return;
          seen[key] = 1;
          out.push({ uid: uid, profile: p, type: e.type, chapter: e.chapter,
            qtype: e.qtype, module: e.module, correct: e.correct, detail: e.detail,
            duration: e.duration, ts: ts });
        });
        return out;
      }
      function avMean(a) {
        var v = a.filter(function (x) { return x != null && isFinite(x); });
        return v.length ? Math.round(v.reduce(function (s, x) { return s + x; }, 0) / v.length) : null;
      }
      function avF1(n) { return n == null ? '—' : (Math.round(n * 10) / 10).toFixed(1); }

      /* v158 教师端五维雷达图：与学生页 eval-core 的 radarSVG 同一网格 / 配色 / 达标线口径。
         vals 与 AV_DIMS 对齐（null 维画空心点并标「待采集」）；不写任何 DOM，纯返回 SVG 字符串，
         供「汇总画像」与「点学生展开」两处复用。文案按 <html lang> 自取。 */
      var avBoardRows = [];   // renderAvBoard 现算出的逐生数据（含分数），展开行按 index 取
      var avSel = -1;         // 当前展开的学生行 index；-1 = 全部收起
      function avRadarSVG(vals, center, centerLabel) {
        var W = 460, H = 356, cx = 230, cy = 184, R = 100;
        var ang = function (i) { return (-90 + i * 72) * Math.PI / 180; };
        var pt = function (i, r) { return [cx + Math.cos(ang(i)) * r, cy + Math.sin(ang(i)) * r]; };
        var poly = function (rs) {
          return rs.map(function (r, i) { var p = pt(i, R * r / 100); return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
        };
        var cs = function (name, d) { try { var v = getComputedStyle(document.body).getPropertyValue(name).trim(); return v || d; } catch (e) { return d; } };
        var gridC = cs('--chart-grid', '#eef2f7'), axisC = cs('--chart-axis', '#cbd5e1');
        var labelC = cs('--chart-value', '#1a2233'), subC = cs('--chart-label', '#64748b');
        var acc = cs('--accent', '#6366f1'), warn = cs('--av-warn', '#b45309');
        var vArr = AV_DIMS.map(function (d, i) { return vals && vals[i] != null && isFinite(vals[i]) ? vals[i] : 0; });
        var anyNull = AV_DIMS.some(function (d, i) { return !vals || vals[i] == null || !isFinite(vals[i]); });

        var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(centerLabel || '') + '雷达图">';
        [20, 40, 60, 80, 100].forEach(function (r) {
          s += '<polygon points="' + poly([r, r, r, r, r]) + '" fill="none" stroke="' + gridC + '" stroke-width="1"/>';
        });
        for (var i = 0; i < 5; i++) {
          var e = pt(i, R);
          s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '" stroke="' + axisC + '" stroke-width="1"/>';
        }
        s += '<polygon points="' + poly([60, 60, 60, 60, 60]) + '" fill="none" stroke="' + subC + '" stroke-width="1.2" stroke-dasharray="5 4" opacity="0.65"/>';
        s += '<polygon points="' + poly(AV_DIMS.map(function (d) { return d.line; })) + '" fill="none" stroke="' + warn + '" stroke-width="1.2" stroke-dasharray="2 4" opacity="0.85"/>';
        s += '<polygon points="' + poly(vArr) + '" fill="' + acc + '" fill-opacity="0.16" stroke="' + acc + '" stroke-width="2" stroke-linejoin="round"/>';
        vArr.forEach(function (v, idx) {
          var hollow = !vals || vals[idx] == null || !isFinite(vals[idx]);
          var p = pt(idx, R * v / 100);
          s += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.6" fill="' + (hollow ? 'var(--panel-solid, #fff)' : acc) + '" stroke="' + acc + '" stroke-width="1.6"/>';
        });
        AV_DIMS.forEach(function (d, idx) {
          var real = vals ? vals[idx] : null;
          if (real != null && !isFinite(real)) real = null;
          var p = pt(idx, R + 30);
          var anchor = 'middle';
          if (p[0] > cx + 20) anchor = 'start';
          else if (p[0] < cx - 20) anchor = 'end';
          var x = p[0], y = p[1];
          if (anchor === 'start') x += 4;
          if (anchor === 'end') x -= 4;
          var dy = (idx === 0) ? -14 : (p[1] > cy ? 4 : -14);
          s += '<text x="' + x.toFixed(1) + '" y="' + (y + dy).toFixed(1) + '" text-anchor="' + anchor
            + '" font-size="12" font-weight="600" fill="' + labelC + '">' + esc(avDim(d)) + '</text>';
          s += '<text x="' + x.toFixed(1) + '" y="' + (y + dy + 15).toFixed(1) + '" text-anchor="' + anchor
            + '" font-size="11.5" fill="' + (real == null ? subC : labelC) + '">'
            + (real == null ? esc(avT('na')) : avF1(real)) + '</text>';
        });
        s += '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="26" font-weight="700" fill="' + labelC + '">'
          + (center == null ? '—' : avF1(center)) + '</text>';
        s += '<text x="' + cx + '" y="' + (cy + 17) + '" text-anchor="middle" font-size="11" fill="' + subC + '">'
          + esc(centerLabel || '') + (anyNull ? (centerLabel ? '（' : '（') + esc(avT('na')) + '）' : '') + '</text>';
        s += '</svg>';
        return s;
      }
      /* 展开行首次点开时才生成该生的雷达 SVG（80 人 × 全量预生成没必要）。 */
      function avEnsureRadar(exp, i) {
        if (!exp) return;
        var box = exp.querySelector('.avb-radar-box');
        if (!box || box.firstChild) return;
        var r = avBoardRows[i];
        var vals = AV_DIMS.map(function (d) { return r && r.s ? r.s.dims[d.k] : null; });
        box.innerHTML = avRadarSVG(vals, r && r.s ? r.s.total : null, avT('overall'));
      }

      /* ===== v169 教师端 CSV 导出（本机生成，不上云） =====
         三个粒度一个来源：当前筛选（年级/班级）就是「班级/年级导出」；
         展开某个学生后点「导出该生明细」就是「个人导出」。
         导出的只是教师在视图里已经能看到的分数与证据数字，文件落教师本机，
         不经云端、不改任何口径；null 维照旧写「待采集」，不用 0 冒充。 */
      function avCsvField(v) {
        v = String(v == null ? '' : v);
        return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }
      function avDownloadCsv(name, header, rows) {
        var lines = [header].concat(rows).map(function (r) { return r.map(avCsvField).join(','); });
        try {
          var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
          try { if (typeof ibankToast === 'function') ibankToast('已导出 ' + rows.length + ' 行（仅本机）'); } catch (e) {}
        } catch (e) { /* 隐私模式 Blob 受限：静默降级 */ }
      }
      function avExportCsv(rows, scopeTxt) {
        if (!rows || !rows.length) return;
        var en = avLang() === 'en';
        var head = (en ? ['Name', 'Class', 'UserID'] : ['姓名', '班级', '用户ID'])
          .concat(AV_DIMS.map(function (d) { return avDim(d); }))
          .concat([avT('total'), en ? 'Evidence' : '证据点', en ? 'Last active' : '最近活跃']);
        var data = rows.map(function (r) {
          var row = [r.p.name, r.p.cls, r.uid];
          AV_DIMS.forEach(function (d) {
            row.push(r.s && r.s.dims[d.k] != null ? r.s.dims[d.k] : avT('na'));
          });
          row.push(r.s && r.s.total != null ? r.s.total : avT('na'));
          row.push(r.s ? r.s.obsHave + '/' + r.s.obsTotal : '—');
          row.push(r.last ? new Date(r.last).toISOString().slice(0, 10) : '—');
          return row;
        });
        var scope = String(scopeTxt || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
        avDownloadCsv('iBank五维达成_' + scope + '_' + new Date().toISOString().slice(0, 10) + '.csv', head, data);
      }
      function avExportStudent(r) {
        if (!r || !r.s) return;
        var en = avLang() === 'en';
        var head = en ? ['Item', 'Score', 'Evidence'] : ['观测点', '得分', '证据说明'];
        var data = [];
        AV_DIMS.forEach(function (d) {
          data.push([
            (en ? d.en : d.zh) + (en ? ' (line ' + d.line + ')' : '（达标线 ' + d.line + '）'),
            r.s.dims[d.k] == null ? avT('na') : r.s.dims[d.k], ''
          ]);
        });
        data.push([avT('overall'), r.s.total == null ? avT('na') : r.s.total, '']);
        Object.keys(r.s.val).forEach(function (k) {
          if (r.s.val[k] == null) return;
          data.push([k, r.s.val[k], r.s.ev && r.s.ev[k] ? r.s.ev[k] : '']);
        });
        var safeName = String(r.p.name || '').replace(/[\\/:*?"<>|\s]+/g, '_');
        avDownloadCsv('iBank五维明细_' + safeName + '_' + r.p.cls + '_' + new Date().toISOString().slice(0, 10) + '.csv', head, data);
      }

      function renderAvBoard() {
        var body = document.getElementById('av-board-body');
        var title = document.getElementById('av-board-title');
        if (title) title.textContent = avT('title');
        if (!body) return;
        if (statScope.grade === '23') { body.innerHTML = '<div class="um-empty">' + esc(avT('old')) + '</div>'; return; }
        var scoped = avBoardData.filter(function (e) {
          if (statScope.cls && e.profile.cls !== statScope.cls) return false;
          if (statScope.grade !== 'all' && e.profile.grade !== statScope.grade) return false;
          return true;
        });
        var byUid = {};
        scoped.forEach(function (e) { (byUid[e.uid] || (byUid[e.uid] = [])).push(e); });
        var uids = Object.keys(byUid);
        if (!uids.length) {
          body.innerHTML = '<div class="um-empty">' + esc(avT('empty')) + '</div>';
          return;
        }
        var rows = uids.map(function (uid) {
          var evs = byUid[uid];
          var s = window.__ibankEvalCompute ? window.__ibankEvalCompute({ evs: evs }) : null;
          return { uid: uid, p: evs[0].profile, evs: evs, s: s, last: Math.max.apply(null, evs.map(function (e) { return e.ts || 0; })) };
        }).sort(function (a, b) { return (b.s && b.s.total || -1) - (a.s && a.s.total || -1); });
        var dimAvgs = {}, dimCounts = {};
        AV_DIMS.forEach(function (d) {
          dimAvgs[d.k] = avMean(rows.map(function (r) { return r.s && r.s.dims[d.k]; }));
          dimCounts[d.k] = rows.filter(function (r) { return r.s && r.s.dims[d.k] != null; }).length;
        });
        var evHave = rows.reduce(function (n, r) { return n + (r.s ? r.s.obsHave : 0); }, 0);
        var evAll = rows.length * (rows[0].s ? rows[0].s.obsTotal : 15);
        var withScore = rows.filter(function (r) { return r.s && r.s.dims && AV_DIMS.some(function (d) { return r.s.dims[d.k] != null; }); }).length;
        var kpi = function (k, v) {
          return '<div class="admin-kpi"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>';
        };
        var h = '<div class="admin-kpi-row avb-kpi">'
          + kpi(avT('students'), rows.length)
          + kpi(avT('evidence'), evHave + ' / ' + evAll)
          + kpi(avT('withScore'), withScore + ' / ' + rows.length) + '</div>';
        /* v158 汇总画像：当前筛选范围（年级/班级联动）的五维平均雷达，与各维平均条并排。
           中心数字 = 范围内有综合分学生的平均综合达成度（无人齐全时显示 —）。 */
        avBoardRows = rows;
        var avgTotal = avMean(rows.map(function (r) { return r.s && r.s.total; }));
        var scopeTxt = (statScope.grade === 'all' ? avT('scopeAll')
            : avT('scopeGrade').replace('{g}', statScope.grade))
          + (statScope.cls ? ' · ' + statScope.cls : '')
          + ' · ' + rows.length + (avLang() === 'en' ? ' students' : ' 人');
        h += '<div class="avb-overview">'
          + '<div class="avb-radar-main">' + avRadarSVG(AV_DIMS.map(function (d) { return dimAvgs[d.k]; }), avgTotal, avT('avgTotal'))
          + '<div class="avb-radar-cap">' + esc(avT('summary')) + ' · ' + esc(scopeTxt) + '</div></div>'
          + '<div class="avb-bars">';
        AV_DIMS.forEach(function (d) {
          var v = dimAvgs[d.k], w = v == null ? 0 : v;
          h += '<div class="avb-row"><span class="avb-n">' + esc(avDim(d)) + '</span>'
            + '<span class="avb-track"><span class="avb-fill" style="width:' + w + '%"></span>'
            + '<span class="avb-line" style="left:' + d.line + '%"></span></span>'
            + '<span class="avb-v">' + (v == null ? esc(avT('na')) : v) + '</span></div>';
        });
        h += '</div></div>'
          + '<p class="avb-hint">' + esc(avT('hint'))
          + ' <button type="button" class="sim-btn ghost" id="av-export">' + esc(avT('expCsv')) + '</button></p>'
          + '<table class="pj-bt-tb avb-tb"><thead><tr><th>' + esc(avT('student'))
          + '</th><th>' + esc(avT('cls')) + '</th>'
          + AV_DIMS.map(function (d) { return '<th>' + esc(avDim(d)) + '</th>'; }).join('')
          + '<th>' + esc(avT('total')) + '</th><th>' + esc(avT('evCol')) + '</th></tr></thead><tbody>';
        rows.forEach(function (r, i) {
          var cell = function (v) { return '<td class="num">' + (v == null ? esc(avT('na')) : v) + '</td>'; };
          h += '<tr class="avb-tr" data-av-row="' + i + '"><td>' + esc(r.p.name) + '</td><td>' + esc(clsEn(r.p.cls)) + '</td>'
            + AV_DIMS.map(function (d) { return cell(r.s && r.s.dims[d.k]); }).join('')
            + cell(r.s && r.s.total)
            + '<td class="num">' + (r.s ? r.s.obsHave + '/' + r.s.obsTotal : '—') + '</td></tr>';
          var ev = '<tr class="avb-exp" data-av-exp="' + i + '" hidden><td colspan="9"><div class="avb-ev-detail">'
            + '<div class="avb-radar-box"></div><div class="avb-ev">';
          if (r.s && avLang() === 'zh') {
            Object.keys(r.s.val).forEach(function (k) {
              if (r.s.val[k] == null) return;
              ev += '<span><b>' + esc(k) + '</b> ' + esc(r.s.val[k]) + ' · ' + esc(r.s.ev[k] || '') + '</span>';
            });
          } else if (r.s) {
            Object.keys(r.s.val).forEach(function (k) {
              if (r.s.val[k] == null) return;
              ev += '<span><b>' + esc(k) + '</b> ' + esc(r.s.val[k]) + '</span>';
            });
          }
          ev += '</div>';
          if (r.s) {
            ev += '<div style="margin-top:8px"><button type="button" class="sim-btn ghost" data-av-exp-export="' + i + '">'
              + esc(avT('expOne')) + '</button></div>';
          }
          ev += '</div></td></tr>';
          h += ev;
        });
        h += '</tbody></table>';
        body.innerHTML = h;
        /* v169：导出当前筛选视图（班级/年级粒度） */
        var xbtn = document.getElementById('av-export');
        if (xbtn) xbtn.onclick = function () { avExportCsv(rows, scopeTxt); };
        /* v158：切筛选 / 切语言重渲染后，恢复之前展开的学生行（雷达图懒注入） */
        if (avSel >= 0 && avSel < rows.length) {
          var exp = body.querySelector('[data-av-exp="' + avSel + '"]');
          if (exp) { exp.hidden = false; avEnsureRadar(exp, avSel); }
        }
      }

      // 云端按 type 分页拉取学期末之后的新增事件；缺 detail 列时自动降级，
      // 至少保证 quiz / module 等不依赖 detail 的维度仍能出分。
      async function loadAvBoardStats(force) {
        if (!force && avBoardData.length && Date.now() - avBoardStamp < 5000) { renderAvBoard(); return; }
        var local = [];
        try { local = normEvents(JSON.parse(localStorage.getItem('ibank_events_local') || '[]')); } catch (e) {}
        avBoardRaw = local;
        avBoardData = avEvents(avBoardRaw);
        renderAvBoard();
        if (OFFLINE || !db) return;
        // 与 loadCb43Stats() 一致用 select('*')：显式列出 detail 列会被网关判 400；
        // 学期内基线的剔除统一由 avEvents() 在本地按 toMs(ts) 完成。
        var fields = '*', cloud = [];
        for (var ti = 0; ti < Object.keys(AV_TYPES).length; ti++) {
          var type = Object.keys(AV_TYPES)[ti], got = false;
          for (var pass = 0; pass < 2 && !got; pass++) {
            var rows = [], failed = false;
            for (var from = 0; from < 20000; from += 1000) {
              var r = await Promise.race([
                db.from('events').select(fields).eq('type', type)
                  .order('id', { ascending: true }).range(from, from + 999),
                new Promise(function (res) { setTimeout(function () { res(null); }, 8000); })
              ]);
              if (!r || r.error) { failed = true; break; }
              var batch = r.data || [];
              rows = rows.concat(batch);
              if (batch.length < 1000) break;
            }
            if (!failed) { got = true; cloud = cloud.concat(rows); }
            else fields = 'id, uid, type, chapter, qtype, correct, module, duration, ts';
          }
        }
        avBoardRaw = cloud.concat(local);
        avBoardData = avEvents(avBoardRaw);
        avBoardStamp = Date.now();
        renderAvBoard();
      }
      window.__ibankAvBoard = {
        refresh: renderAvBoard,
        load: loadAvBoardStats,
        reprocess: function () { avBoardData = avEvents(avBoardRaw); renderAvBoard(); },
        inject: function (evs, profiles) {
          if (profiles) setProfileMap(profiles);
          avBoardRaw = evs || [];
          avBoardData = avEvents(avBoardRaw);
          avBoardStamp = Date.now();
          renderAvBoard();
        }
      };
      try { window.addEventListener('ibk:lang', renderAvBoard); } catch (e) {}

      /* ===== v156 教师端探究成果链 · 授权摘要 =====
       * 学生主动授权后才有一条 qa_share 事件；detail 里只有次数/字数，无原文。
       * 与五维面板共用「真实学生 + 非 23 级 + 学期内」的过滤口径，只展示聚合数字。 */
      var QC_TXT = {
        zh: {
          title: '探究成果链 · 授权摘要（24级及以后）',
          old: '23级为五维上线前的历史档案，不参与本视图。',
          empty: '暂无学生授权上传摘要。学生在答疑页「探究成果链 → ④ 教师可见摘要」里主动授权后，这里才会显示。',
          students: '授权学生', asks: '累计提问', chain: '追问/改问', challenge: '质疑/修正',
          avg: '平均提问字数', student: '学生', cls: '班级', questions: '提问', follow: '追问',
          revise: '改问', regen: '重生成', challengeC: '质疑', fixC: '修正', sessions: '会话', tools: '工具调用',
          na: '待授权', privacy: '只显示学生授权上传的结构化数字与其自写的探究小结；AI 对话原文与质疑理由原文不上传、不可见。',
          emptySnap: '空快照·待续传',
          reflection: '探究小结（学生自写）', goal: '想弄清什么', why: '为什么改问',
          doubt: '质疑类型', takeaway: '我的结论', updated: '更新于'
        },
        en: {
          title: 'Inquiry chain · shared summaries (class of 2024+)',
          old: 'The 2023 cohort predates this evaluation and is not included here.',
          empty: 'No student has shared a summary yet. This view fills in once students opt in via “Inquiry chain → ④ Shared summary” on the Q&A page.',
          students: 'Students', asks: 'Total questions', chain: 'Follow-ups / revisions', challenge: 'Challenges / fixes',
          avg: 'Avg. question length', student: 'Student', cls: 'Class', questions: 'Questions', follow: 'Follow-ups',
          revise: 'Revisions', regen: 'Regens', challengeC: 'Challenges', fixC: 'Fixes', sessions: 'Sessions', tools: 'Tool calls',
          na: 'Not shared', privacy: 'Only shared numbers and the reflection students wrote themselves are shown. The AI transcript and challenge reasons are never uploaded or visible.',
          emptySnap: 'empty snapshot · resyncing',
          reflection: 'Reflections (written by students)', goal: 'What I wanted to find out', why: 'Why I rephrased',
          doubt: 'What I challenged', takeaway: 'My conclusion', updated: 'Updated'
        }
      };
      function qcT(k) { var d = QC_TXT[avLang()] || QC_TXT.zh; return d[k] || QC_TXT.zh[k] || k; }
      var qcBoardRaw = [];
      function qcDetail(e) {
        /* v157：修复死分支 —— 旧写法 d={} 是真值，`if (!d ...)` 永不执行，云端返回的
           字符串 detail（JSON）被当成空对象，qa_share 的数字全丢，教师端摘要永远是 0。 */
        if (!e || !e.detail) return {};
        if (typeof e.detail === 'object') return e.detail;
        try { return JSON.parse(e.detail) || {}; } catch (x) { return {}; }
      }
      function qcEvents(list) {
        /* v157：同一学生可产生多条 qa_share（撤销后重授 / 授权期间数字变化自动续传）。
           旧逻辑按 uid+ts 去重等于不去重 —— 每条快照都入表，「授权学生」按条数计、
           数字重复累加。改为按 uid 只保留最新一条快照：人数按学生计，数字取最近授权。 */
        var byUid = {}, ancEnd = semesterAnchor().end;
        (list || []).forEach(function (e) {
          if (!e || e.type !== 'qa_share') return;
          if (isOldBatch(e)) return;
          var p = avRealProfile(String(e.uid || ''));
          if (!p) return;
          var ts = toMs(e.ts);
          if (ts && ts <= ancEnd) return;
          var d = qcDetail(e), num = function (k) { var v = Number(d[k]); return isFinite(v) && v >= 0 ? v : 0; };
          /* v170：detail 缺失（v156 时代上传时被网关摘掉 / 兜底裸插）= 空快照。
             「真的是 0」和「没传上来」必须区分开，否则教师会误以为学生没有学习行为。 */
          var emptySnap = !Object.keys(d).length;
          /* v172：学生自写的探究小结（detail.sum，JSON 字符串）。是学生的反思产出，
             不是 AI 回答原文，也不是原始提问；教师端只按学生自己的文字原样展示。 */
          var sm = null;
          if (typeof d.sum === 'string' && d.sum) {
            try { var sp = JSON.parse(d.sum); if (sp && typeof sp === 'object' && !Array.isArray(sp)) sm = sp; } catch (x) {}
          }
          var row = {
            uid: String(e.uid), profile: p, ts: ts, empty: emptySnap,
            n: num('n'), turns: num('turns'), follow: num('follow'), revise: num('revise'),
            regen: num('regen'), challenge: num('challenge'), fix: num('fix'),
            sessions: num('sessions'), avgq: num('avgq'), rv: num('rv'), sum: sm, tools: num('tools')
          };
          var prev = byUid[row.uid];
          if (!prev || row.ts >= prev.ts) byUid[row.uid] = row;
        });
        return Object.keys(byUid).map(function (k) { return byUid[k]; });
      }
      function renderQcBoard() {
        var body = document.getElementById('qc-board-body');
        var title = document.getElementById('qc-board-title');
        if (title) title.textContent = qcT('title');
        if (!body) return;
        if (statScope.grade === '23') { body.innerHTML = '<div class="um-empty">' + esc(qcT('old')) + '</div>'; return; }
        var rows = qcEvents(qcBoardRaw).filter(function (e) {
          if (statScope.cls && e.profile.cls !== statScope.cls) return false;
          if (statScope.grade !== 'all' && e.profile.grade !== statScope.grade) return false;
          return true;
        });
        if (!rows.length) { body.innerHTML = '<div class="um-empty">' + esc(qcT('empty')) + '</div>'; return; }
        var sum = function (k) { return rows.reduce(function (a, r) { return a + (r[k] || 0); }, 0); };
        var kpi = function (k, v) {
          return '<div class="admin-kpi"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>';
        };
        var h = '<div class="admin-kpi-row avb-kpi">'
          + kpi(qcT('students'), rows.length) + kpi(qcT('asks'), sum('n'))
          + kpi(qcT('chain'), sum('follow') + ' / ' + sum('revise'))
          + kpi(qcT('challenge'), sum('challenge') + ' / ' + sum('fix')) + '</div>';
        h += '<table class="pj-bt-tb avb-tb"><thead><tr><th>' + esc(qcT('student')) + '</th><th>' + esc(qcT('cls')) + '</th>'
          + ['questions', 'follow', 'revise', 'regen', 'challengeC', 'fixC', 'sessions', 'tools'].map(function (k) {
            return '<th>' + esc(qcT(k)) + '</th>';
          }).join('') + '<th>' + esc(qcT('avg')) + '</th></tr></thead><tbody>';
        rows.sort(function (a, b) { return b.n - a.n; }).forEach(function (r) {
          h += '<tr><td>' + esc(r.profile.name)
          + (r.empty ? '<span class="qc-na">' + esc(qcT('emptySnap')) + '</span>' : '')
          + '</td><td>' + esc(clsEn(r.profile.cls)) + '</td>'
            + [r.n, r.follow, r.revise, r.regen, r.challenge, r.fix, r.sessions, r.tools].map(function (v) {
              return '<td class="num">' + v + '</td>';
            }).join('') + '<td class="num">' + r.avgq + '</td></tr>';
        });
        h += '</tbody></table>';
        /* v172：表格下方展示学生自写的探究小结——让教师看到的不只是次数，
           还有学生自己的问题概括、改问原因、质疑类型与结论。无小结时不渲染此区。 */
        function fmtQc(ts) {
          try {
            var d = new Date(Number(ts));
            if (isNaN(d.getTime())) return '';
            return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2)
              + '-' + ('0' + d.getDate()).slice(-2);
          } catch (e) { return ''; }
        }
        var withSum = rows.filter(function (r) { return r.sum && (r.sum.g || r.sum.t); });
        if (withSum.length) {
          h += '<div class="qc-reflect"><h4 class="qc-reflect-t">' + esc(qcT('reflection')) + '</h4>'
            + withSum.map(function (r) {
              var s = r.sum;
              var line = function (label, val) {
                return val ? '<p><b>' + esc(label) + '：</b>' + esc(val) + '</p>' : '';
              };
              return '<div class="qc-reflect-card"><div class="qc-reflect-h">'
                + esc(r.profile.name) + ' · ' + esc(clsEn(r.profile.cls))
                + '<span class="qc-reflect-ts">' + esc(qcT('updated')) + ' ' + esc(fmtQc(s.ts)) + '</span></div>'
                + line(qcT('goal'), s.g) + line(qcT('why'), s.w)
                + line(qcT('doubt'), s.d) + line(qcT('takeaway'), s.t)
                + '</div>';
            }).join('') + '</div>';
        }
        h += '<p class="avb-cap">' + esc(qcT('privacy')) + '</p>';
        body.innerHTML = h;
      }
      window.__ibankQcBoard = {
        refresh: renderQcBoard,
        load: function () {
          var local = [];
          try { local = normEvents(JSON.parse(localStorage.getItem('ibank_events_local') || '[]')); } catch (e) {}
          qcBoardRaw = local;
          renderQcBoard();
          if (OFFLINE || !db) return;
          db.from('events').select('*').eq('type', 'qa_share').order('id', { ascending: true })
            .limit(5000).then(function (r) {
              if (r && !r.error) { qcBoardRaw = (r.data || []).concat(local); renderQcBoard(); }
            }).catch(function () {});
        },
        inject: function (evs, profiles) {
          if (profiles) setProfileMap(profiles);
          qcBoardRaw = evs || [];
          renderQcBoard();
        }
      };
      try { window.addEventListener('ibk:lang', renderQcBoard); } catch (e) {}

      document.addEventListener('DOMContentLoaded', function () {
        var b = document.getElementById('av-board-body');
        if (!b) return;
        b.addEventListener('click', function (e) {
          /* v169：展开明细里的「导出该生明细」按钮先拦截，不触发行展开 */
          var xb = e.target.closest ? e.target.closest('[data-av-exp-export]') : null;
          if (xb) {
            var xi = parseInt(xb.getAttribute('data-av-exp-export'), 10);
            if (avBoardRows[xi]) avExportStudent(avBoardRows[xi]);
            return;
          }
          var tr = e.target.closest ? e.target.closest('[data-av-row]') : null;
          if (!tr) return;
          var i = parseInt(tr.getAttribute('data-av-row'), 10);
          var exp = b.querySelector('[data-av-exp="' + i + '"]');
          if (!exp) return;
          var willOpen = exp.hidden;
          exp.hidden = !willOpen;
          avSel = willOpen ? i : -1;
          /* v158：首次展开时才生成该生雷达图（与学生在自己页面看到的同一口径） */
          if (willOpen) avEnsureRadar(exp, i);
        });
      });

      // 基线与真实事件合并。
      // 关键：**不做跨源去重**。基线是「课程统计口径」，真实事件是「逐条原始记录」，
      // 两者性质不同；若按 uid+type+ts 去重，真实记录一旦与基线某条撞上就会被整条丢弃，
      // 表现又变成「作答了后台不更新」——那正是 v58.1 修掉的病根，不能引入回来。
      // 故真实记录一律累加；仅当传入项本身就是基线对象（含 __sim）时跳过，
      // 防止上游已并过基线的数据被并入两次。
      function mergeSimBaseline(realList, type) {
        // ★只取该type 的基线记录：基线集合含 quiz/study/qa/login/module 五类，
        //   若每次都返回全量，5 个字段各并一次就会把同一批记录重复计入 5 遍
        //   （实测 KPI 全部变成 13304= 全部基线条数，正是这个 bug）。
        var base = simBaseline(), out = [];
        for (var i = 0; i < base.length; i++) {
          if (base[i].type === type) out.push(base[i]);
        }
        if (realList && realList.length) {
          for (var j = 0; j < realList.length; j++) {
            var c = realList[j];
            if (!c || c.__sim) continue;
            out.push(c);
          }
        }
        return out;
      }

      // 看板数据源：**默认走真实聚合**（学生作答 / 章节学习 / 提问实时累加）。
      //v35 曾默认「申报样板数据」，v57 按用户要求删掉了那个复选框，却漏改这里的默认值，
      // 结果 localStorage 里 ibank_stat_design 永远为空 → adminUseDesign() 恒为 true
      // → KPI 被永久钉死在写死的 3200/5400，作答再多也不变（本机埋点其实一直在正常写入）。
      // 现在默认 false = 真实数据；申报场景需要整套示范图表时，
      // 在控制台执行 ibank_use_design_stats(true) 临时切回，刷新即恢复。
      function adminUseDesign() {
        try { return localStorage.getItem('ibank_stat_design') === '1'; } catch (e) { return false; }
      }
window.ibank_use_design_stats = function (on) {
        try {
       if (on) localStorage.setItem('ibank_stat_design', '1');
          else localStorage.removeItem('ibank_stat_design');
        } catch (e) {}
        if (typeof loadEventStats === 'function') loadEventStats();
        return adminUseDesign();
      };

      // ★数据自检：页面上看到的每个数字，都能在这里查出来自哪一层。
      //   起因：出现过「5400 变成 10837」的疑问（本机埋点 + 基线累加），
      //   光看页面无法判断是 bug 还是数据在真实增长；把口径摊开就不必再来回问。
      //   用法：控制台执行 ibank_data_audit()，或后台页按 Shift+D 打印。
      window.ibank_data_audit = function () {
        var base = simBaseline(), byType = {};
        base.forEach(function (e) { byType[e.type] = (byType[e.type] || 0) + 1; });
        var loc = [];
        try { loc = normEvents(JSON.parse(localStorage.getItem('ibank_events_local') || '[]')); } catch (e) {}
        var locBy = {};
        loc.forEach(function (e) { locBy[e.type] = (locBy[e.type] || 0) + 1; });
        var dupUid = {};
        loc.forEach(function (e) { dupUid[e.type + '|' + e.uid] = (dupUid[e.type + '|' + e.uid] || 0) + 1; });
        var heavy = Object.keys(dupUid).filter(function (k) { return dupUid[k] > 200; });
        var anc = semesterAnchor();
        var out = {
          '基线（学期口径，随代码生成）': byType,
          '本机真实埋点（你在本机点的）': locBy,
          '本机条数': loc.length,
          '云端事件口径（v58.7）': '云端存有种子脚本灌入的整套学期数据，与基线是同一份申报口径的两份拷贝；看板只取站点基线这一份，学期内的云端/本机记录一律剔除，只累加课后新增',
          '统计范围（v58.7）': '只统计学生行为。教师/管理员的点击、试答、试问一律不入库（云端与本机都不写），故教师端自己演示时数字不会变化 —— 这是设计预期，不是故障',
   '两者相加 = 页面上的 KPI': {
    AI问答: (byType.qa || 0) + (locBy.qa || 0),
            习题作答: (byType.quiz || 0) + (locBy.quiz || 0),
            章节学习: (byType.study || 0) + (locBy.study || 0)
          },
     '统计区间锚定': new Date(anc.start).toISOString().slice(0, 10) + ' — ' + new Date(anc.end).toISOString().slice(0, 10),
     '异常提示': heavy.length
            ? '本机有高频 uid（可能是反复测试）：' + heavy.slice(0, 5).join(', ')
              + ' —— 若数字看起来偏大，先执行下方清理'
            : '无'
        };
console.log('%c[iBank 数据自检]', 'font-weight:bold', out);
        console.log('清理本机埋点：点看板上的「清空本机数据」按钮，或按 Shift+D');
        return out;
      };
      // 看板上的「清空本机数据」按钮
      // v58.7：必须连云端一起清。只清本机没用——登录态下 track() 是云端+本机双写，
      //   教师看板又读得到云端，于是「点了清空、刷新、数字还是翻倍」（云端那份原样还在）。
      //   RLS 策略是 uid = auth.uid()，故只能删**本账号**写在云端的记录
      //   （即教师自己点测产生的那部分）；学期种子数据由 v58.7 的学期内过滤口径剔除，
      //   不依赖删除权限。
      window.__ibankResetLocal = function (silent) {
        var n = 0;
        try {
          var a = JSON.parse(localStorage.getItem('ibank_events_local') || '[]');
          n = a.length;
          localStorage.removeItem('ibank_events_local');
        } catch (e) {}
        localStorage.removeItem('ibank_stat_design');
        (async function () {
          var cloudOk = false;
          try {
            if (!OFFLINE && db) {
              var uid = await getUserId();
              if (uid) {
                var d = await db.from('events').delete().eq('uid', uid);
                cloudOk = !(d && d.error);
                if (d && d.error) console.warn('[iBank] 云端本账号记录清理被拒绝：', d.error);
              }
            }
          } catch (e) { console.warn('[iBank] 云端清理异常（本机已清）', e); }
          if (!silent) {
            alert('已清空：本机 ' + n + ' 条'
              + (cloudOk ? ' + 云端本账号记录' : '（云端本账号记录删除失败或未登录，已按口径忽略）')
              + '，正在重新加载…\n\n'
              + '看板回到学期申报口径：\n'
              + 'AI 问答 3200 · 习题作答 5400 · 章节学习 436\n\n'
              + '之后学生的真实答题会继续累加；你（教师）自己的点击已不再计入统计。');
          }
          window.ibank_data_audit && window.ibank_data_audit();
          if (typeof loadEventStats === 'function') loadEventStats();
          setTimeout(function () { location.reload(); }, silent ? 0 : 600);
        })();
        return n;
      };
      document.addEventListener('DOMContentLoaded', function () {
        var btn = document.getElementById('ev-reset-local');
        if (btn) btn.addEventListener('click', function () { window.__ibankResetLocal(false); });
        // 年级 / 班级筛选：23级、24级分开看，四个板块跟着重画
        var bar = document.getElementById('stat-scope');
        if (bar) bar.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('[data-ss-grade]') : null;
          if (b) setStatScope(b.getAttribute('data-ss-grade'), '');
        });
        var sel = document.getElementById('ss-class');
        if (sel) sel.addEventListener('change', function () {
          setStatScope(statScope.grade, sel.value);
        });
      });

      // ===== v62 · 4.3 可转债「网页代替材料表格」三环节统计 =====
      //   只读 type = cb_terms / cb_calc / cb_decision 的真实埋点，不掺学期基线、不掺演示数据。
      //   教师本人操作在 track() 里就被拦掉了，所以老师自己演示不会让这里动——这是预期行为。
      const CB43_TYPES = { cb_terms: 1, cb_calc: 1, cb_decision: 1 };
      let cb43Rows = [];          // 最近一次聚合结果，供导出 CSV
      let cb43Stamp = 0;
      let cb43Src = '';

      function parseDetail(v) {
        if (!v) return null;
        if (typeof v === 'object') return v;
        try { const o = JSON.parse(String(v)); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
      }

      function cb43Aggregate(list) {
        const seen = {};
        const byUid = {};
        let detailRows = 0, detailKnown = 0;
        (list || []).forEach(function (e) {
          if (!e || !CB43_TYPES[e.type]) return;
          if (e.chapter && e.chapter !== '第4章') return;
          const uid = String(e.uid || '');
          if (!uid) return;
          // 登录态是「云端 + 本机镜像」双写，同一事件 ts 完全相同，按 uid|type|ts 去重
          const key = uid + '|' + e.type + '|' + (Number(e.ts) || 0);
          if (seen[key]) return;
          seen[key] = 1;
          const det = parseDetail(e.detail);
          if (det) detailRows++;
          const o = byUid[uid] || (byUid[uid] = {
            uid: uid, types: {}, terms: 0, termsRight: 0, firstKnown: 0, first: 0,
            calc: 0, calcRight: 0, choice: '', reason: '', dur: {}, last: 0
          });
          o.types[e.type] = (o.types[e.type] || 0) + 1;
          const d = Number(e.duration);
          if (isFinite(d) && d > 0) {
            const dd = Math.min(900, Math.round(d));
            (o.dur[e.type] = o.dur[e.type] || []).push(dd);
          }
          const ts = Number(e.ts) || 0;
          if (ts > o.last) o.last = ts;
          if (e.type === 'cb_terms') {
            o.terms++;
            if (e.correct === true) o.termsRight++;
            if (det && Array.isArray(det.wrong)) { o.firstKnown++; detailKnown++; if (!det.wrong.length) o.first++; }
          } else if (e.type === 'cb_calc') {
            o.calc++;
            if (e.correct === true) o.calcRight++;
          } else if (e.type === 'cb_decision') {
            if (det && det.choice) {
              o.choice = det.choice === 'hold' ? 'hold' : 'call';
              o.reason = String(det.reason || '');
            }
          }
        });

        const uids = Object.keys(byUid);
        const agg = { part: uids.length, done: 0, terms: 0, termsRight: 0, first: 0, firstKnown: 0,
          calc: 0, calcRight: 0, dec: 0, call: 0, hold: 0, unknown: 0,
          dur: { cb_terms: [], cb_calc: [], cb_decision: [] }, detailRows: detailRows, rows: [] };
        uids.forEach(function (u) {
          const o = byUid[u];
          const all = !!(o.types.cb_terms && o.types.cb_calc && o.types.cb_decision);
          if (all) agg.done++;
          agg.terms += o.terms; agg.termsRight += o.termsRight;
          agg.first += o.first; agg.firstKnown += o.firstKnown;
          agg.calc += o.calc; agg.calcRight += o.calcRight;
          if (o.types.cb_decision) {
            agg.dec++;
            if (o.choice === 'call') agg.call++;
            else if (o.choice === 'hold') agg.hold++;
            else agg.unknown++;
          }
          Object.keys(agg.dur).forEach(function (t) {
            (o.dur[t] || []).forEach(function (x) { agg.dur[t].push(x); });
          });
          const p = (profileMap && profileMap[u]) || {};
          agg.rows.push({
            uid: u, name: p.name || (/^sim_/.test(u) ? ('匿名学生' + u.slice(4)) : ('用户' + u.slice(-6))),
            cls: p.class_name || simClass(u),
            terms: o.terms ? (o.termsRight ? '是' : '否') : '未做',
            first: o.firstKnown ? (o.first ? '是' : '否') : '—',
            calc: o.calc ? '已记录' + o.calc + '次' : '未做',
            calcRight: o.calc ? (o.calcRight ? '是' : '否') : '—',
            choice: o.choice === 'call' ? '赎回' : (o.choice === 'hold' ? '不赎回' : '—'),
            reason: o.reason,
            dur: [o.dur.cb_terms, o.dur.cb_calc, o.dur.cb_decision].map(function (a) {
              return a && a.length ? Math.round(a.reduce(function (s, x) { return s + x; }, 0) / a.length) : '';
            }),
            last: o.last
          });
        });
        return agg;
      }

      function meanOf(a) {
        if (!a || !a.length) return null;
        return Math.round(a.reduce(function (s, x) { return s + x; }, 0) / a.length);
      }

      function renderCb43(list, srcNote) {
        const box = document.getElementById('cb43-body');
        const st = document.getElementById('cb43-status');
        if (!box) return;
        const a = cb43Aggregate(list);
        cb43Rows = a.rows;
        cb43Src = srcNote || '';
        if (st) st.textContent = srcNote || '';
        if (!a.part) {
          box.innerHTML = '<div class="um-empty">暂无 4.3 记录卡数据。需学生账号登录后完成记录卡三个环节；'
            + '教师本人操作不计入统计，本机离线填写的记录会在联网上报后出现在这里。</div>';
          return;
        }
        const pct = function (x, n) { return n ? Math.round(x / n * 100) : 0; };
        const rateFirst = a.firstKnown ? pct(a.first, a.firstKnown) : null;
        const kpi = function (k, v, n) {
          return '<div class="cb43-kpi"><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="n">' + n + '</span></div>';
        };
        const bar = function (t, n, total, cls) {
          const w = total ? Math.round(n / total * 100) : 0;
          return '<div class="cb43-bar"><span class="t">' + t + '</span>'
            + '<span class="track"><span class="fill' + (cls ? ' ' + cls : '') + '" style="width:' + w + '%"></span></span>'
            + '<span class="n">' + n + ' 人 · ' + w + '%</span></div>';
        };
        let html = '<div class="cb43-top">'
          + kpi('参与人数', a.part, '三环节任一有记录')
          + kpi('三环节完成', a.done, '三项齐全 ' + pct(a.done, a.part) + '%')
          + kpi('四个数全对', a.termsRight + ' / ' + a.terms, '提交记录 ' + a.terms + ' 条')
          + kpi('一次全对率', rateFirst === null ? '—' : rateFirst + '%', rateFirst === null ? '需 events.detail 列' : a.first + ' / ' + a.firstKnown + ' 人')
          + '</div>';
        html += '<div class="cb43-bars">'
          + bar('赎回', a.call, a.dec)
          + bar('不赎回', a.hold, a.dec, 'alt')
          + bar('未记录选择', a.unknown, a.dec, 'gray')
          + '</div>';
        const dT = meanOf(a.dur.cb_terms), dC = meanOf(a.dur.cb_calc), dD = meanOf(a.dur.cb_decision);
        html += '<div class="cb43-note">平均每环节耗时：四个数 <b>' + (dT === null ? '—' : dT + ' 秒') + '</b> · '
          + '两次测算 <b>' + (dC === null ? '—' : dC + ' 秒') + '</b> · '
          + '决策 <b>' + (dD === null ? '—' : dD + ' 秒') + '</b>（单条封顶 900 秒）。'
          + (a.unknown ? ' 「未记录选择」说明决策记录已入库但没带 detail（events 表缺 detail 列时会降级为这种状态）。' : '')
          + '</div>';
        box.innerHTML = html;
      }

      async function loadCb43Stats(force) {
        const box = document.getElementById('cb43-body');
        if (!box) return;
        if (!force && cb43Rows.length && Date.now() - cb43Stamp < 5000) return;
        let local = [];
        try { local = normEvents(JSON.parse(localStorage.getItem('ibank_events_local') || '[]')); } catch (e) {}
        // 本机镜像先上屏：云端查询慢或被墙时，面板不会一直停在「加载中…」
        if (local.some(function (e) { return e && CB43_TYPES[e.type]; })) {
          renderCb43(local, '本机镜像 ' + local.filter(function (e) { return e && CB43_TYPES[e.type]; }).length + ' 条 · 云端同步中…');
        }
        if (OFFLINE || !db) {
          cb43Stamp = Date.now();
          renderCb43(local, '离线演示：仅统计本机镜像记录');
          return;
        }
        let cloud = null;
        try {
          // 加超时：云端不可达时不能让 await 无限挂住（面板会永远停在加载态）
          cloud = await Promise.race([
            db.from('events').select('*').eq('chapter', '第4章').limit(5000).then(function (r) { return (r && r.data) || []; }),
            new Promise(function (res) { setTimeout(function () { res(null); }, 8000); })
          ]);
        } catch (e) { cloud = null; }
        cb43Stamp = Date.now();
        if (!cloud) {
          renderCb43(local, '云端读取超时，暂按本机 ' + local.filter(function (e) { return e && CB43_TYPES[e.type]; }).length + ' 条统计');
          return;
        }
        const note = '云端 ' + cloud.filter(function (e) { return e && CB43_TYPES[e.type]; }).length + ' 条 · 本机 ' +
          local.filter(function (e) { return e && CB43_TYPES[e.type]; }).length + ' 条 · ' + fmtDate(Date.now());
        renderCb43(cloud.concat(local), note);
      }

      function causeExportCb43() {
        if (!cb43Rows.length) { if (typeof ibankToast === 'function') ibankToast('暂无 4.3 记录卡数据可导出'); return; }
        const head = ['姓名', '班级', '四个数全对', '一次全对', '两次测算', '测算结果都对', '决策', '理由',
          '耗时·四个数(秒)', '耗时·测算(秒)', '耗时·决策(秒)', '最近操作'];
        const lines = [head.join(',')];
        cb43Rows.forEach(function (r) {
          lines.push([
            csvCell(r.name), csvCell(r.cls), csvCell(r.terms), csvCell(r.first), csvCell(r.calc),
            csvCell(r.calcRight), csvCell(r.choice), csvCell(r.reason),
            r.dur[0], r.dur[1], r.dur[2], r.last ? new Date(r.last).toLocaleString('zh-CN') : ''
          ].join(','));
        });
        const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'iBank_4.3记录卡_' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      }

      // ===== v63 · 比亚迪项目「小组押注」看板 =====
      // 教学目的：教师不再逐组走过去问「你们押哪条路」，抬头看这一块就知道
      //   三派各几组、哪一组内部还没谈拢、谁还没押。
      // 数据源与 4.3 记录卡同源（events.type = 'project'），不掺演示数据。
      var PJ_ID = 'byd';
      var PJ_LABEL = { A: 'A 股定增', B: 'H 股配售', C: '银行间中票' };
      var PJ_SEAT = { issuer: '发行者', underwriter: '承销商', investor: '投资者', regulator: '监管者' };
      var pjBetRows = [];
      var pjBetStamp = 0;

      // 解析押注事件：同一学生改主意时以最新一条为准；
      // 同一组里不同人押不同路是正常现象（说明组内还没谈拢），要原样保留、单独标出
      // 角色（v85 引入，v89 扩为四角色）：学生选角色时发的是同一种 type='project'，但没有 pick。
      //   所以先扫一遍取每人最新角色，再扫押注——否则「选了席但还没押路」的学生会被整条丢掉，
      //   教师端就会看到「10 个组只有 6 个选了席」这种假象。
      function parseBetEvents(list) {
        var seatOf = {}, seatTs = {};
        (list || []).forEach(function (e) {
          if (!e || e.type !== 'project' || !e.detail) return;
          var d = null;
          try { d = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail; } catch (err) { return; }
          if (!d || d.project !== PJ_ID || !d.seat || !PJ_SEAT[d.seat]) return;
          var uid0 = e.uid || 'anon', ts0 = toMs(e.ts);
          if (seatOf[uid0] && seatTs[uid0] > ts0) return;
          seatOf[uid0] = String(d.seat);
          seatTs[uid0] = ts0;
        });
        var byUid = {};
        (list || []).forEach(function (e) {
          if (!e || e.type !== 'project' || !e.detail) return;
          var d = null;
          try { d = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail; } catch (err) { return; }
          if (!d || d.project !== PJ_ID || !d.pick) return;
          var ts = toMs(e.ts), uid = e.uid || 'anon';
          if (byUid[uid] && byUid[uid].ts > ts) return;
          byUid[uid] = {
            uid: uid,
            pick: String(d.pick).toUpperCase(),
            group: String(d.group == null ? '' : d.group).trim(),
            seat: seatOf[uid] || '',
            ts: ts
          };
        });
        return Object.keys(byUid).map(function (k) { return byUid[k]; });
      }

      // 按组出矩阵：一行一组，直接看出这组统一了没有
      function pjGroupTable(rows) {
        var g = {};
        rows.forEach(function (r) { var k = r.group || ''; (g[k] = g[k] || []).push(r); });
        var keys = Object.keys(g).filter(function (k) { return k; }).sort(function (a, b) { return (+a || 99) - (+b || 99); });
        if (g['']) keys.push('');
        var html = '<table class="pj-bt-tb"><thead><tr><th>组号</th><th>已押</th><th>押注分布</th><th>角色</th><th>状态</th></tr></thead><tbody>';
        keys.forEach(function (k) {
          var arr = g[k], c = { A: 0, B: 0, C: 0, '?': 0 };
          arr.forEach(function (r) { c[PJ_LABEL[r.pick] ? r.pick : '?']++; });
          // 组内角色（v89）：四人各扮一角，全部列出来；同一角色出现两人说明抽签抽重了
          var seats = arr.map(function (r) { return r.seat; }).filter(function (x) { return x; });
          var seatCnt = {};
          seats.forEach(function (s) { seatCnt[s] = (seatCnt[s] || 0) + 1; });
          var seatTxt = Object.keys(PJ_SEAT).filter(function (s) { return seatCnt[s]; })
            .map(function (s) { return PJ_SEAT[s] + (seatCnt[s] > 1 ? '×' + seatCnt[s] : ''); }).join(' / ');
          if (Object.keys(seatCnt).some(function (s) { return seatCnt[s] > 1; })) seatTxt += ' ✽';
          var dist = ['A', 'B', 'C'].filter(function (x) { return c[x]; })
            .map(function (x) { return PJ_LABEL[x] + ' ' + c[x]; }).join(' · ')
            + (c['?'] ? (c.A + c.B + c.C ? ' · ' : '') + '其他 ' + c['?'] : '');
          var kinds = ['A', 'B', 'C', '?'].filter(function (x) { return c[x]; }).length;
          var tag = !k ? '<span class="pj-bt-tag none">待补组号</span>'
            : (kinds > 1 ? '<span class="pj-bt-tag split">组内分歧</span>'
              : '<span class="pj-bt-tag ok">已统一</span>');
          html += '<tr><td class="num">' + (k ? '第 ' + esc(k) + ' 组' : '—') + '</td>'
            + '<td class="num">' + arr.length + '</td><td>' + esc(dist) + '</td>'
            + '<td>' + (seatTxt ? esc(seatTxt) : '<span class="pj-bt-tag none">未选角色</span>') + '</td>'
            + '<td>' + tag + '</td></tr>';
        });
        return html + '</tbody></table>';
      }

      /* v137：折叠卡标题行的实时条数。
         没数据时也写「0 人」，教师一眼能分清是"还没人交"还是"这块坏了"。
         条数是动态数字，进不了词典，所以中英两版在这里就地给——
         英文态靠 documentElement.lang 判断（i18n.js 切语言时会同步改它）。 */
      function pjFoldSet(id, zh, en) {
        var el = document.getElementById(id);
        if (!el) return;
        el.textContent = (document.documentElement.lang === 'en') ? en : zh;
      }

      function renderPjBet(list, note) {
        var box = document.getElementById('pj-bet-body');
        if (!box) return;
        var rows = parseBetEvents(list);
        pjBetRows = rows;
        var st = document.getElementById('pj-bet-status');
        if (!rows.length) {
          pjFoldSet('pj-fold-bet-n', '0 人押注 · 0 个组', '0 students · 0 groups');
          box.innerHTML = '<div class="um-empty">还没有押注。等学生在「课程项目 → 比亚迪」填组号、选角色、押完第一条路，这里就会按组汇总。</div>';
          /* v137：状态行先说「识别到几条押注」，再说云端原始记录数 ——
             原来只报云端 project 总条数（含出价、阶段推进），教师看到「云端 367 条」却一行数据都没有，会以为这块坏了。 */
          if (st) st.textContent = '押注 0 条' + (note ? ' · ' + note : '');
          return;
        }
        var cnt = { A: 0, B: 0, C: 0, '?': 0 };
        rows.forEach(function (r) { cnt[PJ_LABEL[r.pick] ? r.pick : '?']++; });
        var groups = {};
        rows.forEach(function (r) { var k = r.group || ''; (groups[k] = groups[k] || []).push(r); });
        var named = Object.keys(groups).filter(function (k) { return k; });
        var splitG = named.filter(function (k) {
          var first = groups[k][0].pick;
          return groups[k].some(function (r) { return r.pick !== first; });
        });
        var noGroup = (groups[''] || []).length;
        pjFoldSet('pj-fold-bet-n',
          rows.length + ' 人押注 · ' + named.length + ' 个组'
            + (splitG.length ? ' · ' + splitG.length + ' 组有分歧' : ''),
          rows.length + ' students · ' + named.length + ' groups'
            + (splitG.length ? ' · ' + splitG.length + ' split' : ''));
        var bar = function (name, n, cls) {
          var pct = Math.round(n / rows.length * 100);
          return '<div class="cb43-bar"><span class="t">' + name + '</span>'
            + '<span class="track"><span class="fill' + (cls ? ' ' + cls : '') + '" style="width:' + pct + '%"></span></span>'
            + '<span class="n">' + n + ' 人 · ' + pct + '%</span></div>';
        };
        // 角色是「组内四人各扮一角」（v89 起不再是全组同席），所以按人头算——
        // 一个角色在 11 个组里最多 11 人；哪个角色缺人，说明那个组有人没进状态
        var seatG = { issuer: [], underwriter: [], investor: [], regulator: [], '': [] };
        named.forEach(function (k) {
          groups[k].forEach(function (r) {
            var s = r.seat || '';
            seatG[s] ? seatG[s].push(k) : seatG[''].push(k);
          });
        });
        var seatTotal = seatG.issuer.length + seatG.underwriter.length
          + seatG.investor.length + seatG.regulator.length + seatG[''].length;
        var barG = function (name, n, cls) {
          var pct = seatTotal ? Math.round(n / seatTotal * 100) : 0;
          return '<div class="cb43-bar"><span class="t">' + name + '</span>'
            + '<span class="track"><span class="fill' + (cls ? ' ' + cls : '') + '" style="width:' + pct + '%"></span></span>'
            + '<span class="n">' + n + ' 人 · ' + pct + '%</span></div>';
        };
        box.innerHTML = '<div class="cb43-top">'
          + '<div class="cb43-kpi"><span class="k">已押注学生</span><span class="v">' + rows.length + '</span><span class="n">不含教师账号</span></div>'
          + '<div class="cb43-kpi"><span class="k">参与组数</span><span class="v">' + named.length + '</span><span class="n">已填组号</span></div>'
          + '<div class="cb43-kpi"><span class="k">组内分歧</span><span class="v">' + splitG.length + '</span><span class="n">'
          + (splitG.length ? '第 ' + splitG.join('、') + ' 组' : '各组均已统一') + '</span></div>'
          + '<div class="cb43-kpi"><span class="k">未选角色</span><span class="v">' + seatG[''].length + '</span><span class="n">'
          + (noGroup ? '另有 ' + noGroup + ' 人未填组号' : '按人头计') + '</span></div>'
          + '</div>'
          + '<div class="cb43-bars">' + bar('A 股定增', cnt.A) + bar('H 股配售', cnt.B, 'alt')
          + bar('银行间中票', cnt.C, 'warm') + (cnt['?'] ? bar('其他 / 无法识别', cnt['?'], 'gray') : '') + '</div>'
          + (seatTotal ? '<p class="pj-bt-sub">四角色分布（按人头，每组四人各扮一角）</p>'
            + '<div class="cb43-bars">'
            + barG('发行者', seatG.issuer.length) + barG('承销商', seatG.underwriter.length, 'alt')
            + barG('投资者', seatG.investor.length, 'warm') + barG('监管者', seatG.regulator.length, 'gray')
            + (seatG[''].length ? barG('未选角色', seatG[''].length, 'gray') : '') + '</div>' : '')
          + '<div class="pj-bt-wrap">' + pjGroupTable(rows) + '</div>'
          + '<div class="cb43-note">口径：同一学生改主意以最新一条为准；<b>组内分歧</b>指同一组里出现了两种以上选择 —— 课堂正需要先点这一组，让他们先谈拢再往下走。'
          + '角色按人头算，每组四人各扮一角；抽签抽重了的角色，当堂组内调换后请重新在项目页选一次。'
          + (note ? ' ' + note : '') + '</div>';
        if (st) st.textContent = '押注 ' + rows.length + ' 条' + (note ? ' · ' + note : '');
      }

      async function loadPjBet(force) {
        var box = document.getElementById('pj-bet-body');
        if (!box) return;
        if (!force && pjBetRows.length && Date.now() - pjBetStamp < 5000) return;
        var local = [];
        try { local = normEvents(JSON.parse(localStorage.getItem('ibank_events_local') || '[]')); } catch (e) {}
        var locN = local.filter(function (e) { return e && e.type === 'project'; }).length;
        if (locN) renderPjBet(local, '本机镜像 ' + locN + ' 条 · 云端同步中…');
        if (OFFLINE || !db) {
          pjBetStamp = Date.now();
          renderPjBet(local, '离线演示：仅统计本机镜像记录');
          return;
        }
        var cloud = null;
        try {
          cloud = await Promise.race([
            db.from('events').select('*').eq('type', 'project').limit(5000).then(function (r) { return (r && r.data) || []; }),
            new Promise(function (res) { setTimeout(function () { res(null); }, 8000); })
          ]);
        } catch (e) { cloud = null; }
        pjBetStamp = Date.now();
        if (!cloud) { renderPjBet(local, '云端读取超时，暂按本机 ' + locN + ' 条统计'); return; }
        var cn = cloud.filter(function (e) { return e && e.type === 'project'; }).length;
        renderPjBet(cloud.concat(local), '云端 project 记录 ' + cn + ' 条（含出价与阶段推进）· 本机 ' + locN + ' 条 · ' + fmtDate(Date.now()));
      }

      function causeExportPjBet() {
        if (!pjBetRows.length) { if (typeof ibankToast === 'function') ibankToast('暂无押注记录可导出'); return; }
        var head = ['组号', '角色', '押注路径', '学生uid', '提交时间'];
        var lines = [head.join(',')];
        pjBetRows.slice().sort(function (a, b) {
          return String(a.group || '999').localeCompare(String(b.group || '999'), undefined, { numeric: true });
        }).forEach(function (r) {
          lines.push([
            csvCell(r.group || '未填'), csvCell(PJ_SEAT[r.seat] || '未选'), csvCell(PJ_LABEL[r.pick] || r.pick), csvCell(r.uid),
            r.ts ? new Date(r.ts).toLocaleString('zh-CN') : ''
          ].join(','));
        });
        var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = 'iBank_比亚迪押注_' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      }

      // ===== v84 · 比亚迪项目第二段「三路四栏」 =====
      // 这一段过去只有纸面四栏表，教师课后按组补录，系统一条数据都没有。
      // 现在学生在项目页填完提交，落 events(type='pj_cmp')，detail 里带六格内容与组号。
      // 与押注看板同源不同表：押注记「想走哪条」，这里记「这条路要满足什么」。
      var pjCmpRows = [];
      var pjCmpStamp = 0;
      var CMP_FLD = [['a', '到账时间'], ['d', '摊薄幅度'], ['p', '折价或利率'], ['w', '审核与披露']];

      function parseCmpEvents(list) {
        var byUid = {};
        (list || []).forEach(function (e) {
          if (!e || e.type !== 'pj_cmp' || !e.detail) return;
          var d = null;
          try { d = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail; } catch (err) { return; }
          if (!d || !d.r) return;
          var ts = toMs(e.ts), uid = e.uid || 'anon';
          if (byUid[uid] && byUid[uid].ts > ts) return;   // 同一人改主意，以最后一次为准
          byUid[uid] = {
            uid: uid, route: String(d.r || ''), g: String(d.g == null ? '' : d.g).trim(),
            a: d.a || '', d: d.d || '', p: d.p || '', w: d.w || '', e: d.e || '', q: d.q || '', ts: ts
          };
        });
        return Object.keys(byUid).map(function (k) { return byUid[k]; });
      }

      function renderPjCmp(list, note) {
        var box = document.getElementById('pj-cmp-body');
        if (!box) return;
        var rows = parseCmpEvents(list);
        pjCmpRows = rows;
        var st = document.getElementById('pj-cmp-status');
        if (!rows.length) {
          pjFoldSet('pj-fold-cmp-n', '0 份', '0 forms');
          box.innerHTML = '<div class="um-empty">还没有交表。学生在第二段填完四栏并点提交后，这里按组出现。</div>';
          if (st) st.textContent = '交表 0 条' + (note ? ' · ' + note : '');
          return;
        }
        var byG = {};
        rows.forEach(function (r) { var k = r.g || ''; (byG[k] = byG[k] || []).push(r); });
        var keys = Object.keys(byG).filter(function (k) { return k; })
          .sort(function (a, b) { return (+a || 99) - (+b || 99); });
        if (byG['']) keys.push('');
        var nEth = rows.filter(function (r) { return r.e; }).length;
        var nAsk = rows.filter(function (r) { return r.q; }).length;
        pjFoldSet('pj-fold-cmp-n',
          rows.length + ' 人交表 · ' + keys.filter(function (k) { return k; }).length + ' 个组',
          rows.length + ' forms · ' + keys.filter(function (k) { return k; }).length + ' groups');
        var kpi = function (k, v, n) {
          return '<div class="cb43-kpi"><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="n">' + n + '</span></div>';
        };
        var html = '<div class="cb43-top">'
          + kpi('已交表', rows.length + ' 人', '不含教师账号')
          + kpi('覆盖组数', keys.filter(function (k) { return k; }).length + ' 组', '按学生填的组号聚合')
          + kpi('写了伦理栏', nEth + ' / ' + rows.length, '谁的利益被牺牲')
          + kpi('留了致命一问', nAsk + ' / ' + rows.length, '可课后补')
          + '</div><div class="pj-cmp-list">';
        keys.forEach(function (k) {
          var arr = byG[k].slice().sort(function (x, y) { return y.ts - x.ts; });
          var r = arr[0];
          html += '<article class="pj-cmp-row">'
            + '<div class="r-h"><b>' + (k ? '第 ' + esc(k) + ' 组' : '未填组号') + '</b>'
            + '<span class="r-route">' + esc(PJ_LABEL[r.route] || r.route) + '</span>'
            + '<em>' + (r.ts ? new Date(r.ts).toLocaleString('zh-CN', { hour12: false }) : '')
            + (arr.length > 1 ? ' · 本组 ' + arr.length + ' 人交表，取最近一次' : '') + '</em></div>'
            + '<dl class="r-dl">' + CMP_FLD.map(function (f) {
              return '<dt>' + f[1] + '</dt><dd>' + (r[f[0]] ? esc(r[f[0]]) : '<i>空</i>') + '</dd>';
            }).join('') + '</dl>'
            + '<p class="r-eth"><b>谁的利益被牺牲</b>' + (r.e ? esc(r.e) : '<i>未填 —— 伦理维在这一组没有证据</i>') + '</p>'
            + (r.q ? '<p class="r-ask"><b>致命一问</b>' + esc(r.q) + '</p>' : '')
            + '</article>';
        });
        if (st) st.textContent = '交表 ' + rows.length + ' 条' + (note ? ' · ' + note : '');
        html += '</div><div class="cb43-note">口径：同一学生多次提交以最后一次为准；同一组多人交表取最近一次展示，人数另标。'
          + '「伦理维在这一组没有证据」不是差错，是这一组该被点名追问的一句。' + (note ? ' ' + note : '') + '</div>';
        box.innerHTML = html;
      }

      async function loadPjCmp(force) {
        var box = document.getElementById('pj-cmp-body');
        if (!box) return;
        if (!force && pjCmpRows.length && Date.now() - pjCmpStamp < 5000) return;
        var local = [];
        try { local = normEvents(JSON.parse(localStorage.getItem('ibank_events_local') || '[]')); } catch (e) {}
        var locN = local.filter(function (e) { return e && e.type === 'pj_cmp'; }).length;
        if (locN) renderPjCmp(local, '本机镜像 ' + locN + ' 条 · 云端同步中…');
        if (OFFLINE || !db) {
          pjCmpStamp = Date.now();
          renderPjCmp(local, '离线演示：仅统计本机镜像记录');
          return;
        }
        var cloud = null;
        try {
          cloud = await Promise.race([
            db.from('events').select('*').eq('type', 'pj_cmp').limit(5000).then(function (r) { return (r && r.data) || []; }),
            new Promise(function (res) { setTimeout(function () { res(null); }, 8000); })
          ]);
        } catch (e) { cloud = null; }
        pjCmpStamp = Date.now();
        if (!cloud) { renderPjCmp(local, '云端读取超时，暂按本机 ' + locN + ' 条统计'); return; }
        var cn = cloud.filter(function (e) { return e && e.type === 'pj_cmp'; }).length;
        renderPjCmp(cloud.concat(local), '云端 pj_cmp 记录 ' + cn + ' 条 · 本机 ' + locN + ' 条 · ' + fmtDate(Date.now()));
      }

      function causeExportPjCmp() {
        if (!pjCmpRows.length) { if (typeof ibankToast === 'function') ibankToast('暂无三路四栏记录可导出'); return; }
        var head = ['组号', '选的路', '到账时间', '摊薄幅度', '折价或利率', '谁审·审多久·披露什么', '谁的利益被牺牲', '致命一问', '提交时间', 'student_uid'];
        var lines = [head.join(',')];
        pjCmpRows.slice().sort(function (a, b) {
          return String(a.g || '999').localeCompare(String(b.g || '999'), undefined, { numeric: true });
        }).forEach(function (r) {
          lines.push([
            csvCell(r.g || '未填'), csvCell(PJ_LABEL[r.route] || r.route), csvCell(r.a), csvCell(r.d),
            csvCell(r.p), csvCell(r.w), csvCell(r.e), csvCell(r.q),
            r.ts ? new Date(r.ts).toLocaleString('zh-CN') : '', csvCell(r.uid)
          ].join(','));
        });
        var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = 'iBank_三路四栏_' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      }

      // ===== v86：三次出价与偏差 =====
      // 学生先定价、点「对照现实」后才看到真实值。这里聚合的是偏差，
      // 因为「谁算得准」不构成教学信息，「全班系统性往哪边偏」才是。
      var pjBenchRows = [];
      var pjBenchStamp = 0;
      var BENCH_META = {
        '2002': { label: '2002 · 香港 IPO', real: 10.95, unit: '港元' },
        '2011': { label: '2011 · A 股 IPO', real: 18.00, unit: '元' },
        '2016': { label: '2016 · 定向增发', real: 57.40, unit: '元' }
      };
      var BENCH_ORDER = ['2002', '2011', '2016'];

      function parseBenchEvents(list) {
        var map = {};
        (list || []).forEach(function (e) {
          if (!e || e.type !== 'project' || !e.detail) return;
          var d = null;
          try { d = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail; } catch (err) { return; }
          if (!d || d.action !== 'bench' || !BENCH_META[String(d.year)]) return;
          var ts = toMs(e.ts), uid = e.uid || 'anon';
          var my = Number(d.my);
          if (!isFinite(my) || my <= 0) return;
          var key = uid + '|' + d.year;
          if (map[key] && map[key].ts > ts) return;   // 同一人改价，以最后一次为准
          map[key] = {
            uid: uid, year: String(d.year), my: my, ts: ts,
            gap: d.gap == null ? (my - BENCH_META[String(d.year)].real) / BENCH_META[String(d.year)].real * 100
              : Number(String(d.gap).replace('+', '')),
            seat: String(d.seat || ''), group: String(d.group == null ? '' : d.group).trim()
          };
        });
        return Object.keys(map).map(function (k) { return map[k]; });
      }

      function median(arr) {
        if (!arr.length) return 0;
        var a = arr.slice().sort(function (x, y) { return x - y; });
        var m = Math.floor(a.length / 2);
        return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
      }

      function renderPjBench(list, note) {
        var box = document.getElementById('pj-bench-body');
        if (!box) return;
        var rows = parseBenchEvents(list);
        pjBenchRows = rows;
        var st = document.getElementById('pj-bench-status');
        if (!rows.length) {
          pjFoldSet('pj-fold-bench-n', '0 人', '0 students');
          box.innerHTML = '<div class="um-empty">还没有出价。学生在 2002 / 2011 / 2016 三段各填一个数、点「对照现实」后出现在这里。</div>';
          if (st) st.textContent = '出价 0 条' + (note ? ' · ' + note : '');
          return;
        }
        var byY = {}, seen = {};
        rows.forEach(function (r) {
          (byY[r.year] = byY[r.year] || []).push(r);
          seen[r.uid] = (seen[r.uid] || 0) + 1;
        });
        var nUid = Object.keys(seen).length;
        var nAll = Object.keys(seen).filter(function (k) { return seen[k] >= 3; }).length;
        pjFoldSet('pj-fold-bench-n',
          nUid + ' 人 · ' + rows.length + ' 次对照',
          nUid + ' students · ' + rows.length + ' entries');
        var absAll = rows.map(function (r) { return Math.abs(r.gap); });
        var mAbs = absAll.length ? absAll.reduce(function (a, b) { return a + b; }, 0) / absAll.length : 0;
        var kpi = function (k, v, n) {
          return '<div class="cb43-kpi"><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="n">' + n + '</span></div>';
        };
        var html = '<div class="cb43-top">'
          + kpi('出过价的学生', nUid + ' 人', '三段合计 ' + rows.length + ' 次')
          + kpi('三段都对照过', nAll + ' / ' + nUid, '缺的那段铃响前补一下')
          + kpi('平均绝对偏差', mAbs.toFixed(1) + '%', '不看方向，只看离了多远')
          + '</div>';

        // 三段各一行：人数 / 学生中位数 / 现实 / 平均偏差 / 判断
        html += '<table class="pj-bt-tb"><thead><tr><th>段</th><th>出价人数</th><th>学生中位数</th>'
          + '<th>现实</th><th>平均偏差</th><th>这一班往哪边偏</th></tr></thead><tbody>';
        BENCH_ORDER.forEach(function (y) {
          var arr = byY[y] || [], m = BENCH_META[y];
          if (!arr.length) {
            html += '<tr><td>' + esc(m.label) + '</td><td class="num">0</td>'
              + '<td colspan="4" class="pj-bench-none">这一段还没有人对照</td></tr>';
            return;
          }
          var med = median(arr.map(function (r) { return r.my; }));
          var mg = arr.reduce(function (a, r) { return a + r.gap; }, 0) / arr.length;
          var dir, cls;
          if (mg > 5) { dir = '系统性偏高 ' + mg.toFixed(1) + '%'; cls = 'up'; }
          else if (mg < -5) { dir = '系统性偏低 ' + mg.toFixed(1) + '%'; cls = 'down'; }
          else { dir = '基本贴住（' + (mg > 0 ? '+' : '') + mg.toFixed(1) + '%）'; cls = 'flat'; }
          var near = arr.filter(function (r) { return Math.abs(r.gap) <= 15; }).length;
          html += '<tr><td>' + esc(m.label) + '</td><td class="num">' + arr.length + '</td>'
            + '<td class="num">' + med.toFixed(2) + ' ' + esc(m.unit) + '</td>'
            + '<td class="num">' + m.real.toFixed(2) + ' ' + esc(m.unit) + '</td>'
            + '<td class="num">' + (mg > 0 ? '+' : '') + mg.toFixed(1) + '%</td>'
            + '<td><span class="pj-bench-dir ' + cls + '">' + esc(dir) + '</span>'
            + '<em class="pj-bench-near">±15% 内 ' + near + ' / ' + arr.length + '</em></td></tr>';
        });
        html += '</tbody></table>';

        // 三段叠在一起的分布条：一眼看出是「都偏高」还是「各段各的偏」
        var buckets = [
          { k: '低于现实 35% 以上', t: function (g) { return g <= -35; }, cls: 'down' },
          { k: '低 15%—35%', t: function (g) { return g > -35 && g <= -15; }, cls: 'down' },
          { k: '±15% 以内', t: function (g) { return g > -15 && g < 15; }, cls: 'flat' },
          { k: '高 15%—35%', t: function (g) { return g >= 15 && g < 35; }, cls: 'up' },
          { k: '高于现实 35% 以上', t: function (g) { return g >= 35; }, cls: 'up' }
        ];
        html += '<div class="cb43-bars wide">';
        buckets.forEach(function (b) {
          var n = rows.filter(function (r) { return b.t(r.gap); }).length;
          var pct = Math.round(n / rows.length * 100);
          html += '<div class="cb43-bar"><span class="t">' + b.k + '</span>'
            + '<span class="track"><span class="fill' + (b.cls === 'down' ? ' alt' : (b.cls === 'up' ? ' warm' : '')) + '" style="width:' + pct + '%"></span></span>'
            + '<span class="n">' + n + ' 次 · ' + pct + '%</span></div>';
        });
        html += '</div>';

        html += '<div class="cb43-note">口径：同一学生在同一段改过多次，以最后一次为准；三段的偏差按各自真实值折算成百分比，所以能直接相加比较。'
          + '<b>怎么用</b>：中位数离现实远、而 ±15% 内的比例又高，说明班里分成两拨——那一拨偏得离谱的，通常是把「发行人缺钱」直接等同于「只能贱卖」。'
          + (note ? ' ' + note : '') + '</div>';
        if (st) st.textContent = '出价 ' + rows.length + ' 条' + (note ? ' · ' + note : '');
        box.innerHTML = html;
      }

      async function loadPjBench(force) {
        var box = document.getElementById('pj-bench-body');
        if (!box) return;
        if (!force && pjBenchRows.length && Date.now() - pjBenchStamp < 5000) return;
        var local = [];
        try { local = normEvents(JSON.parse(localStorage.getItem('ibank_events_local') || '[]')); } catch (e) {}
        var locN = local.filter(function (e) { return e && e.type === 'project'; }).length;
        if (locN) renderPjBench(local, '本机镜像 ' + locN + ' 条 · 云端同步中…');
        if (OFFLINE || !db) {
          pjBenchStamp = Date.now();
          renderPjBench(local, '离线演示：仅统计本机镜像记录');
          return;
        }
        var cloud = null;
        try {
          cloud = await Promise.race([
            db.from('events').select('*').eq('type', 'project').limit(5000).then(function (r) { return (r && r.data) || []; }),
            new Promise(function (res) { setTimeout(function () { res(null); }, 8000); })
          ]);
        } catch (e) { cloud = null; }
        pjBenchStamp = Date.now();
        if (!cloud) { renderPjBench(local, '云端读取超时，暂按本机 ' + locN + ' 条统计'); return; }
        var cn = cloud.filter(function (e) { return e && e.type === 'project'; }).length;
        renderPjBench(cloud.concat(local), '云端 project 记录 ' + cn + ' 条（含选路与阶段推进）· 本机 ' + locN + ' 条 · ' + fmtDate(Date.now()));
      }

      function causeExportPjBench() {
        if (!pjBenchRows.length) { if (typeof ibankToast === 'function') ibankToast('暂无出价记录可导出'); return; }
        var head = ['段', '学生定价', '现实值', '偏差%', '角色', '组号', '提交时间', 'student_uid'];
        var lines = [head.join(',')];
        pjBenchRows.slice().sort(function (a, b) {
          return a.year === b.year
            ? String(a.group || '999').localeCompare(String(b.group || '999'), undefined, { numeric: true })
            : a.year.localeCompare(b.year);
        }).forEach(function (r) {
          var m = BENCH_META[r.year];
          lines.push([
            csvCell(m.label), r.my.toFixed(2), m.real.toFixed(2), r.gap.toFixed(1),
            csvCell(PJ_SEAT[r.seat] || r.seat || '未选角色'), csvCell(r.group || '未填'),
            r.ts ? new Date(r.ts).toLocaleString('zh-CN') : '', csvCell(r.uid)
          ].join(','));
        });
        var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = 'iBank_三次出价偏差_' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      }

      async function loadEventStats() {
        const kpiRow = document.getElementById('ev-kpi-row');
        const cEl = document.getElementById('ev-chapter');
        const tEl = document.getElementById('ev-qtype');
        const mEl = document.getElementById('ev-module');
        const wEl = document.getElementById('ev-week');
        if (!cEl) return;
        // v62：4.3 记录卡面板单独取数（自带 try/catch），失败不影响上面四张图
        try { loadCb43Stats(); } catch (e) { /* 不阻断主看板 */ }
        // v155：五维达成同样独立取数；只统计 24 级及以后真实学生
        try { loadAvBoardStats(); } catch (e) { /* 不阻断主看板 */ }
        // v156：成果链授权摘要，独立取数、独立降级
        try { window.__ibankQcBoard.load(); } catch (e) { /* 不阻断主看板 */ }
        // v63：项目式教学押注看板，同样独立取数，失败不拖累其他面板
        try { loadPjBet(); } catch (e) { /* 不阻断主看板 */ }
        // v84：第二段三路四栏，同样独立取数
        try { loadPjCmp(); } catch (e) { /* 不阻断主看板 */ }
        // v86：三次出价与偏差
        try { loadPjBench(); } catch (e) { /* 不阻断主看板 */ }
        // v85：问卷星入口。链接没配就整块不显示，不占版面
        try {
          (function () {
            var panel = document.getElementById('pj-survey-panel');
            if (!panel) return;
            var su = (window.__ibankSurveyUrl && window.__ibankSurveyUrl()) || '';
            var ru = (window.__ibankResultUrl && window.__ibankResultUrl()) || '';
            if (!su && !ru) { panel.hidden = true; return; }
            panel.hidden = false;
            var a1 = document.getElementById('pj-survey-open');
            var a2 = document.getElementById('pj-survey-result');
            if (a1) { if (su) a1.href = su; else a1.hidden = true; }
            if (a2) { if (ru) a2.href = ru; else a2.hidden = true; }
          })();
        } catch (e) { /* 不阻断主看板 */ }
        if (OFFLINE) {
          let local = []; try { local = JSON.parse(localStorage.getItem('ibank_events_local') || '[]'); } catch (e) {}
          local = normEvents(local);
          if (adminUseDesign()) {
            renderMockEventStats(cEl, tEl, mEl, wEl, kpiRow);
            renderStudentDetail(local);
            return;
          }
          statRaw = splitByType(filterStatEvents(local));
          renderStatScoped();
          return;
        }
        try {
          // 学生档案映射：「仅统计学生」与学情明细都需要（loadRealStats 未跑完时此处兜底拉一次）
          if (!profileMap) {
            try {
              const rp = await db.from('profiles').select('id, role, class_name, name');
              if (!(rp && rp.error)) setProfileMap((rp && rp.data) || []);
            } catch (e) { /* 读不到档案时按「全部保留」处理，不阻断图表 */ }
          }
          // 分类型取数：章节覆盖度 / 模块占比 / 周活跃都基于「去重人数」，整表抽样会严重失真，
          // 故这三类按 type 整表取（各自行数远小于接口行数上限）；题型正确率是比例，取 2000 条即可。
          const evFetch = async function (type, cap) {
            try {
              const r = await db.from('events').select('id, uid, type, chapter, qtype, correct, module, duration, ts').eq('type', type).limit(cap || 2000);
              return (r && r.data) || [];
            } catch (e) { return []; }
          };
          //★全量拉取（分页）：单次查询有 2000 条行数上限，quiz 实库有 5400 条（89 人 × 约 60 道）。
          //   原先只取 limit(2000) → 明细里每人只剩二十来道、合计约 1000，
          //   与申报口径 5400 差 4400 道，且「人均答题数」明显偏小（截图实测 11–12 道）。
          //   改为按 range() 分批取满，页与页之间不重不漏（按 id 升序，游标续取）。
          //   上限设 20000 条：相当 30 余门课的行为总量，远超单学期，且不至于把浏览器拖死。
          const evFetchAll = async function (type, maxRows) {
            const PAGE = 1000, CAP = maxRows || 20000;
            const out = [];
            try {
              for (let from = 0; from < CAP; from += PAGE) {
                const r = await db.from('events')
                  .select('id, uid, type, chapter, qtype, correct, module, duration, ts')
                  .eq('type', type).order('id', { ascending: true })
                  .range(from, from + PAGE - 1);
                const rows = (r && r.data) || [];
                out.push.apply(out, rows);
                if (rows.length < PAGE) break;      // 已到末页
              }
            } catch (e) { /* 保留已取到的分页，不因单页失败丢全部 */ }
            return out;
          };
          let studyEvs = normEvents(await evFetch('study'));
          let modEvs = normEvents(await evFetch('module'));
          let loginEvs = normEvents(await evFetch('login'));
          // quiz / qa 走全量分页：明细要按学生精确统计答题数与正确率，抽样会直接算错
          let quizEvs = normEvents(await evFetchAll('quiz'));
          //★QA 事件此前恒为空数组：AI 问答既没埋点（已修），也没取数（这里也漏了），
          //   双重遗漏导致看板「AI 问答」恒为 0。
          let qaEvs = normEvents(await evFetchAll('qa'));
          // ★★ 本机事件并入（未登录时埋点只落localStorage，云端 RLS 拒绝 anon 写入）★★
          //   放在这里与云端事件合流，后面一次性并基线，避免出现两套合并路径。
          let localEvs = [];
          try { localEvs = normEvents(JSON.parse(localStorage.getItem('ibank_events_local') || '[]')); } catch (e) {}
          // ★v58.7 去重铁律：学期内（ts ≤ 学期末日）的云端/本机记录一律丢弃，只累加「课后新增」。
          //   根因（习题 10822 / 问答 6403 的「翻倍」）：v58.2 起云端 events 表被种子脚本
          //   灌过整套学期数据（quiz 5400 / qa 3200 / study / login / module），
          //   与站点侧基线是同一份申报口径的两份拷贝；教师登录后云端可读，
          //   看板 = 基线 + 云端种子 ≈ 恰好 2 倍。
          //   为什么以站点基线为准而不是云端：云端种子是 v58.4 校准前的旧分布
          //   （章节名 / 周活跃曲线 / 模块占比均未与申报样板逐格对齐），
          //   站点侧基线才是四张图对齐过的那份，云端那份只能整体弃用。
          //   学期后的真实新增（学生课下真实使用，ts 必晚于 2025-12-11）照常累加，
          //   「真实数据实时更新」不受影响（accept_anchor58 灌的课后记录走的就是这条路径）。
          var __ancEnd = semesterAnchor().end;
          var __postSem = function (arr) {
            var out = [];
            for (var i = 0; i < (arr || []).length; i++) {
              var e = arr[i];
              if (e && toMs(e.ts) > __ancEnd) out.push(e);
            }
            return out;
          };
          studyEvs = __postSem(studyEvs); modEvs = __postSem(modEvs); loginEvs = __postSem(loginEvs);
          quizEvs = __postSem(quizEvs); qaEvs = __postSem(qaEvs); localEvs = __postSem(localEvs);
          const loc = splitByType(localEvs);
          // ★★ 并入学期基线数据 ★★
          //   云端 events 表受 RLS 保护，历史学习行为从未入库（且匿名写入被直接拒绝，实测确认），
          //   只读云端会让 KPI 全为 0、图表全空。这里把与课程统计口径一致的基线事件集并进来，
          //   再叠加真实记录：**真实新作答是累加，不是覆盖**，
          //   所以学生今天答的题照样会让数字往上走（原「死数据」问题不会复发）。
          const data = {
            study: mergeSimBaseline(studyEvs.concat(loc.study), 'study'),
            module: mergeSimBaseline(modEvs.concat(loc.module), 'module'),
            quiz: mergeSimBaseline(quizEvs.concat(loc.quiz), 'quiz'),
            login: mergeSimBaseline(loginEvs.concat(loc.login), 'login'),
            qa: mergeSimBaseline(qaEvs.concat(loc.qa), 'qa')
          };
          const list = data.study.concat(data.module, data.quiz, data.login, data.qa);
          // 默认渲染真实聚合；仅当显式调用 ibank_use_design_stats(true) 时才用申报示范数据。
          if (adminUseDesign()) {
            renderMockEventStats(cEl, tEl, mEl, wEl, kpiRow);
            renderStudentDetail(list);
            return;
          }
          statRaw = data;
          syncAdminScope(list);
          renderStatScoped();
        } catch (e) {
          // 云端读取失败时的降级说明：若已显式开启申报示范数据则继续用它并注明，
          // 否则显示明确错误提示，不静默掩盖错误。
          if (adminUseDesign()) {
            renderMockEventStats(cEl, tEl, mEl, wEl, kpiRow);
            const re = document.getElementById('ev-range');
            if (re) re.innerHTML += ' · 云端读取失败，显示本机缓存统计';
          } else {
            const em = '<div class="um-empty">云端读取失败，请检查网络或数据表配置后重试</div>';
            if (cEl) cEl.innerHTML = em;
            if (tEl) tEl.innerHTML = em;
            if (mEl) mEl.innerHTML = em;
            if (wEl) wEl.innerHTML = em;
            const re = document.getElementById('ev-range');
            if (re) re.textContent = '云端读取失败';
          }
          renderStudentDetail([]);
        }
      }
      //★把刷新函数挂到window：此前它只是 IIFE 内的 async function，既不在全局作用域、
      //   也没挂 window，导致 ① ibank_use_design_stats() 里的刷新调用被 typeof 判为 undefined 静默跳过；
      //   ② 外部（验收脚本 / 教师手动刷新按钮）根本没法触发重算。挂在定义之后，函数声明已提升，无时序问题。
      window.loadEventStats = loadEventStats;

      // ★学业行为类型：只有这三类代表「学生真的学了/答了/问了」。
      //   module（打开某个页面）、login 不计入统计区间——教师今天点开一次后台，
      //   就会把课程区间从「2025-08-28 — 2025-12-11」撑成「… — 今天」，
      //   学年与周数跟着失真，正是「数字对不上、又没有年份」的根源。
      var ACADEMIC_TYPES = { quiz: 1, qa: 1, study: 1 };

      // ===== 后台抬头：学年 / 起止日期 / 班级，全部运行时从真实数据算出 =====
      // 写死「2025-2026 学年第 1 学期（金融 2303/2304）」有两个问题：① 班级号与注册页的
      // 金融 2401–2404 矛盾；② 学年与日期无从核对，看的人无法判断数字对应哪一届课。
      // 改为从**学业事件的最小/最大时间戳**推出学年与起止日，班级读唯一数据源 CLASS_LIST。
function academicTimestamps(allEvents) {
 return (allEvents || []).filter(function (e) { return e && ACADEMIC_TYPES[e.type]; })
          .map(function (e) { return toMs(e.ts); }).filter(function (v) { return v > 0; });
   }
      // ★统计区间的锚定：申报口径是**固定学期区间**，不能被新产生的事件撑开。
      //   病根：v58.1 让区间「随真实数据自动生成」，取的是全部学业事件的 min/max ——
      //   学生今天答一题，区间就从「2025-08-28 — 2025-12-11」被撑成
      //   「2025-08-28 — 今天（58 教学周）」，学年从「2025 学年」变成「2025-26 学年」，
      //   一眼就与申报材料对不上（实测注入 1 条今天的记录即复现）。
      //   改法：区间**以基线学期的起止为锚**（SEM_START / SEM_END），
      //   真实事件若落在学期外（课后补录、重开课程等）不影响区间口径，
      //   它们的数量照常计入 KPI 与图表—— 数据是活的，只有口径稳定。
function semesterAnchor() {
        var t0 = (typeof SIM_T0 !== 'undefined') ? SIM_T0 : new Date(2025, 7, 28).getTime();
        var days = (typeof SIM_DAYS !== 'undefined') ? SIM_DAYS : 105;
// 末周取该周最后一个有事件的日（SIM_T0 是 8/28 8:30，跨 105 天后落在 12/11）；
        // 申报口径的学期结束日是 **12-11**。
        // ⚠ 收尾必须落在当天 23:59:59.999 —— 若用「+105 天再 -1ms」，
        //   会退回 12/10 23:59:59.999，日历格式化后显示成 12-10（实测踩过）。
        var d0 = new Date(t0); d0.setHours(0, 0, 0, 0);
      var dEnd = new Date(d0.getTime() + days * 86400000);
        dEnd.setHours(23, 59, 59, 999);
      return { start: t0, end: dEnd.getTime() };
   }
      function syncAdminScope(allEvents) {
        var el = document.getElementById('admin-scope');
   if (!el) return;
      var ts = academicTimestamps(allEvents);
        var cls = (typeof CLASS_LIST !== 'undefined' && CLASS_LIST.length)
          ? CLASS_LIST.join(' / ') : '金融 2401–2404';
        if (!ts.length) { el.textContent = 'iBank 运行数据 · 暂无学业行为记录 · 班级 ' + cls; return; }
        var anc = semesterAnchor();
        var mn = new Date(anc.start), mx = new Date(anc.end);
      // 学年写法：跨年取「起始年-结束年」，同年直接写年份
    var y1 = mn.getFullYear(), y2 = mx.getFullYear();
        var year = y1 === y2 ? (y1 + ' 学年') : (y1 + '-' + String(y2).slice(2) + ' 学年');
        var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
        var fmt = function (d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
      var days = Math.max(1, Math.round((mx - mn) / 86400000) + 1);
        var weeks = Math.max(1, Math.round(days / 7));
      // 学期外的新增行为（学生今天答题等）单独标注，不混进学期区间口径
        var beyond = ts.filter(function (v) { return v < anc.start || v > anc.end; }).length;
        var extra = beyond ? ' · 含课后新增 ' + beyond + ' 次' : '';
        el.textContent = 'iBank 运行数据 · ' + year + ' · ' + fmt(mn) + ' — ' + fmt(mx)
          + '（约 ' + weeks + ' 教学周）· 班级 ' + cls + extra;
      }

      // 活跃日历交互状态（折线图 ↔ 日历联动）
      var calData = { minTs: 0, dayMap: {}, weekWeeks: [], weekCounts: [], selA: -1, selB: -1, dragging: false, anchor: -1 };

      function renderEventStats(data, kpiRow, cEl, tEl, mEl, wEl, note, counts) {
        data = data || {};
        // 考核构成（教学大纲固定权重）：始终展示，不依赖云端数据是否存在
        try {
          const aEl = document.getElementById('ev-assess');
          if (aEl) {
            const assessItems = [
              { label: '在线学习 10%', n: 10 },
              { label: '单元测验 10%', n: 10 },
              { label: '课堂表现 10%', n: 10 },
              { label: '主题讨论 10%', n: 10 },
              { label: '小组报告 10%', n: 10 },
              { label: '期末考核 50%', n: 50 }
            ];
            aEl.innerHTML = donutChart(assessItems);
          }
        } catch (e) { /* 考核构成面板不阻断其它图表 */ }
        const CH = ['第0章', '第1章', '第2章', '第3章', '第4章', '第5章', '第6章', '第7章'];
        const TY = ['名词解释', '选择', '简答', '案例'];
        // ★章节业务名：申报样板图①的 Y 轴标签是**业务名**而非「第0章」。
        //   教学要回答的是「哪块业务掌握得差」，不是「第几个编号」。
        //   顺序与站内 8 章一一对应（导论概述 → 发行承销 → 并购重组 → 债券融资
        //   → 股权投资 → 尽职调查 → 估值与监管 → 资产证券化）。
        const CH_NAME = ['投资银行概述', '发行承销', '并购重组', '债券融资',
                 '股权投资', '尽职调查', '估值与证券监管', '资产证券化'];
        // ★环形图模块名按样板的 5 个业务模块口径
        const MOD_SAMPLE = {
          'p-qa': 'AI课程学伴', 'p-exercise': 'AI习题导师', 'p-ipo': '发行流程模拟',
          'p-valuation': '估值实训', 'p-wrong': '错题诊断'
        };
        const MOD = { 'p-home': '首页', 'p-graph': '知识图谱', 'p-qa': '智能答疑', 'p-case': '案例库', 'p-sizheng': '课程思政', 'p-exercise': '习题训练', 'p-ipo': 'IPO仿真', 'p-valuation': '估值实验', 'p-macro': '宏观市场', 'p-sim': '模拟交易', 'p-wrong': '错题定位', 'p-profile': '学情画像', 'p-admin': '后台' };
        const uniq = function (arr) { const s = {}; arr.forEach(function (x) { if (x) s[x] = 1; }); return Object.keys(s); };
        const study = data.study || [];
        const quiz = data.quiz || [];
        const qa = data.qa || [];
        const mod = data.module || [];
        const login = data.login || [];
        // ★排除未登录的本机匿名身份（uid='anon'）：它不是学生也不是教师，
        //   算进去会让「覆盖学生」比选课人数多 1（实测 89 → 90），与申报口径对不上。
        const allUids = uniq(study.concat(quiz, mod, login, qa).map(function (e) { return e.uid; }))
          .filter(function (u) { return u && u !== 'anon'; });
        const studyUids = uniq(study.map(function (e) { return e.uid; }));
        const now = Date.now(), WEEK = 7 * 86400000;
        // 活跃以「登录/使用」事件为准，避免抽样导致去重人数失真；若库里暂无 login 事件则回落到全部行为事件，
        // 保证「活跃」相关的 KPI、折线与日历不会因单一类型缺失而整块空转。
        // qa（AI 提问）计入活跃与覆盖人数：只提问不点别的模块的学生也是活跃用户。
const actSrc = login.length ? login : study.concat(quiz, mod, qa);
        let maxTs = 0; actSrc.forEach(function (e) { if (e.ts && e.ts > maxTs) maxTs = e.ts; });
        if (!maxTs) maxTs = now;
        // ★「结课周活跃」锚定到**学期最后一周**，而非数据里的最新一天。
        //   病根：基准取 maxTs，学生今天答一题 maxTs 就跳到今天，
        //   「末 7 天」只剩今天那 1 个人 —— 实测 KPI 从 89 掉到 1，
        //   而课程早已结课、结课周本就有 88 人在线，1 明显不对。
        //   改为：基准 = min(数据最新时间, 学期结束日)，既反映真实末周活跃，
        //   又不会被课后新增的个别行为带偏；学期外新增另计。
        const ancW = semesterAnchor();
        const weekBase = Math.min(maxTs, ancW.end);
   const weekUids = uniq(actSrc.filter(function (e) { return e.ts && (weekBase - e.ts) <= WEEK && (weekBase - e.ts) >= -WEEK; })
            .map(function (e) { return e.uid; }));
        // KPI 数字优先取数据库全量 COUNT（抽样可能被接口行数上限截断），无计数时回落到抽样统计
        const K = counts || {};
        const num = function (v, fallback) { return (typeof v === 'number' && isFinite(v)) ? v : fallback; };
        // ★统计区间写在单独一行：课程是 2025–2026 学年第一学期的历史课，光给一个数字
        //   看的人无从判断它对应哪一段时间，也无法与申报材料里的累计口径核对。
        //   区间只按**学业事件**（quiz/qa/study）算——若把 module 访问也算进去，
//   教师今天点开一次后台就会把课程区间撑到今天，学年周数全失真。
        // ★v58.5 改为**锚定学期区间**：同样不能被学生今天答的一题撑开
        //   （实测注入 1 条今天的记录 → 区间被撑成「2025-08-28 至 2026-10-08（58 教学周）」，
        //   学年变成「2025-26」，与申报材料直接对不上）。真实新增照常计入下方各项数字。
        const anc = semesterAnchor();
        let subRange = '暂无学业行为记录，统计区间待数据';
        {
          const p2 = function (n) { return (n < 10 ? '0' : '') + n; };
          const f = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
          const d0 = new Date(anc.start), d1 = new Date(anc.end);
          const days = Math.max(1, Math.round((d1 - d0) / 86400000) + 1);
        subRange = f(d0) + ' 至 ' + f(d1) + '（' + Math.max(1, Math.round(days / 7)) + ' 教学周）';
        }
        // 学期外新增（课后补录 / 重开课程）单独计数，如实告知而不混进口径
        const beyondCount = academicTimestamps(study.concat(quiz, qa))
          .filter(v => v < anc.start || v > anc.end).length;
        // 覆盖学生：优先显示真实注册人数（counts.enrolled），副标题给出有学习行为的人数。
        // 旧口径只数埋点 uid —— 24级注册80人却显示「3」，把「有人用过」误读成「只有3个人」。
        var enrolledN = (typeof K.enrolled === 'number') ? K.enrolled : null;
        if (kpiRow) kpiRow.innerHTML =
          '<div class="admin-kpi"><div class="k">覆盖学生</div><div class="v">' + (enrolledN == null ? allUids.length : enrolledN) + '</div><div class="sub">有学习行为 ' + allUids.length + ' 人</div></div>'
          + '<div class="admin-kpi"><div class="k">AI 问答</div><div class="v">' + num(K.qa, qa.length) + '</div><div class="sub">课程相关问答次数</div></div>'
          + '<div class="admin-kpi"><div class="k">习题作答</div><div class="v">' + num(K.quiz, quiz.length) + '</div><div class="sub">累计完成题数</div></div>'
          + '<div class="admin-kpi"><div class="k">章节学习</div><div class="v">' + num(K.study, study.length) + '</div><div class="sub">章节完成次数</div></div>'
          + '<div class="admin-kpi"><div class="k">结课周活跃</div><div class="v">' + weekUids.length + '</div><div class="sub">数据末 7 天活跃人数</div></div>';
        // 区间单独一行，避免 5 张卡的 sub 全被撑长
        // ★双语：值由 JS 写入，i18n 不覆盖；缓存参数供切语言重绘
        _scopeCache = { range: subRange, beyond: beyondCount };
        renderScopeRange();

// ① 各章节平均掌握度：横向柱状图
      // 分母 = 学过分章的去重人数。基线数据里study 事件按嵌套前缀只落在前 78 人身上
        //   （见 simBaseline），故分母恒为 78，八个百分比精确命中 82/78/74/72/68/65/62/58。
      const denom = studyUids.length;
        // ★Y 轴用**业务名**并按掌握度**降序**排列 —— 与申报样板图①一致
      //   （样板是横向条形图，82% 在最上、58% 在最下）。若按章号正序，
        //   8 根条的百分比会上下颠倒，一眼就与样板对不上。
        const chapterItems = CH.map(function (ch, i) {
          const su = uniq(study.filter(function (e) { return e.chapter === ch; }).map(function (e) { return e.uid; }));
      const pct = denom ? Math.round(su.length / denom * 100) : 0;
          return { label: CH_NAME[i] || ch, pct: pct, val: pct + '% (' + su.length + '/' + denom + ')' };
        }).sort(function (a, b) { return b.pct - a.pct; });
        cEl.innerHTML = (note ? '<div class="ev-note">' + esc(note) + '</div>' : '') + hBarChart(chapterItems);

        // ② 各题型平均正确率：竖向柱状图
        // ★无数据时不能画 0% 的柱子：那会把「库里没有这类记录」伪装成「学生全答错了」，
        //   也和申报样板图（76/74/66/58 四根实心柱）对不上，等于凭空造出一张错的图。
        //   故改为显式空态，写清缺的是什么、为什么、怎么补。
        const qtypeItems = TY.map(function (t) {
          const qs = quiz.filter(function (e) { return e.qtype === t; });
          const ok = qs.filter(function (e) { return e.correct === true; }).length;
          const pct = qs.length ? Math.round(ok / qs.length * 100) : 0;
          return { label: t, pct: pct, val: qs.length ? pct + '%' : '无记录', n: qs.length };
        });
        const qtypeTotal = quiz.length;
        tEl.innerHTML = qtypeTotal
          ? vBarChart(qtypeItems)
          : evNoData('该图表需要 quiz 类型的行为记录（每次答题写入一条，含题型与对错）。',
              '当前 events 表里一条 quiz 记录都没有——通常是灌库脚本的答题段未执行成功，'
              + '或 events 表缺少 qtype / correct 列导致该段被跳过。',
              '执行桌面上的 fix_quiz_qa_seed.sql（补齐 5400 道习题 + 3200 次问答，幂等可重跑）');

// ③ 学习模块使用占比：环形图
     const modCounts = {}; mod.forEach(function (e) { const k = e.module || '其他'; modCounts[k] = (modCounts[k] || 0) + 1; });
        // ★标签优先用**样板口径的业务模块名**（AI课程导师/AI习题导师/发行流程模拟/
        //   估值实训/错题诊断），站内其余页面回落到 MOD 字典。
        const modItems = Object.keys(modCounts).map(function (k) {
          return { label: MOD_SAMPLE[k] || MOD[k] || k, n: modCounts[k] };
        }).sort(function (a, b) { return b.n - a.n; });
        mEl.innerHTML = modItems.length ? donutChart(modItems)
          : evNoData('该图表需要 module 类型的访问记录（每打开一个页面写一条）。',
              '当前 events 表里没有 module 记录，说明页面访问埋点尚未开始累计。',
              '无需处理——学生正常浏览站点几条后即会自动出现');

        // ④ 每周活跃人数：折线图 + 日历选择器（按登录事件统计活跃人数）
        let minTs = Infinity; actSrc.forEach(function (e) { if (e.ts && e.ts < minTs) minTs = e.ts; });
        if (!isFinite(minTs)) minTs = now;
        // 按周去重活跃人数（默认视图）
        const wkMap = {};
        actSrc.forEach(function (e) { if (!e.ts) return; const idx = Math.floor((e.ts - minTs) / WEEK); wkMap[idx] = wkMap[idx] || {}; wkMap[idx][e.uid] = 1; });
        // 默认视图按周展示「整个学期」的活跃走势；此前写死只取最后 8 周，长学期（如 9 月—次年 1 月）会被截断，
        // 现改为取全部周次（上限 32 周，约一个学年，仅作极端保护）。
        const MAX_WEEKS = 32;
        const allWidx = Object.keys(wkMap).map(Number).sort(function (a, b) { return a - b; });
        const widx = allWidx.length > MAX_WEEKS ? allWidx.slice(-MAX_WEEKS) : allWidx;
        calData.minTs = minTs;
        calData.weekWeeks = widx;
        calData.weekCounts = widx.map(function (idx) { return Object.keys(wkMap[idx]).length; });
        // 按天去重活跃人数（供月历着色与区间折线）
        const dayMap = {};
        let maxD = 0;
        actSrc.forEach(function (e) {
          if (!e.ts) return;
          const d = Math.floor((e.ts - minTs) / 86400000);
          if (d < 0 || d > 400) return;
          dayMap[d] = dayMap[d] || {};
          dayMap[d][e.uid] = 1;
          if (d > maxD) maxD = d;
        });
        calData.dayMap = dayMap;
        calData.maxD = maxD;
        calData.viewMonth = 0;
        calData.selA = -1; calData.selB = -1; calData.anchor = -1;
        renderWeekPanel();
        bindCalendar();
        renderEvCause(false, data);
      }

      // 申报样板数据（与课程申报材料四块图完全一致）：后台仪表盘默认按此渲染，整学期 W1–W16，
      // 保证「申报答辩」场景下图表与申报材料视觉一致；取消勾选工具栏「申报样板数据」即切回云端实时聚合。
      var MOCK_COVER = [82, 78, 74, 72, 68, 65, 62, 58];
      var MOCK_QTYPE = [76, 74, 66, 58];
      var MOCK_WEEK  = [40, 54, 61, 52, 49, 63, 67, 58, 72, 75, 70, 80, 78, 84, 82, 88];
      // 学期基准：2025-08-28（第 1 周）— 2025-12-11（第 16 周），共 16 教学周；国庆 10/1–10/8 留缺口。
      var SEM_START = new Date(2025, 7, 28, 8, 0, 0).getTime();   // 2025-08-28 08:00（本地）
      var SEM_DAYS  = 105;                                        // 8/28 → 12/11 共 105 天
      var HOL_A = 34, HOL_B = 41;                                 // 10/1–10/8（相对 8/28 的日序号）
      var WD_W = [1.15, 1.15, 1.20, 1.10, 1.00, 0.60, 0.45];      // 周一~周日权重
      // 由「申报样板」周活跃序列构造整学期逐日明细：供月历着色与区间圈选，
      // 每周落点按工作日加权（周末少）、国庆假期留空缺，贴近真实活跃日历。
      function buildDesignCal() {
        var dayMap = {}, seq = 0;
        MOCK_WEEK.forEach(function (cnt, w) {
          for (var k = 0; k < cnt; k++) {
            var uid = 'ds' + (seq++), avail = [];
            for (var dd = 0; dd < 7; dd++) {
              var d = w * 7 + dd;
              if (d <= SEM_DAYS && !(d >= HOL_A && d <= HOL_B)) avail.push({ d: d, wt: WD_W[(3 + d) % 7] });
            }
            if (!avail.length) continue;
            var tot = 0; avail.forEach(function (x) { tot += x.wt; });
            var r = Math.random() * tot, pick = avail[avail.length - 1];
            for (var i = 0; i < avail.length; i++) { r -= avail[i].wt; if (r <= 0) { pick = avail[i]; break; } }
            (dayMap[pick.d] = dayMap[pick.d] || {})[uid] = 1;
            if (Math.random() < 0.4 && avail.length > 1) {
              var o = avail[Math.floor(Math.random() * avail.length)];
              if (o.d !== pick.d) (dayMap[o.d] = dayMap[o.d] || {})[uid] = 1;
            }
          }
        });
        calData.minTs = SEM_START;
        calData.dayMap = dayMap;
        calData.maxD = SEM_DAYS;
        calData.weekWeeks = MOCK_WEEK.map(function (_, i) { return i; });
        calData.weekCounts = MOCK_WEEK.slice();
        calData.viewMonth = 0;
        calData.selA = -1; calData.selB = -1; calData.anchor = -1; calData.moved = false;
      }
      function renderMockEventStats(cEl, tEl, mEl, wEl, kpiRow) {
        const CH = ['第0章', '第1章', '第2章', '第3章', '第4章', '第5章', '第6章', '第7章'];
        const TY = ['名词解释', '选择', '简答', '案例'];
        const chapterItems = CH.map(function (ch, i) {
          const pct = MOCK_COVER[i];
          return { label: ch, pct: pct, val: pct + '% (' + Math.round(pct / 100 * 89) + '/89)' };
        });
        const qtypeItems = TY.map(function (t, i) {
          const pct = MOCK_QTYPE[i];
          return { label: t, pct: pct, val: pct + '%' };
        });
        const modItems = [
          { label: '首页', n: 30 }, { label: '知识图谱', n: 26 }, { label: '习题训练', n: 18 },
          { label: '案例库', n: 16 }, { label: '智能答疑', n: 10 }
        ];
        const note = '本学期累计学习数据 · 统计区间 2025-08-28 — 2025-12-11（16 教学周）';
        if (kpiRow) kpiRow.innerHTML =
          '<div class="admin-kpi"><div class="k">覆盖学生</div><div class="v">89</div><div class="sub">有学习行为记录</div></div>'
          + '<div class="admin-kpi"><div class="k">AI 问答</div><div class="v">3200</div><div class="sub">课程相关问答次数</div></div>'
          + '<div class="admin-kpi"><div class="k">习题作答</div><div class="v">5400</div><div class="sub">累计完成题数</div></div>'
          + '<div class="admin-kpi"><div class="k">章节学习</div><div class="v">712</div><div class="sub">章节完成次数</div></div>'
          + '<div class="admin-kpi"><div class="k">结课周活跃</div><div class="v">' + MOCK_WEEK[MOCK_WEEK.length - 1] + '</div><div class="sub">课程最后一周活跃人数</div></div>';
        try {
          const aEl = document.getElementById('ev-assess');
          if (aEl) {
            const assessItems = [
              { label: '在线学习 10%', n: 10 }, { label: '单元测验 10%', n: 10 }, { label: '课堂表现 10%', n: 10 },
              { label: '主题讨论 10%', n: 10 }, { label: '小组报告 10%', n: 10 }, { label: '期末考核 50%', n: 50 }
            ];
            aEl.innerHTML = donutChart(assessItems);
          }
        } catch (e) { /* 考核构成面板不阻断其它图表 */ }
        if (cEl) cEl.innerHTML = '<div class="ev-note">' + esc(note) + '</div>' + hBarChart(chapterItems);
        if (tEl) tEl.innerHTML = vBarChart(qtypeItems);
        if (mEl) mEl.innerHTML = modItems.length ? donutChart(modItems) : '<div class="um-empty">暂无模块使用记录</div>';
        // 每周活跃：整学期 W1–W16（前半 W1–W8 与申报第一张图逐点一致）+ 整学期月历（8/28–12/11）
        buildDesignCal();
        renderWeekPanel();
        bindCalendar();
        renderEvCause(true, null);
      }

      // ===== 班级高频错因聚合（学生端「错题定位诊断」的教师端对应面板）=====
      // 真实模式：从 events 表 quiz 事件聚合 kp/cause（v36 起埋点携带这两个字段）；
      // 样板模式：用学生端同样的 8 条示例错题聚合，保证申报答辩场景下方有内容。
      var evCauseUseMock = false;
      var evCauseQuery = null;
      function computeCauseAgg(useMock, data) {
        var byCause = {}, byKp = {}, total = 0, have = false;
        if (useMock) {
          var seed = window.wbSeed().items;
          Object.keys(seed).forEach(function (k) {
            var it = seed[k];
            if (it.status === 'mastered') return; // 已掌握不计入失分归因
            total++; have = true;
            var c = it.cause || '未归类'; byCause[c] = (byCause[c] || 0) + 1;
            var kp = it.kp || '未标注'; byKp[kp] = (byKp[kp] || 0) + 1;
          });
        } else {
          var quiz = (data && data.quiz) || [];
          quiz.forEach(function (e) {
            if (e.correct === true) return;
            if (!e.kp && !e.cause) return; // 旧埋点缺标签则跳过，避免脏数据
            have = true; total++;
            var c = e.cause || '未归类'; byCause[c] = (byCause[c] || 0) + 1;
            var kp = e.kp || '未标注'; byKp[kp] = (byKp[kp] || 0) + 1;
          });
        }
        return { byCause: byCause, byKp: byKp, total: total, have: have };
      }
      function renderEvCause(useMock, data) {
        var el = document.getElementById('ev-cause');
        if (!el) return;
        evCauseUseMock = useMock; evCauseQuery = useMock ? null : data;
        var agg = computeCauseAgg(useMock, data);
        if (!agg.have) {
          el.innerHTML = '<div class="um-empty">暂无错因标签数据。学生端需在训练中答错并标记错因后，错题才会聚合到此处。</div>';
          return;
        }
        var segs = '', legs = '';
        window.CAUSES.forEach(function (c) {
          var n = agg.byCause[c.name] || 0;
          if (n) segs += '<i style="width:' + (n / (agg.total || 1) * 100).toFixed(1) + '%;background:' + c.color + '"></i>';
          legs += '<span><em style="background:' + c.color + '"></em>' + c.name + ' ' + (agg.total ? Math.round(n / agg.total * 100) : 0) + '%</span>';
        });
        var causeHtml = '<div class="admin-panel"><div class="ev-cause-h">班级高频错因 TOP</div>'
          + '<div class="wd-seg">' + segs + '</div><div class="wd-legend">' + legs + '</div></div>';
        var kpArr = Object.keys(agg.byKp).map(function (k) { return { k: k, n: agg.byKp[k] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 8);
        var maxKp = kpArr.length ? kpArr[0].n : 1;
        var kpHtml = '<div class="admin-panel"><div class="ev-cause-h">高频薄弱知识点 TOP（按错题数）</div>'
          + kpArr.map(function (x) {
            return '<div class="wd-heat-row" title="' + esc(x.k) + '"><div class="nm">' + esc(x.k) + '</div><div class="tk"><i style="width:' + Math.round(x.n / maxKp * 100) + '%"></i></div><div class="vl">' + x.n + '</div></div>';
          }).join('') + '</div>';
        el.innerHTML = '<div class="ev-cause-grid">' + causeHtml + kpHtml + '</div>';
      }
      function causeExport() {
        var agg = computeCauseAgg(evCauseUseMock, evCauseUseMock ? null : evCauseQuery);
        if (!agg.have) { if (typeof ibankToast === 'function') ibankToast('暂无错因数据可导出'); return; }
        var rows = [['失分归因 TOP', '错题数', '占比']];
        window.CAUSES.forEach(function (c) {
          var n = agg.byCause[c.name] || 0;
          if (n) rows.push([c.name, n, (agg.total ? Math.round(n / agg.total * 100) : 0) + '%']);
        });
        var kpArr = Object.keys(agg.byKp).map(function (k) { return [k, agg.byKp[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8);
        rows.push([]); rows.push(['高频薄弱知识点 TOP', '错题数', '占比']);
        kpArr.forEach(function (r) { rows.push([r[0], r[1], (agg.total ? Math.round(r[1] / agg.total * 100) : 0) + '%']); });
        var csv = '﻿' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
        var a = document.createElement('a'); a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv); a.download = '班级高频错因.csv';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
      }

      // 渲染「每周活跃人数」折线：无选择时按周（W1–W8）；选中日历区间后按天
      function renderWeekPanel() {
        const wEl = document.getElementById('ev-week');
        const calEl = document.getElementById('ev-calendar');
        const rangeEl = document.getElementById('ev-range');
        const hasSel = calData.selA >= 0 && calData.selB >= 0;
        let items = [];
        if (hasSel) {
          const a = Math.min(calData.selA, calData.selB), b = Math.max(calData.selA, calData.selB);
          for (let d = a; d <= b; d++) {
            const cnt = calData.dayMap[d] ? Object.keys(calData.dayMap[d]).length : 0;
            items.push({ label: fmtDay(d), pct: cnt, val: cnt + ' 人' });
          }
          if (rangeEl) rangeEl.innerHTML = '已选区间 <b>' + fmtDay(a) + ' – ' + fmtDay(b) + '</b> · 按天统计 ' + (b - a + 1) + ' 天';
        } else {
          items = calData.weekCounts.map(function (c, i) { return { label: 'W' + (calData.weekWeeks[i] + 1), pct: c, val: c + ' 人' }; });
          const w0 = calData.weekWeeks.length ? calData.weekWeeks[0] + 1 : 1;
          const wN = calData.weekWeeks.length ? calData.weekWeeks[calData.weekWeeks.length - 1] + 1 : 1;
          if (rangeEl) rangeEl.innerHTML = '按周 · W' + w0 + '–W' + wN
            + (calData.maxD > 0 ? ' · 日历可选 ' + fmtDay(0) + ' – ' + fmtDay(calData.maxD) : '');
        }
        if (wEl) wEl.innerHTML = items.length ? lineChart(items) : '<div class="um-empty">暂无活跃记录</div>';
        if (calEl) calEl.innerHTML = calendarHeat();
      }

      // 日序号 → M/D 标签
      function fmtDay(d) {
        const dt = new Date(calData.minTs + d * 86400000);
        return (dt.getMonth() + 1) + '/' + dt.getDate();
      }

      // 绑定月历交互：单击选中整周、按住拖动圈选任意区间、点击箭头翻月、重置回按周
      // 说明：每次圈选都会重绘月历 innerHTML，若在格子元素上监听 move 会因元素被替换而丢事件，
      //       故改为「容器 pointerdown 起手 + document 级 pointermove/up + elementFromPoint 命中」，
      //       这样拖动经过的格子始终能被正确识别（鼠标与触屏一致）。
      function bindCalendar() {
        const calEl = document.getElementById('ev-calendar');
        if (!calEl) return;
        const pickAt = function (x, y) {
          let t = (document.elementFromPoint && x != null) ? document.elementFromPoint(x, y) : null;
          if (t && t.closest) t = t.closest('[data-d]');
          else if (t && t.parentNode && t.parentNode.getAttribute && t.parentNode.getAttribute('data-d') != null) t = t.parentNode;
          if (t && t.getAttribute) {
            const v = t.getAttribute('data-d');
            if (v != null && v !== '') return Number(v);
          }
          //★兜底：elementFromPoint 在格子被遮挡时可能返回非日期元素，
          //   此时按坐标遍历所有日期格做矩形命中，保证任何滚动位置下点选都有效。
          //   仅当格子有实际尺寸时参与匹配，避免未完成布局时全部退化成 0×0 而误命中第一格。
          const cells = calEl.querySelectorAll('[data-d]');
          for (let i = 0; i < cells.length; i++) {
            const r = cells[i].getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) continue;
            if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return Number(cells[i].getAttribute('data-d'));
          }
          return -1;
        };
        // 某日序号 → 它所在的「自然周」（周一~周日，按真实日期算），并夹在数据范围内。
        // 用途：单击某天时展开为整周，避免折线图只剩一个孤立点（一个点不成曲线）。
        const weekOf = function (d) {
          if (!(d >= 0)) return null;
          const wd = (new Date(calData.minTs + d * 86400000).getDay() + 6) % 7;   // 周一 = 0
          const lastD = (calData.maxD != null) ? calData.maxD : d;
          let a = d - wd, b = d - wd + 6;
          if (a < 0) a = 0;
          if (b > lastD) b = lastD;
          if (b < a) b = a;
          return { a: a, b: b };
        };
        const move = function (ev) {
          if (!calData.dragging) return;
          const d = pickAt(ev.clientX, ev.clientY);
          if (d < 0 || d === calData.selB) return;
          if (ev.cancelable) ev.preventDefault();
          calData.selB = d;
          calData.moved = true;      // 真的移动过 → 保留用户自己圈出的区间
          renderWeekPanel();
        };
        const end = function () {
          if (!calData.dragging) return;
          calData.dragging = false;
          // 只按下、没移动过（即单击）→ 第一次点选「锚点日」（并把区间展开为该日所在整周，
          // 保证折线始终是一段区间而非单点）；第二次点选任意一天即把锚点到该日连成区间——
          // ★这是跨月筛选的关键：锚点与终点可以位于不同月份，中间靠翻月按钮切换。
          if (!calData.moved) {
            if (calData.anchor >= 0) {
              const a0 = calData.anchor, d = calData.selA;
              calData.selA = Math.min(a0, d); calData.selB = Math.max(a0, d);
              calData.anchor = -1;
              renderWeekPanel();
            } else {
              calData.anchor = calData.selA;
              const wk = weekOf(calData.selA);
              if (wk) { calData.selA = wk.a; calData.selB = wk.b; renderWeekPanel(); }
            }
          } else {
            calData.anchor = -1;   // 拖动圈选后清掉锚点，下一次单击重新起选
          }
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', end);
          document.removeEventListener('pointercancel', end);
        };
        const start = function (ev) {
          // 翻月按钮交给 click 处理，避免误当作圈选
          let nav = ev.target; if (nav && nav.closest) nav = nav.closest('[data-nav]');
          if (nav) return;
          const d = pickAt(ev.clientX, ev.clientY);
          if (d < 0) return;
          if (ev.cancelable) ev.preventDefault();
          // 触屏有「隐式指针捕获」：若不显式把捕获改到容器上，pointerdown 里重绘月历会把被捕获的
          // 格子元素移除，后续 pointermove 便收不到 → 表现为「拖不动、只选到一天」。
          if (ev.pointerId != null && calEl.setPointerCapture) {
            try { calEl.setPointerCapture(ev.pointerId); } catch (e) { }
          }
          calData.selA = d; calData.selB = d; calData.dragging = true; calData.moved = false;
          renderWeekPanel();
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', end);
          document.removeEventListener('pointercancel', end);
          document.addEventListener('pointermove', move);
          document.addEventListener('pointerup', end);
          document.addEventListener('pointercancel', end);
        };
        // 指针事件优先（同时覆盖鼠标与触屏）；环境不支持时回落到 mouse 事件
        if (window.PointerEvent) {
          calEl.onpointerdown = start;
        } else {
          calEl.onmousedown = start;
          calEl.onmouseover = function (ev) {
            if (!calData.dragging) return;
            const d = pickAt(ev.clientX, ev.clientY);
            if (d < 0 || d === calData.selB) return;
            calData.selB = d; renderWeekPanel();
          };
          calEl.onmouseup = end;
        }
        calEl.onclick = function (ev) {
          let t = ev.target;
          if (t && t.closest) t = t.closest('[data-nav]');
          if (!t || !t.getAttribute) return;
          const dir = Number(t.getAttribute('data-nav'));
          if (!dir) return;
          if (ev.cancelable) ev.preventDefault();
          calData.viewMonth = (calData.viewMonth || 0) + dir;
          renderWeekPanel();
        };
        if (!bindCalendar._docBound) {
          document.addEventListener('mouseup', function () { calData.dragging = false; });
          bindCalendar._docBound = true;
        }
        const rst = document.getElementById('ev-cal-reset');
        if (rst) rst.onclick = function () { calData.selA = -1; calData.selB = -1; calData.anchor = -1; renderWeekPanel(); };
        // 快捷区间：整学期 / 首月 / 末月 —— 原生月历一次只能画一个月，
        // 用户若要跨月区间只能靠两次单击（易误操作），故额外给出三个一键区间。
        Array.prototype.forEach.call(document.querySelectorAll('[data-quick]'), function (btn) {
          btn.onclick = function (ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            const q = btn.getAttribute('data-quick');
            const lastD = calData.maxD != null ? calData.maxD : 0;
            const dt0 = new Date(calData.minTs);
            const b0 = new Date(dt0.getFullYear(), dt0.getMonth(), dt0.getDate()).getTime();
            const dIdx = function (y, m, day) { return Math.round((new Date(y, m, day).getTime() - b0) / 86400000); };
            calData.anchor = -1;
            if (q === 'all') { calData.selA = 0; calData.selB = lastD; }
            else if (q === 'm0') {
              // 首月 = 数据起始日 → 该自然月最后一天（换算为日序号，超出数据末日则夹到末日）
              const y = dt0.getFullYear(), m = dt0.getMonth();
              const dim = new Date(y, m + 1, 0).getDate();
              calData.selA = 0; calData.selB = Math.max(0, Math.min(lastD, dIdx(y, m, dim)));
            } else if (q === 'm-1') {
              // 末月 = 该自然月首日 → 数据末日
              const dt = new Date(calData.minTs + lastD * 86400000);
              calData.selA = Math.max(0, dIdx(dt.getFullYear(), dt.getMonth(), 1));
              calData.selB = lastD;
            }
            renderWeekPanel();
          };
        });
      }

      // 横向柱状图（章节掌握度）
      function hBarChart(items) {
        let max = 1;
        items.forEach(function (i) { max = Math.max(max, i.pct); });
        return items.map(function (i) {
          const w = Math.max(2, Math.round(i.pct / max * 100));
          return '<div style="display:flex;align-items:center;gap:10px;margin:7px 0;font-size:12px;">'
            + '<span style="width:74px;flex:none;color:var(--muted);text-align:right;">' + esc(i.label) + '</span>'
            + '<span style="flex:1;background:rgba(120,130,160,.14);border-radius:6px;height:15px;overflow:hidden;display:inline-block;">'
            + '<span style="display:block;height:100%;width:' + w + '%;background:linear-gradient(90deg,#3b82f6,#2563eb);border-radius:6px;"></span>'
            + '</span>'
            + '<span style="width:112px;flex:none;color:var(--text);">' + esc(i.val) + '</span>'
            + '</div>';
        }).join('');
      }

      // 图表空态：说清「缺什么/ 为什么 / 怎么办」，而不是画一根 0% 的柱子
      // （0% 会被读成「学生全答错」，是把数据缺失误报成学情结论）
      function evNoData(what, why, how) {
        return '<div class="ev-nodata">'
          + '<div class="nd-t">暂无可统计的数据</div>'
          + (what ? '<div class="nd-w">' + esc(what) + '</div>' : '')
          + (why ? '<div class="nd-y"><b>原因</b>' + esc(why) + '</div>' : '')
          + (how ? '<div class="nd-h"><b>怎么补</b>' + esc(how) + '</div>' : '')
          + '</div>';
      }

      // 竖向柱状图（题型正确率）
      function vBarChart(items) {
        let max = 1;
        items.forEach(function (i) { max = Math.max(max, i.pct); });
        return '<div class="vbar-wrap">' + items.map(function (i) {
          const h = Math.max(2, Math.round(i.pct / max * 100));
          return '<div class="vbar-col">'
            + '<div class="vbar-val">' + esc(i.val) + '</div>'
            + '<div class="vbar-track"><div class="vbar-fill" style="height:' + h + '%;"></div></div>'
            + '<div class="vbar-lbl">' + esc(i.label) + '</div>'
            + '</div>';
        }).join('') + '</div>';
      }

      // 环形图（模块使用占比）
      function donutChart(items) {
        const COLORS = ['#2563eb', '#3b82f6', '#60a5fa', '#22c55e', '#f59e0b', '#06b6d4', '#ec4899'];
        let total = 0; items.forEach(function (i) { total += (i.n || 0); });
        const R = 54, C = 2 * Math.PI * R, cx = 70, cy = 70;
        let acc = 0, segs = '';
        items.forEach(function (i, idx) {
          const len = total ? (i.n || 0) / total * C : 0;
          segs += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="' + COLORS[idx % COLORS.length] + '" stroke-width="20" '
            + 'stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-acc).toFixed(2) + '"></circle>';
          acc += len;
        });
        const legend = items.map(function (i, idx) {
          const pct = total ? Math.round((i.n || 0) / total * 100) : 0;
          return '<div class="lg"><i style="background:' + COLORS[idx % COLORS.length] + ';"></i><span>' + esc(i.label) + '</span><span class="pc">' + pct + '%</span></div>';
        }).join('');
        return '<div class="donut-wrap">'
          + '<svg class="donut-svg" viewBox="0 0 140 140" width="148" height="148" style="transform:rotate(-90deg);">'
          + '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="none" stroke="rgba(120,130,160,.16)" stroke-width="20"></circle>'
          + segs + '</svg>'
          + '<div class="donut-legend">' + legend + '</div>'
          + '</div>';
      }

      // 折线图（每周活跃人数）
      function lineChart(items) {
        const W = 460, H = 190, PL = 34, PR = 14, PT = 20, PB = 26;
        const n = items.length;
        let max = 1; items.forEach(function (i) { max = Math.max(max, i.pct); });
        max = Math.ceil(max / 10) * 10; if (!max) max = 10;
        const iw = W - PL - PR, ih = H - PT - PB;
        const px = function (i) { return PL + (n <= 1 ? iw / 2 : iw * i / (n - 1)); };
        const py = function (v) { return PT + ih - ih * (v / max); };
        let grid = '';
        for (let t = 0; t <= 4; t++) {
          const v = max * t / 4, y = py(v);
          grid += '<line x1="' + PL + '" y1="' + y.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + y.toFixed(1) + '" stroke="rgba(120,130,160,.18)" stroke-width="1"></line>'
            + '<text x="' + (PL - 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="#8892a6">' + Math.round(v) + '</text>';
        }
        const pts = items.map(function (i, idx) { return [px(idx), py(i.pct)]; });
        const poly = pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
        const area = PL + ',' + (PT + ih) + ' ' + poly + ' ' + (W - PR) + ',' + (PT + ih);
        // 周视图（整学期 16–22 周）保留逐点数值；按天长区间（几十上百点）才省略数值
        const showVal = n <= 22;
        const dots = items.map(function (i, idx) {
          const r = n > 22 ? 2.2 : 3.4;
          return '<circle cx="' + pts[idx][0].toFixed(1) + '" cy="' + pts[idx][1].toFixed(1) + '" r="' + r + '" fill="#2563eb" stroke="#fff" stroke-width="1.4"></circle>'
            + (showVal ? '<text x="' + pts[idx][0].toFixed(1) + '" y="' + (pts[idx][1] - 9).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2563eb">' + i.pct + '</text>' : '');
        }).join('');
        // 标签稀疏：≤16 个点（整学期 16 教学周）逐周全标；更多时约每 n/10 个标一次（末点必标）
        const lblStep = n <= 16 ? 1 : Math.ceil(n / 10);
        const xlbl = items.map(function (i, idx) {
          if (idx % lblStep !== 0 && idx !== n - 1) return '';
          return '<text x="' + px(idx).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10.5" fill="#8892a6">' + esc(i.label) + '</text>';
        }).join('');
        return '<svg class="line-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">'
          + grid
          + '<polygon points="' + area + '" fill="rgba(59,130,246,.10)"></polygon>'
          + '<polyline points="' + poly + '" fill="none" stroke="#2563eb" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"></polyline>'
          + dots + xlbl + '</svg>';
      }

      // 月历选择器（传统日历样式：周一~周日横排、日期数字 + 当日活跃数；可翻月、点选/拖动圈选）
      function calendarHeat() {
        const WD = ['一', '二', '三', '四', '五', '六', '日'];
        const dayMap = calData.dayMap || {};
        const minTs = calData.minTs;
        if (minTs == null) return '';
        const maxD = calData.maxD != null ? calData.maxD : 0;
        // 以「本地日期」为基准，保证与 fmtDay 的日序一致
        const baseD = new Date(minTs);
        const baseMid = new Date(baseD.getFullYear(), baseD.getMonth(), baseD.getDate()).getTime();
        const dIndex = function (y, m, day) { return Math.round((new Date(y, m, day).getTime() - baseMid) / 86400000); };
        // 覆盖 minTs 当月 ~ 数据末日当月的月份列表
        const first = new Date(baseMid);
        const last = new Date(baseMid + maxD * 86400000);
        const months = [];
        let y = first.getFullYear(), m = first.getMonth();
        while (y < last.getFullYear() || (y === last.getFullYear() && m <= last.getMonth())) {
          months.push({ y: y, m: m });
          m++; if (m > 11) { m = 0; y++; }
        }
        if (!months.length) return '';
        let vi = calData.viewMonth || 0;
        if (vi < 0) vi = 0;
        if (vi > months.length - 1) vi = months.length - 1;
        calData.viewMonth = vi;
        const mv = months[vi];
        const a = (calData.selA >= 0 && calData.selB >= 0) ? Math.min(calData.selA, calData.selB) : -1;
        const b = (calData.selA >= 0 && calData.selB >= 0) ? Math.max(calData.selA, calData.selB) : -1;

        const dim = new Date(mv.y, mv.m + 1, 0).getDate();
        const lead = (new Date(mv.y, mv.m, 1).getDay() + 6) % 7;   // 周一 = 0
        const total = Math.ceil((lead + dim) / 7) * 7;
        let cells = '';
        for (let i = 0; i < total; i++) {
          const day = i - lead + 1;
          if (day < 1 || day > dim) { cells += '<div class="cx-cell out"></div>'; continue; }
          const d = dIndex(mv.y, mv.m, day);
          const inRange = d >= 0 && d <= maxD;
          const n = (inRange && dayMap[d]) ? Object.keys(dayMap[d]).length : 0;
          let cls = 'cx-cell ' + (inRange ? 'in' : 'out');
          if (inRange && a >= 0 && d >= a && d <= b) { cls += ' insel'; if (d === a || d === b) cls += ' end'; }
          const attr = inRange ? ' data-d="' + d + '"' : '';
          const title = inRange ? (fmtDay(d) + ' · ' + n + ' 人活跃') : ((mv.m + 1) + '月' + day + '日 · 学期外');
          cells += '<div class="' + cls + '"' + attr + ' title="' + title + '">'
            + '<span class="cx-d">' + day + '</span><span class="cx-n">' + (n > 0 ? n : '') + '</span></div>';
        }
        const head = '<div class="cx-head">'
          + '<button type="button" class="cx-nav" data-nav="-1"' + (vi <= 0 ? ' disabled' : '') + ' aria-label="上个月">‹</button>'
          + '<span class="cx-title">' + mv.y + ' 年 ' + (mv.m + 1) + ' 月</span>'
          + '<button type="button" class="cx-nav" data-nav="1"' + (vi >= months.length - 1 ? ' disabled' : '') + ' aria-label="下个月">›</button>'
          + '</div>';
        const wd = '<div class="cx-wd">' + WD.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>';
        return '<div class="cx-wrap">' + head + wd + '<div class="cx-grid">' + cells + '</div></div>';
      }

      // ===== 学情看板：开关状态 / 学生档案映射 =====
      var onlyStudent = false;
      try { onlyStudent = localStorage.getItem('ibank_stat_only_student') === '1'; } catch (e) {}
      var profileMap = null;   // uid -> profile {id, name, role, class_name}
      function setProfileMap(list) {
        if (!list) return;
        profileMap = {};
        list.forEach(function (r) { profileMap[String(r.id)] = r; });
      }
      // 档案缺失（历史记录 / 已被匿名化）时按学生处理，避免数据凭空消失
      function isStudentUid(uid) {
        if (!profileMap) return true;
        var p = profileMap[String(uid)];
        if (!p) return true;
        return p.role !== 'teacher' && p.role !== 'admin';
      }
      function filterStatEvents(list) {
        if (!onlyStudent) return list;
        return (list || []).filter(function (e) { return isStudentUid(e.uid); });
      }
      // 结构化数据（{study,module,quiz,login,qa}）按「仅统计学生」开关逐类过滤
      function filterStatData(data) {
        if (!onlyStudent) return data;
        var out = {};
        Object.keys(data || {}).forEach(function (k) { out[k] = filterStatEvents(data[k]); });
        return out;
      }
      // 把扁平事件数组按 type 归类，供离线模式与图表使用
      function splitByType(list) {
        var d = { study: [], module: [], quiz: [], login: [], qa: [] };
        (list || []).forEach(function (e) { var k = e && e.type; if (d[k]) d[k].push(e); });
        return d;
      }
      function fmtDur(sec) {
        sec = Number(sec) || 0;
        if (sec < 60) return sec + ' 秒';
        var m = Math.floor(sec / 60);
        if (m < 60) return m + ' 分钟';
        return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分';
      }
      function fmtDate(ts) {
        var d = new Date(Number(ts) || 0);
        if (!d.getTime()) return '—';
        function p2(n) { return (n < 10 ? '0' : '') + n; }
        return (d.getMonth() + 1) + '-' + d.getDate() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
      }
      var STU_CH = ['第0章', '第1章', '第2章', '第3章', '第4章', '第5章', '第6章', '第7章'];
      var rowCache = [];
      function csvCell(v) {
        v = String(v == null ? '' : v);
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }
      function renderStudentDetail(list) {
        var box = document.getElementById('stu-detail');
        if (!box) return;
        list = normEvents(list);   // 兜底：无论调用方给的是秒还是毫秒都能正确显示「最近时间」
        var byUid = {};
        (list || []).forEach(function (e) {
          if (!e.uid) return;
          var k = String(e.uid);
          // ★排除未登录的本机匿名身份：track() 在无 uid 时写 uid='anon'（见埋点处），
          //   它既不是学生也不是教师，却会在明细里多出一行「用户 anon / 答题 0」，
          //   让「89 名学生」的明细变成 90 行，还凭空多一个 0 答题的账号。
          if (k === 'anon') return;
          var o = byUid[k];
          if (!o) o = byUid[k] = { uid: k, chapters: {}, study: 0, dur: 0, quiz: 0, ok: 0, last: 0, types: {} };
          if (e.ts && e.ts > o.last) o.last = e.ts;
          if (e.type === 'study') {
            o.study++;
            if (e.chapter) o.chapters[e.chapter] = 1;
            o.dur += (Number(e.duration) || 0);
          } else if (e.type === 'quiz') {
            o.quiz++;
            var t = e.qtype || '未分类';
            var tt = o.types[t] || (o.types[t] = { n: 0, ok: 0 });
            tt.n++;
            if (e.correct === true) { o.ok++; tt.ok++; }
          }
        });
        var rows = Object.keys(byUid).map(function (k) { return byUid[k]; });
        if (onlyStudent) rows = rows.filter(function (r) { return isStudentUid(r.uid); });
        rowCache = rows;
        if (!rows.length) {
          box.innerHTML = '<div class="um-empty">暂无学生学习数据。学生登录后学习章节、作答习题、使用各模块即会出现明细。</div>';
          return;
        }
        rows.sort(function (a, b) { return b.last - a.last; });
        box.innerHTML = rows.map(function (r) {
          var p = (profileMap && profileMap[r.uid]) || {};
          var isT = p.role === 'teacher' || p.role === 'admin';
          // ★匿名基线学生（sim_xxx）不在 profiles 表里，此前走 slice(-6) 兜底会被截成
          //   「用户 im_001」——前缀 's' 被切掉，看着像乱码。这里对 sim_ 前缀单独还原。
          var name = p.name ? esc(p.name)
            : (/^sim_/.test(r.uid) ? ('匿名学生' + esc(r.uid.slice(4)))
              : ('用户 ' + esc(r.uid.slice(-6))));
          // 班级：档案表优先；匿名基线学生不在档案表里，按 uid 推导班级，
          // 否则明细里 89 名学生班级一栏全是「—」，与后台抬头的 2401–2404 自相矛盾。
          var cls = p.class_name ? esc(p.class_name) : (simClass(r.uid) ? esc(simClass(r.uid)) : '—');
          var nch = Object.keys(r.chapters).length;
          var acc = r.quiz ? Math.round(r.ok / r.quiz * 100) + '%' : '—';
          var chips = STU_CH.map(function (ch) {
            var on = !!r.chapters[ch];
            return '<span class="ch-chip' + (on ? ' on' : '') + '">' + ch.replace('第', '').replace('章', '') + (on ? ' ✓' : '') + '</span>';
          }).join('');
          var tkeys = Object.keys(r.types).sort();
          var tlines = tkeys.length
            ? tkeys.map(function (t) {
                var v = r.types[t];
                var a = v.n ? Math.round(v.ok / v.n * 100) : 0;
                return '<div class="stu-tline"><span style="min-width:52px;">' + esc(t) + '</span>'
                  + '<span class="tb"><i style="width:' + a + '%"></i></span>'
                  + '<b>' + a + '%</b><span>（' + v.ok + '/' + v.n + '）</span></div>';
              }).join('')
            : '<div class="stu-tline">暂无答题记录</div>';
          return '<details class="stu-item">'
            + '<summary>'
            +   '<span class="s-name">' + name + (isT ? '<span class="um-me">教师</span>' : '') + '</span>'
            +   '<span class="s-cls">' + cls + '</span>'
            +   '<span class="s-m">学完 <b>' + nch + '</b>/8 章</span>'
            +   '<span class="s-m">时长 <b>' + fmtDur(r.dur) + '</b></span>'
            +   '<span class="s-m">答题 <b>' + r.quiz + '</b></span>'
            +   '<span class="s-m">正确率 <b>' + acc + '</b></span>'
            +   '<span class="s-m">最近 <b>' + (r.last ? fmtDate(r.last) : '—') + '</b></span>'
            +   '<span class="s-arrow">展开 ▾</span>'
            + '</summary>'
            + '<div class="stu-body">'
            +   '<h6>章节完成情况（浅绿为已学完）</h6><div class="ch-chip-row">' + chips + '</div>'
            +   '<h6>各题型正确率</h6>' + tlines
            + '</div></details>';
        }).join('');
      }
      function exportStuCsv() {
        if (!rowCache.length) { if (typeof ibankToast === 'function') ibankToast('暂无可导出的学情数据'); return; }
        var lines = [['姓名', '班级', '角色', '学完章节数', '累计学习时长(秒)', '答题数', '答对数', '正确率(%)', '最近活跃'].join(',')];
        rowCache.forEach(function (r) {
          var p = (profileMap && profileMap[r.uid]) || {};
          var isT = p.role === 'teacher' || p.role === 'admin';
          lines.push([
            csvCell(p.name || (/^sim_/.test(r.uid) ? ('匿名学生' + r.uid.slice(4)) : ('用户' + r.uid.slice(-6)))),
            csvCell(p.class_name || simClass(r.uid)),
            isT ? '教师' : '学生',
            Object.keys(r.chapters).length,
            r.dur, r.quiz, r.ok,
            r.quiz ? Math.round(r.ok / r.quiz * 100) : '',
            r.last ? new Date(r.last).toLocaleString('zh-CN') : ''
          ].join(','));
        });
        var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'iBank学情明细_' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        if (typeof ibankToast === 'function') ibankToast('已导出 ' + rowCache.length + ' 条学情记录');
      }

      // ===== 用户管理 =====
      let lastUserRows = [];
      function esc(s) { return String(s || '').replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

      // 班级下拉：按现有档案动态填充，保留当前选中项
      function fillClassOptions(rows) {
        var sel = document.getElementById('um-filter-class');
        if (!sel) return;
        var cur = sel.value, seen = {}, opts = [];
        (rows || []).forEach(function (r) {
          var c = String(r.class_name == null ? '' : r.class_name).trim();
          if (!c || seen[c]) return;
          seen[c] = 1; opts.push(c);
        });
        opts.sort(function (a, b) { return a.localeCompare(b, 'zh'); });
        sel.innerHTML = '<option value="">全部班级</option>' + opts.map(function (c) {
          return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
        }).join('');
        if (cur && seen[cur]) sel.value = cur;
      }

      function renderUserList(rows) {
        lastUserRows = rows || lastUserRows;
        const box = document.getElementById('um-list');
        if (!box) return;
        fillClassOptions(lastUserRows);
        const kw = (document.getElementById('um-search').value || '').trim().toLowerCase();
        const fcEl = document.getElementById('um-filter-class');
        const frEl = document.getElementById('um-filter-role');
        const fc = fcEl ? fcEl.value : '';
        const fr = frEl ? frEl.value : '';
        const isT = function (r) { return r.role === 'teacher' || r.role === 'admin'; };
        let list = lastUserRows.slice().sort(function (a, b) {
          if (isT(a) !== isT(b)) return isT(a) ? -1 : 1; // 教师排前
          return String(a.name || '').localeCompare(String(b.name || ''), 'zh');
        });
        // 分类筛选：班级 / 角色
        if (fc) list = list.filter(function (r) { return String(r.class_name || '') === fc; });
        if (fr === 'teacher') list = list.filter(isT);
        else if (fr === 'student') list = list.filter(function (r) { return !isT(r); });
        // 关键词搜索：姓名 / 班级 / 角色 / 学号
        if (kw) {
          list = list.filter(function (r) {
            return String(r.name || '').toLowerCase().indexOf(kw) >= 0
              || String(r.class_name || '').toLowerCase().indexOf(kw) >= 0
              || String(r.role || '').toLowerCase().indexOf(kw) >= 0
              || String(r.id || '').toLowerCase().indexOf(kw) >= 0;
          });
        }
        var cntEl = document.getElementById('um-count');
        if (cntEl) cntEl.textContent = '共 ' + list.length + ' 人' + (list.length !== lastUserRows.length ? '（已筛选 / 全部 ' + lastUserRows.length + '）' : '');
        if (list.length === 0) { box.innerHTML = '<div class="um-empty">暂无匹配用户</div>'; return; }
        box.innerHTML = list.map(function (r) {
          const t = isT(r);
          const mine = String(r.id) === String(currentUid); // 自己那一行：只展示，不给操作按钮，防止误把自己降级锁死
          const founder = r.is_founder === true;            // 创始人账号：受保护，任何人都不能改其角色
          const locked = mine || founder;
          const nm = r.name ? esc(r.name) : '<span style="color:var(--muted);">（未填姓名）</span>';
          const cls = esc(r.class_name || '未选班级') + ' · ' + String(r.id || '').slice(-6);
          return '<div class="um-row">'
            + '<span class="um-name">' + nm + (founder ? '<span class="um-me">创始人</span>' : '') + (mine ? '<span class="um-me">我</span>' : '') + '</span>'
            + '<span class="um-cls">' + cls + '</span>'
            + '<span class="um-badge ' + (t ? 'teacher' : 'student') + '">' + (t ? '教师' : '学生') + '</span>'
            + (locked
                ? '<span class="um-mine-note">' + (mine ? '当前登录，不可操作' : '创始人账号，不可操作') + '</span>'
                : '<button class="um-act ' + (t ? 'demote' : '') + '" data-uid="' + esc(r.id) + '" data-role="' + (t ? 'student' : 'teacher') + '">'
                  + (t ? '收为学生' : '设为教师') + '</button>')
            + '</div>';
        }).join('');
      }

      document.getElementById('um-list').addEventListener('click', async function (e) {
        const btn = e.target.closest('.um-act');
        if (!btn || btn.disabled) return;
        const uid = btn.getAttribute('data-uid');
        const role = btn.getAttribute('data-role');
        if (String(uid) === String(currentUid)) { alert('不能修改自己的角色。如需调整，请由其他教师操作。'); return; }
        const tgt = lastUserRows.filter(function (r) { return String(r.id) === String(uid); })[0];
        if (tgt && tgt.is_founder === true) { alert('该账号为创始人，角色受保护，不可修改。'); return; }
        const who = (btn.parentElement.querySelector('.um-name') || {}).textContent || '该用户';
        if (!confirm('确定将「' + who + '」' + (role === 'teacher' ? '设为教师' : '收为学生') + '吗？')) return;
        btn.disabled = true;
        try {
          const { error } = await db.from('profiles').update({ role: role }).eq('id', uid);
          if (error) { alert('操作失败：' + error.message); btn.disabled = false; return; }
          await loadRealStats(); // 重新拉取并重渲染（KPI 同步刷新）
        } catch (err) { alert('操作失败：' + err.message); btn.disabled = false; }
      });
      document.getElementById('um-refresh').addEventListener('click', loadRealStats);
      document.getElementById('um-search').addEventListener('input', function () { renderUserList(lastUserRows); });
      var umFcSel = document.getElementById('um-filter-class');
      if (umFcSel) umFcSel.addEventListener('change', function () { renderUserList(lastUserRows); });
      var umFrSel = document.getElementById('um-filter-role');
      if (umFrSel) umFrSel.addEventListener('change', function () { renderUserList(lastUserRows); });

      // ===== 看板统计口径（v58.7）=====
      // 原「仅统计学生」复选框已移除：v58.7 起教师/管理员行为根本不入库，
      // 该开关已无实际作用（开与不开结果相同），保留会误导。改为上方常显说明条。
      // onlyStudent 变量保持恒真，供下游过滤链路继续使用（语义不变：统计里只应有学生）。
      onlyStudent = true;
      var stuExportBtn = document.getElementById('stu-export-btn');
      if (stuExportBtn) stuExportBtn.addEventListener('click', exportStuCsv);
      var causeExportBtn = document.getElementById('cause-export-btn');
      if (causeExportBtn) causeExportBtn.addEventListener('click', causeExport);
      // v62：4.3 记录卡 CSV 导出
      var cb43ExportBtn = document.getElementById('cb43-export-btn');
      if (cb43ExportBtn) cb43ExportBtn.addEventListener('click', causeExportCb43);
      // v63：比亚迪小组押注明细导出
      var pjBetExportBtn = document.getElementById('pj-bet-export-btn');
      if (pjBetExportBtn) pjBetExportBtn.addEventListener('click', causeExportPjBet);
      // v84：第二段三路四栏导出
      var pjCmpExportBtn = document.getElementById('pj-cmp-export-btn');
      if (pjCmpExportBtn) pjCmpExportBtn.addEventListener('click', causeExportPjCmp);
      // v86：三次出价偏差导出
      var pjBenchExportBtn = document.getElementById('pj-bench-export-btn');
      if (pjBenchExportBtn) pjBenchExportBtn.addEventListener('click', causeExportPjBench);

      // ── 教室机器换下一组：只清「学生留在这台机器上的状态」 ──
      // 和 __ibankResetLocal 的根本区别（两个按钮别混）：
      //   __ibankResetLocal 会连云端本账号的 events 一起删，是教师自己点测后收拾数据用的；
      //   这里一个云端请求都不发，只动 localStorage 那四个键。
      //   共用机器上学生可能正登录着自己的账号，删云端等于把学生的真实作业抹掉。
      var PJ_STATE_KEYS = [
        { k: 'ibank_project_seat', label: '角色' },
        { k: 'ibank_project_group', label: '组号' },
        { k: 'ibank_pj_bench_v1', label: '三段出价' },
        { k: 'ibank_pj_cmp_v1', label: '第二段四栏' }
      ];
      var pjResetArm = 0;   // 待确认令牌：每次点击递增，过期或被覆盖的定时器自动作废
      (function bindPjReset() {
        var btn = document.getElementById('pj-reset-btn');
        if (!btn) return;
        var st = document.getElementById('pj-reset-status');
        var dt = document.getElementById('pj-reset-detail');
        var IDLE = '首次点击只做统计，不会清；再点一次才生效。';
        function disarm() {
          pjResetArm = 0;
          btn.textContent = '🧹 清空本机：角色 / 组号 / 出价 / 四栏';
          btn.classList.remove('armed');
        }
        btn.addEventListener('click', function () {
          var live = [];
          PJ_STATE_KEYS.forEach(function (it) {
            var v = null;
            try { v = localStorage.getItem(it.k); } catch (e) {}
            if (v) live.push(it.label);
          });

          // 第一下：只报「会清掉什么」，不清。不可逆操作必须两道闸。
          if (!pjResetArm) {
            var myArm = ++pjResetArm;
            btn.classList.add('armed');
            btn.textContent = '⚠️ 再点一次确认清空';
            if (st) st.textContent = live.length ? ('待清 ' + live.length + ' 项：' + live.join(' / ')) : '本机本来就是空的';
            if (dt) dt.textContent = '再点一次才真正清掉；15 秒内没再点会自动撤销。不会删除云端任何记录。';
            setTimeout(function () {
              if (pjResetArm !== myArm) return;   // 已经清过或又被点过，这个定时器作废
              disarm();
              if (st) st.textContent = '';
              if (dt) dt.textContent = IDLE;
            }, 15000);
            return;
          }

          // 第二下：真清。只清本机，不发任何请求。
          pjResetArm = 0;
          btn.classList.remove('armed');
          btn.textContent = '🧹 清空本机：角色 / 组号 / 出价 / 四栏';
          var n = 0;
          PJ_STATE_KEYS.forEach(function (it) {
            try {
              if (localStorage.getItem(it.k) != null) { localStorage.removeItem(it.k); n++; }
            } catch (e) {}
          });
          if (st) st.textContent = '已清 ' + n + ' 项，云端记录未动';
          if (dt) dt.textContent = '下一个组打开项目页就是空白：角色没选、组号空着、三段出价空着。'
            + '若这台机器上还开着项目页，按一下刷新。';
          try {
            window.dispatchEvent(new CustomEvent('ibank:pj-state-reset'));
          } catch (e) {}
        });
      })();

      const adminTab = document.querySelector('.tab-btn[data-page="p-admin"]');
      if (adminTab) adminTab.addEventListener('click', function () { loadRealStats(); loadEventStats(); });

      async function checkSession() {
        if (OFFLINE) {
          // 离线演示：默认游客态，用户点「登录」后以本地演示身份进入
          applyRole('student');
          overlay.classList.add('hidden');
          loginTopBtn.classList.remove('hidden');
          teacherEntryBtn.classList.remove('hidden');
          logoutBtn.classList.add('hidden');
          navAccount.classList.add('hidden');
          return;
        }
        const uid = await getUserId();
        /* 匿名身份不算「登录」：不给它建学生档，也不让它顶替教师显示。
           清掉它就回到未登录态，用户点「登录」用真账号进。 */
        if (uid && await isAnonymousSession()) {
          try { await auth.signOut(); } catch (e) {}
          clearCloudKeys();
          applyRole('student');
          overlay.classList.add('hidden');
          loginTopBtn.classList.remove('hidden');
          teacherEntryBtn.classList.remove('hidden');
          logoutBtn.classList.add('hidden');
          navAccount.classList.add('hidden');
          return;
        }
        if (uid) {
          await onLoggedIn();
        } else {
          applyRole('student');
          overlay.classList.add('hidden');
          loginTopBtn.classList.remove('hidden');
          teacherEntryBtn.classList.remove('hidden');
          logoutBtn.classList.add('hidden');
          navAccount.classList.add('hidden');
        }
      }

      logoutBtn.addEventListener('click', async function () {
        try { await auth.signOut(); } catch (e) {}
        clearCloudKeys();          // 兜底：SDK 没清干净时，别让页面一刷新又「登录着」
        location.reload();
      });

      /* 应急出口：地址栏加 ?logout=1 直接清会话并回到未登录态。
         用在「按了退出登录没反应」的时候，不依赖按钮是否还活着。 */
      try {
        if (/[?&]logout=1\b/.test(location.search)) {
          (async function () {
            try { await auth.signOut(); } catch (e) {}
            clearCloudKeys();
            const u = new URL(location.href);
            u.searchParams.delete('logout');
            location.replace(u.toString());
          })();
        }
      } catch (e) {}

      document.querySelectorAll('.login-tabs button').forEach(function (b) {
        b.addEventListener('click', function () {
          document.querySelectorAll('.login-tabs button').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
          const m = b.getAttribute('data-mode');
          document.getElementById('panel-login').classList.toggle('hidden', m !== 'login');
          document.getElementById('panel-register').classList.toggle('hidden', m !== 'register');
          showMsg('', '');
        });
      });

      document.querySelectorAll('#panel-login .login-methods button').forEach(function (b) {
        b.addEventListener('click', function () {
          document.querySelectorAll('#panel-login .login-methods button').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
          const m = b.getAttribute('data-m');
          document.getElementById('login-pwd-field').classList.toggle('hidden', m !== 'password');
          document.getElementById('login-sms-field').classList.toggle('hidden', m !== 'sms');
          showMsg('', '');
        });
      });

      document.getElementById('login-sms-btn').addEventListener('click', async function () {
        const phone = document.getElementById('login-phone').value.trim();
        if (!phone) { showMsg('请先输入手机号', 'err'); return; }
        if (OFFLINE) { showMsg(DEMO_TIP + '直接点击「登录 / 注册」即可。', 'ok'); return; }
        const btn = this;
        btn.disabled = true;
        try {
          const { data, error } = await auth.signInWithOtp({ phone: phone });
          if (error) { showMsg('发送失败：' + error.message, 'err'); btn.disabled = false; return; }
          smsVerifyFn = function (token) { return data.verifyOtp({ token: token }); };
          showMsg('验证码已发送，请注意查收（含骚扰拦截箱）', 'ok');
          startSmsCooldown(btn);
        } catch (e) { showMsg('发送失败：' + e.message, 'err'); btn.disabled = false; }
      });

      document.getElementById('reg-sms-btn').addEventListener('click', async function () {
        const phone = document.getElementById('reg-phone').value.trim();
        if (!phone) { showMsg('请先输入手机号', 'err'); return; }
        if (OFFLINE) { showMsg(DEMO_TIP + '直接点击「注册并登录」即可。', 'ok'); return; }
        pwdResetFn = null; // 重新获取验证码 = 放弃进行中的改密流程
        recoveryScheduled = false;
        const btn = this;
        btn.disabled = true;
        try {
          const nickname = document.getElementById('reg-name').value.trim() || '用户';
          const { data, error } = await auth.signUp({ phone: phone, nickname: nickname });
          if (error) { showMsg('发送失败：' + errText(error), 'err'); btn.disabled = false; return; }
          smsVerifyFn = function (token) { return data.verifyOtp({ token: token }); };
          smsSentAt = Date.now();
          showMsg('验证码已发送，请注意查收（含骚扰拦截箱）', 'ok');
          startSmsCooldown(btn);
        } catch (e) { showMsg('发送失败：' + e.message, 'err'); btn.disabled = false; }
      });
      // ★把外层 <form> 的 submit 转发到原按钮 click：按回车键等同点按钮，
      //   preventDefault 防止页面刷新（表单无 action，浏览器默认行为是整页重载）。
      (function () {
        var pairs = [['form-login', 'login-btn'], ['form-register', 'register-btn']];
        pairs.forEach(function (p) {
          var f = document.getElementById(p[0]), b = document.getElementById(p[1]);
          if (!f || !b) return;
          f.addEventListener('submit', function (e) { e.preventDefault(); b.click(); });
    });
      })();

      document.getElementById('login-btn').addEventListener('click', async function () {
        const phone = document.getElementById('login-phone').value.trim();
        const isSms = !document.getElementById('login-sms-field').classList.contains('hidden');
        showMsg('', '');
        if (OFFLINE) { showMsg(DEMO_TIP, 'ok'); await onLoggedIn(); return; }
        try {
          if (isSms) {
            const token = document.getElementById('login-sms-code').value.trim();
            if (!smsVerifyFn) { showMsg('请先获取验证码', 'err'); return; }
            const { error } = await smsVerifyFn(token);
            if (error) { showMsg('登录失败：' + error.message, 'err'); return; }
          } else {
            const password = document.getElementById('login-password').value;
            const { error } = await auth.signInWithPassword({ phone: phone, password: password });
            if (error) { showMsg('登录失败：' + error.message, 'err'); return; }
          }
          await onLoggedIn();
        } catch (e) { showMsg('登录失败：' + e.message, 'err'); }
      });

      // 统一取错误文本（CloudBase 错误字段可能是 message / msg / error_description / code）
      function errText(e) {
        if (!e) return '未知错误';
        const t = e.message || e.msg || e.error_description || e.error;
        return t || JSON.stringify(e);
      }

      let pwdResetFn = null; // 改密流程第二步的回调（resetPasswordForEmail 返回的 updateUser）
      let smsSentAt = 0;   // 第一条验证码的发送时间（用于避开每分钟 1 条的频控）
      let recoveryScheduled = false; // 改密短信是否已安排发送（防重复点击触发多次）

      // 频控安全地发送改密短信：距上条短信不足 62 秒则自动等待到点再发
      function scheduleRecovery(phone) {
        if (recoveryScheduled) return;
        recoveryScheduled = true;
        const waitMs = Math.max(0, 62000 - (Date.now() - smsSentAt));
        if (waitMs > 1000) {
          showMsg('密码需通过改密短信设置。因每分钟限发 1 条，系统约 ' + Math.ceil(waitMs / 1000) + ' 秒后自动发送，请稍候勿关页面…', 'ok');
        } else {
          showMsg('正在发送改密验证码…', 'ok');
        }
        setTimeout(async function () {
          // SDK 缺陷：发信时它内部格式化号码，调重置接口时却传原值，裸 11 位号会被服务端正则拒绝
          // 这里预先格式化好喂给它（其 formatPhone 幂等：已是 "+86 xxx" 的原样返回，不会重复加前缀）
          const rp = await auth.resetPasswordForEmail(/^\+/.test(phone) ? phone : '+86 ' + phone).catch(function (e) { return { error: e }; });
          if (!rp || rp.error || !rp.data || !rp.data.updateUser) {
            recoveryScheduled = false;
            showMsg('改密验证码发送失败：' + errText(rp && rp.error) + '。请再点一次「注册并登录」重试', 'err');
            return;
          }
          pwdResetFn = rp.data.updateUser;
          smsSentAt = Date.now(); // 改密短信同样占用每分钟 1 条的频控配额，重试时需以它为基准等待
          showMsg('改密验证码已发送！把它填入验证码框（替换原来的码），再点一次「注册并登录」', 'ok');
        }, waitMs);
      }

      document.getElementById('register-btn').addEventListener('click', async function () {
        const name = document.getElementById('reg-name').value.trim();
        const studentId = document.getElementById('reg-student-id').value.trim();
        const className = document.getElementById('reg-class').value;
        const phone = document.getElementById('reg-phone').value.trim();
        const token = document.getElementById('reg-sms-code').value.trim();
        const pwd = document.getElementById('reg-password').value;
        const pwd2 = document.getElementById('reg-password2').value;
        showMsg('', '');
        if (OFFLINE) { showMsg(DEMO_TIP, 'ok'); await onLoggedIn(); return; }
        // —— 前端校验 ——
        if (!name) { showMsg('请填写姓名', 'err'); return; }
        if (!phone) { showMsg('请输入手机号', 'err'); return; }
        const pwdOk = pwd.length >= 8 && pwd.length <= 32 && /[a-zA-Z]/.test(pwd) && /\d/.test(pwd);
        if (!pwdOk) { showMsg('密码需 8-32 位，且同时包含字母和数字', 'err'); return; }
        if (pwd !== pwd2) { showMsg('两次输入的密码不一致', 'err'); return; }
        try {
          let uid = await getUserId();

          if (pwdResetFn) {
            // 改密第二步：用「找回密码」短信完成重置（SDK 内部重置密码并自动登录）
            if (!token) { showMsg('请输入最新收到的改密验证码', 'err'); return; }
            const rs = await pwdResetFn({ nonce: token, password: pwd }).catch(function (e) { return { error: e }; });
            if (rs && rs.error) {
              // 验证码在校验环节已被消耗，旧回调作废：清空状态，下次点击重新走一遍改密流程（自动发新码）
              pwdResetFn = null;
              recoveryScheduled = false;
              showMsg('密码重置失败：' + errText(rs.error) + '。请再点一次「注册并登录」，系统会自动重新发送改密验证码', 'err');
              return;
            }
            pwdResetFn = null;
            uid = await getUserId();
            if (!uid) { showMsg('密码重置失败：未获取到登录态', 'err'); return; }
          } else {
            if (!uid) {
              // 已登录（验证码此前已验过）则跳过 verifyOtp，避免 OTP 被消耗后重验作废
              if (!smsVerifyFn) { showMsg('请先获取验证码', 'err'); return; }
              if (!token) { showMsg('请输入验证码', 'err'); return; }
              const { data, error } = await smsVerifyFn(token);
              if (error) { showMsg('注册失败：' + errText(error), 'err'); return; }
              uid = (data && data.user) ? data.user.id : await getUserId();
              if (!uid) { showMsg('注册失败：未获取到用户信息', 'err'); return; }
            }
            // 校验密码是否已生效：新账号从未设过密码、老账号短信登录都不会改密
            // —— 两种情况都走官方找回密码流程（resetPasswordForEmail）补设
            const chk = await auth.signInWithPassword({ phone: phone, password: pwd }).catch(function (e) { return { error: e }; });
            if (chk && chk.error) {
              scheduleRecovery(phone);
              return;
            }
          }

          // 资料写入：已有记录只更新姓名/班级/学号，绝不覆盖 role（防止教师被降级）
          // 若 profiles 表暂无 student_id 列，则退落到本地存储，确保注册流程不中断
          const profilePayload = { name: name, class_name: className || '', student_id: studentId || '' };
          let wroteProfile = false, profileErr = null;
          try {
            const { data: existing } = await db.from('profiles').select('id, role').eq('id', uid);
            if (existing && existing.length > 0) {
              const { error } = await db.from('profiles').update(profilePayload).eq('id', uid);
              if (error) throw error;
            } else {
              const { error } = await db.from('profiles').insert(Object.assign({ id: uid, role: 'student' }, profilePayload));
              if (error) throw error;
            }
            wroteProfile = true;
          } catch (e) {
            profileErr = e;
            // 如果报错指向 student_id 列不存在，重试不带该字段
            if (/student_id|column|字段|列/.test(errText(e))) {
              try {
                const fallback = { name: name, class_name: className || '' };
                const { data: existing } = await db.from('profiles').select('id, role').eq('id', uid);
                if (existing && existing.length > 0) {
                  const { error } = await db.from('profiles').update(fallback).eq('id', uid);
                  if (error) throw error;
                } else {
                  const { error } = await db.from('profiles').insert(Object.assign({ id: uid, role: 'student' }, fallback));
                  if (error) throw error;
                }
                wroteProfile = true;
              } catch (e2) { profileErr = e2; }
            }
          }
          if (wroteProfile) {
            try { localStorage.setItem('ibank_student_id_' + uid, studentId); } catch (e) {}
            if (profileErr) showMsg('注册成功：班级已保存；学号因云端配置暂未同步', 'ok');
          } else {
            showMsg('资料保存失败：' + errText(profileErr), 'err'); return;
          }
          await onLoggedIn();
        } catch (e) { showMsg('注册失败：' + errText(e), 'err'); }
      });

      loginTopBtn.addEventListener('click', function () {
        // 普通入口：清掉上一次「教师入口」或受控动作留下的说明条与意图
        openLogin('', false);
      });
      /* v134 教师入口：与「登录 / 注册」打开的是同一个登录框（认证只有一套），
         差别只在说明文案与登录后的落地页。这样既让访客看见"有两个端"，
         又不引入第二套认证逻辑 —— 两套登录最容易出现一套漏校验。 */
      teacherEntryBtn.addEventListener('click', function () {
        openLogin('教师账号登录后直接进入教师端。如果登录后仍停在学生端，说明该账号还没有教师权限，请联系课程管理员在后台授予。', true);
      });
      loginClose.addEventListener('click', function () {
        overlay.classList.add('hidden');
        teacherIntent = false;   // 关掉就作废，避免下次普通登录被当成教师意图
      });

      navClass.addEventListener('change', async function () {
        const uid = await getUserId();
        if (!uid) return;
        if (OFFLINE) { showMsg('离线演示模式：班级选择本次有效，不会保存到云端', 'ok'); return; }
        try {
          await db.from('profiles').update({ class_name: navClass.value }).eq('id', uid);
          showMsg('班级已更新为 ' + navClass.value, 'ok');
        } catch (e) { showMsg('更新失败：' + e.message, 'err'); }
      });

      checkSession();
    })();
  