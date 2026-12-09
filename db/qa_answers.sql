-- ============================================================
-- 课堂作答 · 建表与权限（v173 · 专家建议③过程性评价 / ④成果链）
-- 在腾讯云开发控制台 → 数据库 → SQL 编辑器里整段粘贴运行
-- 直达：https://tcb.cloud.tencent.com/dev?envId=ibank-d5gq5pejl54eb2748#/overview
-- 环境：ibank-d5gq5pejl54eb2748（ap-shanghai）
--
-- 设计要点（改之前请先读完）：
-- 1. 一条记录 = 一名学生对一道题的一次作答稿 + 教师对该稿的一次批阅。
--    学生可反复修订（v174 起：每次修订 INSERT 新行、旧稿原样保留，rev 由
--    trg_qa_answers_rev 自动编排为同题 max+1），教师只对最新一条评分。
-- 2. 隐私铁律：作答正文只有作者本人和教师可读（RLS select 限定），
--    同学之间互不可见 —— 这一点与讨论区 forum_posts 的公开口径不同。
-- 3. 写权限分离：学生只能插入/修改自己的正文，不能写 score/comment；
--    教师只读全部、只写 score/comment/scored_by。
--    RLS 无法做列级限制，因此用 BEFORE UPDATE 触发器做列级守护：
--    学生提交时若试图改评分字段，直接报错，而不是静默丢弃。
-- 4. 教师本人操作不进统计（沿用 __ibankIsAdmin 的既有约定），
--    评分回流五维由学生端读到分数后经 __ibankTrack('answer_scored') 上报，
--    detail 只有分数与条数两个数字，评语原文不进 events。
-- 5. 依赖 uc_uid() / uc_is_teacher() 由 db/undercover.sql 建立，
--    本文件也做了兜底重建，单独跑本文件也不会缺依赖。
-- ============================================================

-- ---------- 依赖函数兜底 ----------
create or replace function public.uc_uid()
returns text
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claims', true), '')::json->>'sub';
$$;

grant execute on function public.uc_uid() to anon, authenticated;

create or replace function public.uc_is_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = public.uc_uid()
      and p.role in ('teacher', 'admin')
  );
$$;

grant execute on function public.uc_is_teacher() to authenticated;

-- ---------- 表 ----------
create table if not exists public.qa_answers (
  id           bigserial primary key,
  uid          text not null default public.uc_uid(),
  author_name  text not null default '',       -- 作答时的姓名快照
  class_name   text not null default '',       -- 作答时的班级快照（教师按班批阅）
  prompt       text not null,                  -- 题目/任务
  body         text not null,                  -- 学生作答正文
  rev          integer not null default 1,     -- 第几稿（学生可修订，留痕）
  score        integer,                        -- 教师评分 0-100；null = 待批阅
  comment      text not null default '',       -- 教师评语
  scored_by    text default '',                -- 批阅教师 uid
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- 长度兜底：prompt 200、body 8000、comment 1000，与论坛正文上限一致
alter table public.qa_answers drop constraint if exists chk_qa_prompt_len;
alter table public.qa_answers add  constraint chk_qa_prompt_len  check (char_length(prompt) between 1 and 200);
alter table public.qa_answers drop constraint if exists chk_qa_body_len;
alter table public.qa_answers add  constraint chk_qa_body_len    check (char_length(body) between 1 and 8000);
alter table public.qa_answers drop constraint if exists chk_qa_score_range;
alter table public.qa_answers add  constraint chk_qa_score_range check (score is null or (score >= 0 and score <= 100));

create index if not exists idx_qa_answers_uid    on public.qa_answers (uid, updated_at desc);
create index if not exists idx_qa_answers_score  on public.qa_answers (score, class_name);

-- ---------- 列级守护：学生不能改评分字段 ----------
create or replace function public.qa_answers_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 教师改评分：只放行评分三列，且不能改正文与身份
  if public.uc_is_teacher() then
    if new.uid is distinct from old.uid
       or new.body is distinct from old.body
       or new.prompt is distinct from old.prompt
       or new.author_name is distinct from old.author_name
       or new.class_name is distinct from old.class_name then
      raise exception 'teacher may only write score / comment / scored_by';
    end if;
    new.updated_at := now();
    return new;
  end if;

  -- 学生：只能改自己的行
  if new.uid <> public.uc_uid() then
    raise exception 'cannot modify another student answer';
  end if;
  -- 学生不能碰评分字段
  if new.score is distinct from old.score
     or new.comment is distinct from old.comment
     or new.scored_by is distinct from old.scored_by then
    raise exception 'students cannot write score / comment';
  end if;
  -- 已批阅的作答不允许再改正文（要改就新交一稿，rev 递增）
  if old.score is not null and new.body is distinct from old.body then
    raise exception 'graded answer is locked; submit a new revision instead';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

grant execute on function public.qa_answers_guard() to authenticated;

drop trigger if exists trg_qa_answers_guard on public.qa_answers;
create trigger trg_qa_answers_guard
  before update on public.qa_answers
  for each row execute function public.qa_answers_guard();

-- ---------- 两层权限：GRANT + RLS ----------
grant select, insert, update on public.qa_answers to authenticated;
grant usage, select on sequence public.qa_answers_id_seq to authenticated;
-- 故意不给 delete：作答是过程性证据，允许修订但不允许抹除

alter table public.qa_answers enable row level security;

-- 读：只看自己的；教师看全部
drop policy if exists qa_answers_read on public.qa_answers;
create policy qa_answers_read on public.qa_answers
  for select to authenticated
  using (uid = public.uc_uid() or public.uc_is_teacher());

-- 插：只能插自己的，且教师身份不插入（教师不替学生作答）
drop policy if exists qa_answers_insert on public.qa_answers;
create policy qa_answers_insert on public.qa_answers
  for insert to authenticated
  with check (uid = public.uc_uid() and not public.uc_is_teacher());

-- 改：本人或教师；列级由触发器守护
drop policy if exists qa_answers_update on public.qa_answers;
create policy qa_answers_update on public.qa_answers
  for update to authenticated
  using (uid = public.uc_uid() or public.uc_is_teacher())
  with check (uid = public.uc_uid() or public.uc_is_teacher());

-- ---------- 多稿留痕：自动编排稿号（v174） ----------
-- 每次 INSERT 时把 rev 设为同一 uid+prompt 的 max(rev)+1，
-- 服务端权威，前端漏传/传错也不重号。修订走 INSERT 新行，旧稿自然留痕。
create or replace function public.qa_answers_rev_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select coalesce(max(rev), 0) + 1
    into new.rev
    from public.qa_answers
   where uid = new.uid
     and prompt = new.prompt;
  return new;
end;
$$;

grant execute on function public.qa_answers_rev_guard() to authenticated;

drop trigger if exists trg_qa_answers_rev on public.qa_answers;
create trigger trg_qa_answers_rev
  before insert on public.qa_answers
  for each row execute function public.qa_answers_rev_guard();

-- ============================================================
-- 自检（跑完上面整段后，单独选中下面几行逐条执行）
-- ============================================================
-- select relname, relrowsecurity from pg_class where relname = 'qa_answers';   -- 应为 t
-- select policyname, cmd from pg_policies where tablename = 'qa_answers' order by cmd;  -- 应有 3 条
-- select tgname from pg_trigger where tgrelid = 'public.qa_answers'::regclass and not tgisinternal;  -- 应有 2 条：trg_qa_answers_guard / trg_qa_answers_rev
-- select count(*) from public.qa_answers;   -- 建表后应为 0
