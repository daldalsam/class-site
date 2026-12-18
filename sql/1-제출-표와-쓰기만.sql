-- ─────────────────────────────────────────────
-- 견본 SQL ① 제출 표 만들기 — 학생은 「쓰기만」
--
-- 쓰는 법: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여 넣고 → Run
--          「Success」가 나오면 됩니다. 여러 번 실행해도 괜찮습니다(있는 표와 답은 그대로).
-- 읽기는 견본 SQL ②에서 관리자(모두)와 로그인한 학생(자기 것만)에게 엽니다.
-- ─────────────────────────────────────────────

-- 1. 제출 표: 한 줄이 학생 제출 하나입니다. 이름 칸은 없습니다.
create table if not exists public.submissions (
  id          bigint generated always as identity primary key,                 -- 제출 번호(저절로 매김)
  student     text not null check (char_length(student) between 1 and 20),    -- 번호 또는 별명
  answer      text not null check (char_length(answer) between 1 and 2000),   -- 답
  content     text not null check (char_length(content) between 1 and 100),   -- 콘텐츠 이름
  created_at  timestamptz not null default now()                               -- 낸 때
);

comment on table public.submissions is '학생 제출: 번호·별명, 답, 콘텐츠 이름, 낸 때, 낸 계정(로그인했을 때만). 이름은 받지 않음';

-- 2. 계정 칸: 로그인한 학생(테스트 학생 계정 등)이 내면 그 계정이 저절로 들어가고, 로그인 없이 내면 빈칸입니다.
--    화면에서 이 칸을 직접 쓸 수는 없습니다(아래 4번 — 세 칸만 씀). 계정을 지우면 칸만 비고 답은 남습니다.
alter table public.submissions
  add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete set null;
create index if not exists submissions_user_id_idx on public.submissions (user_id);

-- 3. 줄마다 권한을 따지게 켭니다(RLS). 켜면 아래 정책으로 허락한 일만 됩니다.
alter table public.submissions enable row level security;

-- 4. 권한: 프로젝트의 기본 설정에 기대지 않고 여기서 다시 정합니다.
grant usage on schema public to anon, authenticated;
revoke all on table public.submissions from anon;
revoke insert, update, delete, truncate, references, trigger on table public.submissions from authenticated;
grant insert (student, answer, content) on table public.submissions to anon, authenticated;  -- 세 칸만 쓸 수 있음

-- 5. 정책: 누구나(로그인하지 않은 학생도) 「쓰기」만 됩니다. 빈 답은 받지 않습니다.
--    읽기 · 고치기 · 지우기는 막혀 있습니다.
drop policy if exists "누구나 쓰기만" on public.submissions;
create policy "누구나 쓰기만" on public.submissions
  for insert to anon, authenticated
  with check (char_length(trim(student)) > 0 and char_length(trim(answer)) > 0);
