-- ─────────────────────────────────────────────
-- 견본 SQL ① 제출 표 만들기 — 학생은 「쓰기만」 + 자동 깨우기 함수
--
-- 쓰는 법: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여 넣고 → Run
--          「Success」가 나오면 됩니다. 여러 번 실행해도 괜찮습니다(있는 표와 답은 그대로).
-- 단, 견본 SQL ③(쓰기 닫기)이나 ⑤(로그인한 학생만)로 제출을 닫아 둔 뒤 이것을 다시 실행하면
-- 로그인 없는 제출이 다시 열립니다(아래 4 · 5번). 자동 깨우기만 고칠 때는 sql/깨우기-함수만.sql을 씁니다.
-- 읽기는 견본 SQL ②에서 관리자(모두)와 로그인한 학생(자기 것만)에게 엽니다.
-- 맨 아래 6번은 Supabase가 쉬는 동안 멈추지 않게 하는 「자동 깨우기」 함수입니다.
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

-- 6. 자동 깨우기: 무료 Supabase 프로젝트는 1주 동안 쓰지 않으면 멈춥니다(방학 · 시험 기간 등).
--    GitHub 예약(.github/workflows/keepalive.yml)이 6시간마다 아래 함수를 공개 키로 한 번 불러 깨워 둡니다.
--    이 함수는 「마지막으로 깨운 때」 한 칸만 바꿉니다(자주 불러도 10분에 한 번만 씀). 학생 답은 읽지도 고치지도 않습니다.
--    공개 키(로그인 안 한 사람)로 부를 수 있는 함수는 이것 하나입니다. 견본 SQL ③ · ⑤를 실행해도 깨우기는 그대로 돕니다.
--    이 6번만 다시 넣을 때는 sql/깨우기-함수만.sql(같은 글)을 씁니다. 한쪽을 고치면 다른 쪽도 함께 고칩니다.
create table if not exists public.keepalive (
  id       integer primary key default 1 check (id = 1),   -- 한 줄뿐
  beat_at  timestamptz not null default now()               -- 마지막으로 깨운 때
);

comment on table public.keepalive is '자동 깨우기: 마지막으로 깨운 때 한 칸(GitHub 예약이 6시간마다 바꿈)';

alter table public.keepalive enable row level security;      -- 정책이 없어 화면에서는 읽지도 쓰지도 못함
revoke all on table public.keepalive from anon, authenticated;

create or replace function public.keepalive_beat()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_beat timestamptz;
begin
  insert into public.keepalive as k (id, beat_at) values (1, now())
    on conflict (id) do update set beat_at = excluded.beat_at
    where k.beat_at < now() - interval '10 minutes';
  select k.beat_at into last_beat from public.keepalive as k where k.id = 1;
  return last_beat;
end;
$$;

revoke all on function public.keepalive_beat() from public, authenticated;
grant execute on function public.keepalive_beat() to anon;
