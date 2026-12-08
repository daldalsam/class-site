-- ─────────────────────────────────────────────
-- 견본 SQL ③ 쓰기 닫기 — 더는 제출을 받지 않을 때(연수가 끝난 뒤 등)
--
-- 쓰는 법: SQL Editor에 전체를 붙여 넣고 → Run.
-- 화면의 제출 칸도 닫으려면 site.config.js의 acceptSubmissions를 false로 바꾸고 올립니다.
-- 들어온 답은 그대로 남고, 교사 화면에서 계속 볼 수 있습니다.
-- 다시 열려면 견본 SQL ①을 다시 실행합니다.
-- ─────────────────────────────────────────────

drop policy if exists "누구나 쓰기만" on public.submissions;
revoke insert on table public.submissions from anon, authenticated;
