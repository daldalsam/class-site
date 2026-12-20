-- ─────────────────────────────────────────────
-- 세어 보고 지우기 — 지우기 전에 몇 개가 지워지는지 먼저 셉니다.
--
-- 덩이 1~3: 연습으로 넣은 답 가운데 「테스트」라는 말이 들어간 것만 지우기
-- 덩이 4~6: 채점 표(견본 SQL ④)에서 채점만 지우기
-- 덩이 7~9: 실제 수업 전에 제출 표 비우기(연수 때 낸 연습 답을 모두 지우기)
-- 지운 답은 되살릴 수 없습니다. 조건(where 뒤)을 좁게 쓰고, 한 덩이씩 실행합니다.
-- SQL Editor에서 덩이 하나만 붙여 넣고 → Run → 결과를 보고 → 다음 덩이.
-- 덩이마다 물음이 하나라 결과 표도 하나만 나옵니다(SQL Editor가 마지막 결과만 보여 줘도 빠지는 것이 없게).
-- (Claude는 node sql/클립보드에-담기.mjs 세어 --덩이 1 처럼 덩이 하나씩 담습니다. 파일 통째로는 담지 않습니다)
-- 견본 SQL ④(채점 표)를 붙였으면, 제출을 지울 때 그 제출의 채점도 함께 지워집니다.
-- ─────────────────────────────────────────────


-- 덩이 1 · 세어 보기: 지워질 줄이 몇 개이고 어떤 것인지 봅니다. (아무것도 지우지 않음)
--         맨 앞 「지워질_개수」 칸의 숫자(모든 줄에 같음)를 덩이 2에 넣습니다.
--         줄이 하나도 없으면 0개 — 지울 것이 없으니 여기서 끝입니다.
select count(*) over () as 지워질_개수, id, student, content, answer, created_at
from public.submissions
where answer like '%테스트%'
order by id;


-- 덩이 2 · 지우기: 덩이 1에서 본 개수를 아래 「3」 자리에 넣고 실행합니다.
--         세어 본 개수와 지금 개수가 다르면 지우지 않고 멈춥니다.
do $$
declare
  expected int := 3;   -- ← 덩이 1에서 본 개수
  now_count int;
begin
  select count(*) into now_count from public.submissions where answer like '%테스트%';
  if now_count <> expected then
    raise exception '지금 %개라서, 예상한 %개와 달라 지우지 않았어요', now_count, expected;
  end if;
  delete from public.submissions where answer like '%테스트%';
end $$;


-- 덩이 3 · 다시 세기: 0이 나오면 끝입니다.
select count(*) as 남은_개수
from public.submissions
where answer like '%테스트%';


-- ─────────────────────────────────────────────
-- 채점 표(견본 SQL ④)에서 채점만 지울 때 — 같은 차례로 합니다.
-- 예: 콘텐츠 「글자도 숫자예요」의 채점 가운데 「초안」만 지우기(확정한 채점과 학생 답은 남음)
-- ─────────────────────────────────────────────


-- 덩이 4 · 세어 보기: 지워질 채점이 몇 개이고 어떤 것인지 봅니다. (아무것도 지우지 않음)
--         맨 앞 「지워질_개수」 칸의 숫자(모든 줄에 같음)를 덩이 5에 넣습니다.
--         줄이 하나도 없으면 0개 — 지울 것이 없으니 여기서 끝입니다.
select count(*) over () as 지워질_개수, g.submission_id as 제출번호, s.student, g.ai_score, g.status, g.graded_at
from public.grades g
join public.submissions s on s.id = g.submission_id
where s.content = '글자도 숫자예요' and g.status = '초안'
order by g.submission_id;


-- 덩이 5 · 지우기: 덩이 4에서 본 개수를 아래 「3」 자리에 넣고 실행합니다.
--         세어 본 개수와 지금 개수가 다르면 지우지 않고 멈춥니다.
do $$
declare
  expected int := 3;   -- ← 덩이 4에서 본 개수
  now_count int;
begin
  select count(*) into now_count
  from public.grades g
  join public.submissions s on s.id = g.submission_id
  where s.content = '글자도 숫자예요' and g.status = '초안';
  if now_count <> expected then
    raise exception '지금 %개라서, 예상한 %개와 달라 지우지 않았어요', now_count, expected;
  end if;
  delete from public.grades g
  using public.submissions s
  where s.id = g.submission_id and s.content = '글자도 숫자예요' and g.status = '초안';
end $$;


-- 덩이 6 · 다시 세기: 0이 나오면 끝입니다.
select count(*) as 남은_개수
from public.grades g
join public.submissions s on s.id = g.submission_id
where s.content = '글자도 숫자예요' and g.status = '초안';


-- ─────────────────────────────────────────────
-- 실제 수업 전에 제출 표 비우기 — 연수 때 낸 연습 답(내 컴퓨터 · 휴대폰 · 옆 사람 · 학생 계정 · 견본 답)을 모두 지웁니다.
-- 진짜 학생 답이 들어오기 시작한 뒤에는 쓰지 않습니다. 채점(견본 SQL ④)도 함께 지워집니다.
-- 채점 기준(교사 화면 「채점 기준」) · 관리자 명단 · 학생 계정은 그대로 남습니다.
-- ─────────────────────────────────────────────


-- 덩이 7 · 세어 보기: 콘텐츠마다 몇 개인지, 맨 아래 「⟨모두⟩」 줄에 모두 몇 개인지 봅니다. (아무것도 지우지 않음)
--         맨 아래 「⟨모두⟩」 줄의 개수를 덩이 8에 넣습니다.
--         그 줄의 「가장 늦게 낸 때」가 연수 뒤라면 진짜 학생 답이 섞였을 수 있습니다. 그때는 지우지 말고 멈춥니다.
select case when grouping(content) = 1 then '⟨모두⟩' else content end as 콘텐츠,
       count(*) as 개수,
       min(created_at) as 가장_먼저_낸_때,
       max(created_at) as 가장_늦게_낸_때
from public.submissions
group by rollup(content)
order by grouping(content), content;


-- 덩이 8 · 지우기: 덩이 7 맨 아래 「⟨모두⟩」 줄의 개수를 아래 「3」 자리에 넣고 실행합니다.
--         세어 본 개수와 지금 개수가 다르면(그사이 누가 냈으면) 지우지 않고 멈춥니다.
do $$
declare
  expected int := 3;   -- ← 덩이 7에서 본 개수
  now_count int;
begin
  select count(*) into now_count from public.submissions;
  if now_count <> expected then
    raise exception '지금 %개라서, 예상한 %개와 달라 지우지 않았어요', now_count, expected;
  end if;
  delete from public.submissions where true;
end $$;


-- 덩이 9 · 다시 세기: 0이 나오면 끝입니다.
select count(*) as 남은_개수
from public.submissions;
