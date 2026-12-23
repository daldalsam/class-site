-- ─────────────────────────────────────────────
-- 견본 SQL ④ 채점 표와 채점 기준 — AI 채점을 쓸 때 붙입니다
--
-- 쓰는 법: 견본 SQL ①②를 먼저 실행한 뒤, SQL Editor에 이 파일 전체를 붙여 넣고 → Run.
--          「Success」가 나오면 됩니다. 여러 번 실행해도 괜찮습니다(있는 채점 · 채점 기준은 그대로).
--
-- 채점 표: 제출 하나에 채점 한 줄. 채점 기준 표: 콘텐츠 하나에 기준 하나. 둘 다 관리자만 읽습니다.
-- 표에 바로 쓰지 못하고, 아래 함수로만 씁니다(확정한 점수가 덮이지 않게).
--   grade_upload(items)           AI 채점 결과를 「초안」으로 올림. 확정한 줄은 건드리지 않음
--                                 (교사 화면 「AI 채점」의 서버 함수, 「채점 결과 올리기」가 부름)
--   grade_confirm(제출번호, 점수, 피드백)   점수 · 피드백을 확정(확정한 줄을 다시 확정하면 고침)
--   grade_unconfirm(제출번호)        확정 풀기 — 확정한 점수 · 피드백을 지우고 AI 초안으로 되돌림
--   rubric_save(콘텐츠, 기준, 만점)    채점 기준 저장(교사 화면 「채점 기준」)
--   grade_release(콘텐츠, 켜기)        확정 점수 · 피드백을 로그인한 학생에게 보일지(처음에는 꺼짐)
--   my_grades()                    로그인한 학생이 자기 확정 점수를 봄(보이기를 켠 콘텐츠만)
-- 화면에서 부르는 법: supabase.rpc("grade_upload", { items: [...] }) — my_grades 말고는 로그인한 관리자만 됩니다.
-- 채점 표를 지울 때는 sql/세어-보고-지우기.sql의 「채점」 덩이를 씁니다.
-- ─────────────────────────────────────────────

-- 0. 앞의 SQL이 있는지 봅니다.
do $$
begin
  if to_regclass('public.submissions') is null then
    raise exception '견본 SQL ①(제출 표)을 먼저 실행해 주세요';
  end if;
  if to_regprocedure('public.is_admin()') is null then
    raise exception '견본 SQL ②(관리자만 읽기)를 먼저 실행해 주세요';
  end if;
end $$;

-- 1. 채점 표: 한 줄이 제출 하나의 채점입니다. 학생 칸은 없습니다(제출 표에서 이어 봄).
create table if not exists public.grades (
  submission_id  bigint primary key references public.submissions(id) on delete cascade,  -- 제출번호(제출을 지우면 채점도 지워짐)
  ai_score       integer check (ai_score >= 0),                                 -- AI 점수
  ai_feedback    text check (char_length(ai_feedback) <= 2000),                 -- AI 피드백
  alt_score      integer check (alt_score >= 0),                                -- 다른 후보 점수(AI가 두 점수 사이에서 갈렸을 때만, 비어 있어도 됨)
  model          text check (char_length(model) <= 100),                        -- 채점한 모델
  status         text not null default '초안' check (status in ('초안', '확정')),  -- 초안 / 확정
  final_score    integer check (final_score >= 0),                              -- 확정 점수
  final_feedback text check (char_length(final_feedback) <= 2000),              -- 확정 피드백
  confirmed_at   timestamptz,                                                    -- 확정한 때
  edited         boolean generated always as (                                   -- AI 점수와 다르게 확정했나(고친 기록)
                   status = '확정' and ai_score is not null and final_score <> ai_score
                 ) stored,
  graded_at      timestamptz,                                                    -- AI 결과를 마지막으로 올린 때(AI 채점 없이 확정했으면 빈칸)
  constraint grades_confirmed_has_score
    check (status = '초안' or (final_score is not null and confirmed_at is not null))
);

comment on table public.grades is '채점: 제출 하나에 한 줄. AI 초안과 교사 확정. 관리자만 읽고, 쓰기는 grade_ 함수로만';

