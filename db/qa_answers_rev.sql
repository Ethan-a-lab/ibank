-- ============================================================
-- 课堂作答 · 多稿留痕（v174 · 增量后台函数）
-- 在腾讯云开发控制台 → 数据库 → SQL 编辑器里整段粘贴运行
-- 直达：https://tcb.cloud.tencent.com/dev?envId=ibank-d5gq5pejl54eb2748#/overview
-- 环境：ibank-d5gq5pejl54eb2748（ap-shanghai）
--
-- 背景：v173 的 revise() 原来用 UPDATE 原地覆盖 body，旧稿丢失，
--       台账却宣称"多稿留痕"。v174 改为：每次修订 INSERT 一条新行，
--       旧稿原样保留；本文件提供"自动编排稿号"的后台函数作为服务端权威。
--
-- 设计要点：
--   1. 一条记录 = 一名学生对一道题的一次稿（含教师对该稿的一次批阅）。
--      学生反复修订 = 多条记录，靠 rev 区分第几稿，谁也抹不掉旧稿
--      （表本来就没有授予 delete 权限）。
--   2. rev 由数据库触发器统一编排：同一 uid + prompt 的最大 rev + 1，
--      前端即使漏传或传错 rev 也以服务端为准，杜绝重号/串号。
--   3. 本脚本幂等：create or replace / drop ... if exists，可重复执行。
--   4. 不依赖新表，只在既有 qa_answers 上加一个 BEFORE INSERT 触发器。
--      先跑 db/qa_answers.sql 建表，再跑本文件。
-- ============================================================

-- ---------- 自动编排稿号：同一学生同一题，rev = max(rev) + 1 ----------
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
-- ① 应返回 2 个函数：qa_answers_guard / qa_answers_rev_guard
-- select proname from pg_proc where proname like 'qa_answers%guard' order by proname;
--
-- ② 应返回 2 个触发器：trg_qa_answers_guard / trg_qa_answers_rev
-- select tgname from pg_trigger
--   where tgrelid = 'public.qa_answers'::regclass and not tgisinternal
--   order by tgname;
--
-- ③ 造两条同题稿验证递增（用你自己的 uid，测完删掉测试数据——注意表没给 delete，
--    需在控制台以管理员身份删，或只在测试环境跑；正式环境跳过此项）：
-- select uid, prompt, rev from public.qa_answers order by updated_at desc limit 5;
--   观察同一 uid+prompt 的 rev 是否为 1,2,3… 而非全是 1。
