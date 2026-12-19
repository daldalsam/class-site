-- ─────────────────────────────────────────────
-- 깨우기 함수만 다시 넣기 — 견본 SQL ① 6번(자동 깨우기)만 떼어 둔 것
--
-- 언제: 자동 깨우기(GitHub 「Actions」 → 「Supabase 자동 깨우기」)가
--       「깨우기 함수가 아직 없어요」나 「…깨우기 함수를 부를 권한이 없어요」로 실패할 때.
-- 쓰는 법: SQL Editor에 전체를 붙여 넣고 → Run. 「Success」가 나오면 됩니다. 여러 번 실행해도 괜찮습니다.
--          Claude에게는 「깨우기 함수만 반영해」라고 합니다.
-- 제출 표와 그 권한은 건드리지 않습니다. 그래서 견본 SQL ③(쓰기 닫기) · ⑤(로그인한 학생만)로 닫아 둔 제출도 닫힌 채로 둡니다.
--   (견본 SQL ①을 통째로 다시 실행하면 로그인 없는 제출이 다시 열립니다. 깨우기만 고칠 때는 이 파일을 씁니다)
-- 아래는 견본 SQL ① 6번과 같은 글입니다. 한쪽을 고치면 다른 쪽도 함께 고칩니다.
-- ─────────────────────────────────────────────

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