-- 2. 줄마다 권한을 따지게 켜고, 권한을 여기서 다시 정합니다(프로젝트의 기본 설정에 기대지 않음).
alter table public.grades enable row level security;
revoke all on table public.grades from anon, authenticated;
grant select on table public.grades to authenticated;   -- 읽기만. 쓰기 · 고치기 · 지우기는 화면에서 못 함

drop policy if exists "관리자만 읽기" on public.grades;
create policy "관리자만 읽기" on public.grades
  for select to authenticated
  using ((select public.is_admin()));

-- 3. AI 채점 결과 올리기 — 결과 CSV의 줄들을 목록으로 보냅니다.
--    items 예: [{"submission_id": 12, "answer": "학생 답 그대로", "ai_score": 2,
--               "ai_feedback": "…", "alt_score": 3, "model": "claude-sonnet-5-5"}, …]
--    - answer는 꼭 넣습니다. 제출의 답과 다르면 건너뜁니다(다른 답안 파일 · 견본 답안의 결과를 막으려고).
--    - 확정한 줄은 그대로 둡니다. 점수가 빈 줄(채점하지 못한 답) · 만점을 넘는 점수는 건너뜁니다.
--    - 돌려주는 것: {"written": 올린 줄, "kept_confirmed": 확정이라 그대로 둔 줄,
--                    "mismatched": 답이 달라 건너뛴 줄, "skipped": 그 밖에 건너뛴 줄}
create or replace function public.grade_upload(items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  sid bigint;
  score integer;
  alt integer;
  sub_answer text;
  max_pts integer;
  cur_status text;
  n_written int := 0;
  n_kept int := 0;
  n_mismatched int := 0;
  n_skipped int := 0;
begin
  if not public.is_admin() then
    raise exception '관리자만 채점 결과를 올릴 수 있어요';
  end if;
  if items is null or jsonb_typeof(items) <> 'array' then
    raise exception '채점 결과는 목록([…])으로 보내 주세요';
  end if;
  if jsonb_array_length(items) > 2000 then
    raise exception '한 번에 2000줄까지 올릴 수 있어요';
  end if;

  for r in select value from jsonb_array_elements(items) loop
    begin
      sid := nullif(trim(r ->> 'submission_id'), '')::bigint;
      score := round(nullif(trim(r ->> 'ai_score'), '')::numeric)::integer;
      alt := round(nullif(trim(r ->> 'alt_score'), '')::numeric)::integer;
    exception when others then
      n_skipped := n_skipped + 1;   -- 숫자가 아닌 칸
      continue;
    end;
    if sid is null or score is null or score < 0 or (r ->> 'answer') is null then
      n_skipped := n_skipped + 1;
      continue;
    end if;

    select s.answer, rb.max_score into sub_answer, max_pts
    from public.submissions s
    left join public.rubrics rb on rb.content = s.content
    where s.id = sid;
    if not found then
      n_skipped := n_skipped + 1;   -- 없는 제출(지웠거나 번호가 틀림)
      continue;
    end if;
    if max_pts is not null and score > max_pts then
      n_skipped := n_skipped + 1;   -- 만점을 넘는 점수(채점 기준의 만점보다 큼)
      continue;
    end if;
    -- 엑셀을 거치며 생기는 차이(줄바꿈 · 빈칸 · 수식 막는 ')는 같은 것으로 봅니다.
    if regexp_replace(trim(sub_answer), '\s+', ' ', 'g')
       <> regexp_replace(trim(regexp_replace(r ->> 'answer', '^''(?=[=+@-]|\s)', '')), '\s+', ' ', 'g') then
      n_mismatched := n_mismatched + 1;
      continue;
    end if;

    select g.status into cur_status from public.grades g where g.submission_id = sid;
    if cur_status = '확정' then
      n_kept := n_kept + 1;
      continue;
    end if;

    insert into public.grades as g (submission_id, ai_score, ai_feedback, alt_score, model, graded_at)
    values (
      sid,
      score,
      left(nullif(trim(r ->> 'ai_feedback'), ''), 2000),
      case when alt >= 0 and alt <> score and (max_pts is null or alt <= max_pts) then alt end,
      left(nullif(trim(r ->> 'model'), ''), 100),
      now()
    )
    on conflict (submission_id) do update
      set ai_score = excluded.ai_score,
          ai_feedback = excluded.ai_feedback,
          alt_score = excluded.alt_score,
          model = excluded.model,
          graded_at = now()
      where g.status = '초안';   -- 그사이 확정했으면 덮지 않음
    if found then
      n_written := n_written + 1;
    else
      n_kept := n_kept + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'written', n_written, 'kept_confirmed', n_kept,
    'mismatched', n_mismatched, 'skipped', n_skipped
  );
end;
$$;

-- 4. 확정 — 점수는 꼭(0부터 만점까지), 피드백은 비우면 AI 피드백을 씁니다.
--    AI 채점이 없는 제출도 교사가 바로 확정할 수 있습니다.
create or replace function public.grade_confirm(p_submission_id bigint, p_score integer, p_feedback text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_pts integer;
begin
  if not public.is_admin() then
    raise exception '관리자만 확정할 수 있어요';
  end if;
  if p_score is null or p_score < 0 then
    raise exception '점수를 0 이상으로 넣어 주세요';
  end if;
  if not exists (select 1 from public.submissions s where s.id = p_submission_id) then
    raise exception '제출번호 %인 제출이 없어요', p_submission_id;
  end if;
  select rb.max_score into max_pts
  from public.submissions s
  join public.rubrics rb on rb.content = s.content
  where s.id = p_submission_id;
  if max_pts is not null and p_score > max_pts then
    raise exception '점수를 만점(%점) 안으로 넣어 주세요', max_pts;
  end if;

  insert into public.grades as g (submission_id, status, final_score, final_feedback, confirmed_at)
  values (p_submission_id, '확정', p_score, left(nullif(trim(p_feedback), ''), 2000), now())
  on conflict (submission_id) do update
    set status = '확정',
        final_score = excluded.final_score,
        final_feedback = coalesce(excluded.final_feedback, g.ai_feedback),
        confirmed_at = now();
end;
$$;

-- 5. 확정 풀기 — 확정한 점수 · 피드백을 지우고 AI 초안으로 되돌립니다(다시 채점해 올릴 수 있게).
--    고친 기록(edited)도 함께 지워집니다. 다시 확정하면 새로 남습니다.
create or replace function public.grade_unconfirm(p_submission_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 확정을 풀 수 있어요';
  end if;
  update public.grades
     set status = '초안', final_score = null, final_feedback = null, confirmed_at = null
   where submission_id = p_submission_id
     and status = '확정';
end;
$$;

-- 6. 채점 기준 표: 콘텐츠 하나에 기준 하나. 관리자만 읽습니다(모범 답이 들어도 학생에게 보이지 않음).
--    AI 채점 서버 함수가 이 기준을 읽어 전북AI에 보냅니다.
create table if not exists public.rubrics (
  content          text primary key check (char_length(content) between 1 and 100),  -- 콘텐츠 이름(제출 표의 콘텐츠 이름과 같게)
  rubric           text not null check (char_length(rubric) between 1 and 8000),     -- 채점 기준 글(AI에게 그대로 감)
  max_score        integer not null check (max_score between 1 and 100),             -- 만점
  show_to_students boolean not null default false,                                   -- 확정 점수 · 피드백을 학생에게 보일까(처음에는 꺼짐)
  updated_at       timestamptz not null default now()                                 -- 기준을 고친 때(이보다 먼저 채점한 초안은 다시 채점함)
);

comment on table public.rubrics is '채점 기준: 콘텐츠마다 하나. 관리자만 읽고, 쓰기는 rubric_save · grade_release로만';

alter table public.rubrics enable row level security;
revoke all on table public.rubrics from anon, authenticated;
grant select on table public.rubrics to authenticated;

drop policy if exists "관리자만 읽기" on public.rubrics;
create policy "관리자만 읽기" on public.rubrics
  for select to authenticated
  using ((select public.is_admin()));

-- 견본 기준(첫 값) — 예시 콘텐츠 「글자도 숫자예요」. 채점/채점-기준.md와 같은 글입니다. 이미 있으면 그대로 둡니다.
insert into public.rubrics (content, rubric, max_score)
values ('글자도 숫자예요', $rubric$- 문제: 컴퓨터가 글자를 숫자로 바꾸어 저장하는 까닭을 한두 줄로 써 보세요.

## 점수 주는 법

- 글자마다 정해진 번호(문자 코드)가 있다는 것을 썼으면 1점
- 컴퓨터는 0과 1(숫자)로만 저장하고 처리한다는 것을 썼으면 1점
- 모두 같은 약속(표준 — 아스키 코드, 유니코드 등)을 써야 다른 컴퓨터에서도 같은 글자로 보인다는 것을 썼으면 1점
- 맞춤법은 점수에 넣지 않습니다.

## 피드백

- 학생에게 직접 말하듯 존댓말로 두 문장 안에
- 잘한 점 하나, 더하면 좋을 점 하나$rubric$, 3)
on conflict (content) do nothing;

-- 7. 채점 기준 저장 — 기준 글이나 만점이 바뀌면 「고친 때」가 새로 찍혀, 그 전에 채점한 초안을 다시 채점합니다.
create or replace function public.rubric_save(p_content text, p_rubric text, p_max_score integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 채점 기준을 고칠 수 있어요';
  end if;
  if char_length(trim(coalesce(p_content, ''))) not between 1 and 100 then
    raise exception '콘텐츠 이름을 1~100자로 넣어 주세요';
  end if;
  if char_length(trim(coalesce(p_rubric, ''))) not between 1 and 8000 then
    raise exception '채점 기준을 1~8000자로 써 주세요';
  end if;
  if p_max_score is null or p_max_score not between 1 and 100 then
    raise exception '만점을 1부터 100까지로 넣어 주세요';
  end if;

  insert into public.rubrics as r (content, rubric, max_score, updated_at)
  values (trim(p_content), trim(p_rubric), p_max_score, now())
  on conflict (content) do update
    set rubric = excluded.rubric,
        max_score = excluded.max_score,
        updated_at = case
          when r.rubric is distinct from excluded.rubric or r.max_score <> excluded.max_score then now()
          else r.updated_at
        end;
end;
$$;

-- 8. 학생에게 보이기 켜기 · 끄기 — 켜면 로그인한 학생이 그 콘텐츠의 자기 확정 점수 · 피드백을 봅니다.
create or replace function public.grade_release(p_content text, p_show boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 바꿀 수 있어요';
  end if;
  update public.rubrics set show_to_students = coalesce(p_show, false) where content = p_content;
  if not found then
    raise exception '「%」의 채점 기준을 먼저 저장해 주세요', p_content;
  end if;
end;
$$;

-- 9. 학생이 자기 점수 보기 — 로그인한 학생이 낸 답 가운데, 교사가 확정했고 「학생에게 보이기」를 켠 콘텐츠의 것만.
--    AI 초안 · 다른 후보 · 남의 점수는 보이지 않습니다.
create or replace function public.my_grades()
returns table (submission_id bigint, score integer, max_score integer, feedback text)
language sql
stable
security definer
set search_path = ''
as $$
  select g.submission_id, g.final_score, r.max_score, g.final_feedback
  from public.grades g
  join public.submissions s on s.id = g.submission_id
  join public.rubrics r on r.content = s.content
  where (select auth.uid()) is not null
    and s.user_id = (select auth.uid())
    and g.status = '확정'
    and r.show_to_students;
$$;

-- 10. 함수 권한: 로그인한 사람만 부를 수 있고, 함수 안에서 관리자인지 다시 봅니다(my_grades는 자기 것만).
revoke all on function public.grade_upload(jsonb) from public, anon;
revoke all on function public.grade_confirm(bigint, integer, text) from public, anon;
revoke all on function public.grade_unconfirm(bigint) from public, anon;
revoke all on function public.rubric_save(text, text, integer) from public, anon;
revoke all on function public.grade_release(text, boolean) from public, anon;
revoke all on function public.my_grades() from public, anon;
grant execute on function public.grade_upload(jsonb) to authenticated;
grant execute on function public.grade_confirm(bigint, integer, text) to authenticated;
grant execute on function public.grade_unconfirm(bigint) to authenticated;
grant execute on function public.rubric_save(text, text, integer) to authenticated;
grant execute on function public.grade_release(text, boolean) to authenticated;
grant execute on function public.my_grades() to authenticated;
