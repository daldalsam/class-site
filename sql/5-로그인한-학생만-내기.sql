-- ─────────────────────────────────────────────
-- 견본 SQL ⑤ 로그인한 학생만 내기 — 실제 수업에서 로그인 없는 제출(번호 · 별명)을 막을 때
--
-- 쓰는 법: SQL Editor에 전체를 붙여 넣고 → Run. 「Success」가 나오면 됩니다.
-- 화면의 번호 · 별명 칸도 숨기려면 site.config.js의 anonymousSubmissions를 false로 바꾸고 올립니다.
-- 학생 계정(로그인)으로 낸 답은 계속 받습니다. 들어온 답은 그대로 남습니다.
-- 다시 로그인 없이도 받으려면 견본 SQL ①을 다시 실행합니다.
-- ─────────────────────────────────────────────

-- 1. 「누구나 쓰기만」을 거두고, 로그인하지 않은 사람의 쓰기 권한을 뺍니다.
drop policy if exists "누구나 쓰기만" on public.submissions;
revoke insert on table public.submissions from anon;

-- 2. 로그인한 사람만, 자기 계정으로 씁니다(계정 칸은 DB가 저절로 붙임). 빈 답은 받지 않습니다.
drop policy if exists "로그인한 학생만 쓰기" on public.submissions;
create policy "로그인한 학생만 쓰기" on public.submissions
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and char_length(trim(student)) > 0
    and char_length(trim(answer)) > 0
  );
