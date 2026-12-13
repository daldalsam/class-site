-- ─────────────────────────────────────────────
-- 견본 SQL ② 관리자만 읽기
--
-- 쓰는 법: 아래 「여기를 고칩니다」 줄의 메일을 내 구글 메일로 바꾼 뒤
--          SQL Editor에 전체를 붙여 넣고 → Run. 「Success」가 나오면 됩니다.
-- 관리자 메일은 이곳(DB)에만 넣습니다. 이 파일을 고쳐 저장소에 올리지 않습니다
-- (SQL Editor에서만 바꾸고, 이 파일은 그대로 둡니다).
-- 관리자를 더하려면 2번만 메일을 바꿔 다시 실행하면 됩니다.
-- ─────────────────────────────────────────────

-- 1. 관리자 명단 표 — 화면에서는 아무도 읽지 못합니다.
create table if not exists public.admins (
  email text primary key check (email = lower(email))
);
alter table public.admins enable row level security;
revoke all on table public.admins from anon, authenticated;

-- 2. 관리자 메일 넣기
do $$
declare
  admin_email text := lower(trim('여기에-내-aiep-메일'));   -- ← 여기를 고칩니다
begin
  if admin_email like '여기에-%' or admin_email not like '%_@_%' then
    raise exception '관리자 메일을 내 구글 메일로 바꾼 뒤 다시 실행해 주세요';
  end if;
  insert into public.admins (email) values (admin_email) on conflict do nothing;
end $$;

-- 3. 「지금 로그인한 사람이 관리자인가?」에 답하는 함수
--    구글로 로그인했거나 메일로 받은 숫자(또는 링크)로 로그인했고, 그 메일이 관리자 명단에 있으면 「예」
--    (비밀번호 로그인은 넣지 않습니다 — 메일 주인인지 확인하지 않은 채 들어올 수 있어서)
--    (구글 말고 다른 로그인(예: GitHub)을 Supabase에서 켜면 그것도 「oauth」로 통과합니다. 켜기 전에 이 함수를 다시 봅니다)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (
           coalesce(auth.jwt() -> 'app_metadata' ->> 'provider', '') = 'google'
           or exists (
             select 1
             from jsonb_array_elements(
               case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end
             ) as m(item)
             where m.item ->> 'method' in ('oauth', 'otp', 'magiclink', 'email/signup')
           )
         )
     and exists (
       select 1 from public.admins a
       where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
     );
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 4. 관리자만 제출을 읽습니다. 로그인하지 않은 사람 · 관리자가 아닌 사람은 아무것도 못 봅니다.
grant select on table public.submissions to authenticated;
drop policy if exists "관리자만 읽기" on public.submissions;
create policy "관리자만 읽기" on public.submissions
  for select to authenticated
  using ((select public.is_admin()));
