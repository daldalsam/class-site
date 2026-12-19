"use client";
// 교사 화면 — 구글 로그인 → (관리자면) 답안 목록 · 채점 기준 · AI 채점 · 확정 → CSV 내려받기
// 구글 로그인을 쓸 수 없으면 「메일로 받은 숫자로 로그인」(components/EmailCodeLogin.jsx)으로 들어옵니다.
// 채점(견본 SQL ④가 있을 때): 채점 기준(components/RubricBox.jsx) → 「AI 채점」(components/AiGradeBox.jsx → 서버 함수
// app/api/grade/route.js) → 줄마다 확정 · 고치기(components/GradeCell.jsx). 예비 길: 「채점 결과 올리기」(components/GradeUploadBox.jsx).
// 내려받는 CSV에는 확정한 점수 · 피드백만 들어갑니다.
// 누가 관리자인지는 DB(견본 SQL ②의 관리자 명단)가 정합니다. 이 파일에는 메일을 넣지 않습니다.
// 답안을 지우는 버튼은 두지 않습니다. 지울 때는 sql/세어-보고-지우기.sql 꼴로 SQL 편집기에서 합니다.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getSupabase, getConnectionState } from "@/lib/supabase";
import ConnectionNotice from "@/components/ConnectionNotice";
import EmailCodeLogin from "@/components/EmailCodeLogin";
import RubricBox from "@/components/RubricBox";
import AiGradeBox from "@/components/AiGradeBox";
import GradeUploadBox from "@/components/GradeUploadBox";
import GradeCell from "@/components/GradeCell";
import { toCsv, downloadCsv, formatKst, safeFileName } from "@/lib/csv";
import { isStudentEmail, accountName } from "@/lib/student";

// 한 번에 읽는 답안 수. Supabase는 한 번에 1000줄까지만 돌려줍니다.
const ROW_LIMIT = 1000;
// 채점 줄은 화면에 보이는 답안의 제출번호로 나눠 읽습니다(한 번에 200개씩 — 주소가 너무 길어지지 않게).
const GRADE_CHUNK = 200;

function missingTable(error) {
  return ["42P01", "PGRST205"].includes(error?.code) || /does not exist|schema cache/i.test(error?.message || "");
}

// 주소창의 로그인 흔적(?code=…)을 지웁니다.
function cleanUrl() {
  const url = new URL(window.location.href);
  if (url.searchParams.has("code") || url.searchParams.has("error") || url.hash) {
    window.history.replaceState(null, "", url.pathname);
  }
}

export default function TeacherPage() {
  const connected = getConnectionState() === "ready";
  // loading | signed-out | checking | not-admin | no-admin-sql | ready | error
  const [phase, setPhase] = useState(connected ? "loading" : "not-connected");
  const [email, setEmail] = useState("");
  const [rows, setRows] = useState([]);
  const [capped, setCapped] = useState(false); // 답안이 1000개를 넘어 최근 1000개만 읽었나
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // 채점(견본 SQL ④): unknown | missing | ready
  const [gradeSql, setGradeSql] = useState("unknown");
  const [grades, setGrades] = useState({});
  const [rubrics, setRubrics] = useState({});
  const userId = useRef(null);
  const firstLoad = useRef(true);
  const rowIds = useRef([]); // 지금 읽어 둔 답안의 제출번호(채점 줄을 이 번호로만 읽음)

  async function loadGrading() {
    const supabase = getSupabase();
    const ids = rowIds.current;
    const chunks = [];
    for (let i = 0; i < ids.length; i += GRADE_CHUNK) chunks.push(ids.slice(i, i + GRADE_CHUNK));
    const [r, ...gs] = await Promise.all([
      supabase.from("rubrics").select("*"),
      ...chunks.map((part) => supabase.from("grades").select("*").in("submission_id", part)),
    ]);
    const error = r.error || gs.find((g) => g.error)?.error;
    if (error) {
      if (missingTable(error)) setGradeSql("missing");
      else setMessage(`채점을 읽지 못했어요: ${error.message}`);
      return;
    }
    setGrades(Object.fromEntries(gs.flatMap((g) => g.data || []).map((x) => [x.submission_id, x])));
    setRubrics(Object.fromEntries((r.data || []).map((x) => [x.content, x])));
    setGradeSql("ready");
  }

  // 줄 하나만 다시 읽습니다(확정 · 확정 풀기 뒤).
  async function reloadGrade(id) {
    const { data } = await getSupabase().from("grades").select("*").eq("submission_id", id).maybeSingle();
    setGrades((old) => {
      const next = { ...old };
      if (data) next[id] = data;
      else delete next[id];
      return next;
    });
  }

  async function loadRows() {
    const supabase = getSupabase();
    setBusy(true);
    const { data, error } = await supabase
      .from("submissions")
      .select("id, student, answer, content, created_at")
      .order("created_at", { ascending: false })
      .limit(ROW_LIMIT);
    setBusy(false);
    if (error) {
      setPhase("error");
      setMessage(`답안을 읽지 못했어요: ${error.message}`);
      return;
    }
    const list = data || [];
    rowIds.current = list.map((r) => r.id);
    setRows(list);
    setCapped(list.length >= ROW_LIMIT);
    // 처음 열 때 콘텐츠가 하나뿐이면 그것을 골라 둡니다(채점 기준 · AI 채점이 바로 보이게).
    if (firstLoad.current) {
      firstLoad.current = false;
      const names = [...new Set(list.map((r) => r.content))];
      if (names.length === 1) setFilter(names[0]);
    }
    await loadGrading();
    setPhase("ready");
  }

  async function handleSession(session) {
    const supabase = getSupabase();
    if (!session) {
      userId.current = null;
      setPhase("signed-out");
      return;
    }
    cleanUrl();
    if (userId.current === session.user.id) return; // 같은 사람이면 다시 하지 않음
    userId.current = session.user.id;
    setEmail(session.user.email || "");
    setPhase("checking");
    const { data, error } = await supabase.rpc("is_admin");
    if (error) {
      if (error.code === "PGRST202" || /could not find the function/i.test(error.message)) {
        setPhase("no-admin-sql");
      } else {
        setPhase("error");
        setMessage(`관리자인지 확인하지 못했어요: ${error.message}`);
      }
      return;
    }
    if (!data) {
      setPhase("not-admin");
      return;
    }
    await loadRows();
  }

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    // 구글에서 돌아올 때 오류가 붙어 왔으면 보여 줍니다.
    const params = new URLSearchParams(window.location.search + window.location.hash.replace(/^#/, "&"));
    const loginError = params.get("error_description") || params.get("error");
    if (loginError) setMessage(`로그인하지 못했어요: ${loginError}`);

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT") {
        // Supabase 안내대로, 이 안에서 바로 DB를 부르지 않고 한 박자 뒤에 합니다.
        setTimeout(() => handleSession(session), 0);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function signIn() {
    setMessage("");
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/teacher` },
    });
    if (error) setMessage(`로그인을 시작하지 못했어요: ${error.message}`);
  }

  async function signOut() {
    await getSupabase().auth.signOut();
    setRows([]);
    rowIds.current = [];
    setCapped(false);
    setGrades({});
    setRubrics({});
    setEmail("");
  }

  const contentNames = useMemo(
    () => [...new Set([...rows.map((r) => r.content), ...Object.keys(rubrics)])].sort(),
    [rows, rubrics]
  );
  const shown = filter ? rows.filter((r) => r.content === filter) : rows;
  const rubric = filter ? rubrics[filter] : null;
  const grading = gradeSql === "ready";

  // AI 채점할 답: 아직 채점하지 않았거나, 채점 기준을 고치기 전에 채점한 초안. 확정한 답은 빼고, 오래된 것부터.
  const pending = useMemo(() => {
    if (!rubric) return [];
    const changedAt = new Date(rubric.updated_at).getTime();
    return shown
      .filter((r) => {
        const g = grades[r.id];
        if (!g) return true;
        if (g.status === "확정") return false;
        return !g.graded_at || new Date(g.graded_at).getTime() < changedAt;
      })
      .sort((a, b) => a.id - b.id);
  }, [shown, grades, rubric]);

  function handleDownload() {
    // 점수 · 피드백은 확정한 것만 넣습니다(AI 초안은 넣지 않음).
    const header = ["제출번호", "학생", "콘텐츠", "답", "낸때", ...(grading ? ["점수", "만점", "피드백"] : [])];
    const body = shown.map((r) => {
      const base = [r.id, r.student, r.content, r.answer, formatKst(r.created_at)];
      if (!grading) return base;
      const g = grades[r.id];
      const ok = g?.status === "확정";
      return [...base, ok ? g.final_score : "", ok ? rubrics[r.content]?.max_score ?? "" : "", ok ? g.final_feedback || "" : ""];
    });
    const today = formatKst(new Date().toISOString()).slice(0, 10);
    const name = filter ? `답안-${safeFileName(filter)}-${today}.csv` : `답안-${today}.csv`;
    downloadCsv(name, toCsv(header, body));
  }

  return (
    <article>
      <h1>교사 화면</h1>
      <p className="muted">
        선생님만 쓰는 곳이에요. 학생은 「학생 로그인」으로 들어오거나 로그인 없이 내요. <Link href="/">← 처음으로</Link>
      </p>

      {phase === "not-connected" && <ConnectionNotice />}

      {phase === "loading" && <p>확인하는 중…</p>}

      {phase === "signed-out" && (
        <>
          <button onClick={signIn}>구글 계정으로 로그인</button>
          <EmailCodeLogin />
        </>
      )}

      {phase === "checking" && <p>관리자인지 확인하는 중…</p>}

      {phase === "no-admin-sql" && (
        <p className="notice">
          관리자 명단이 아직 없어요. Supabase SQL 편집기에서 견본 SQL ②(sql/2-관리자만-읽기.sql)를 실행해 주세요.
        </p>
      )}

      {phase === "not-admin" &&
        (isStudentEmail(email) ? (
          <p className="notice">
            학생 계정(<b>{accountName(email)}</b>)으로 로그인돼 있어요. 아래 「로그아웃」을 누른 뒤 선생님 계정으로 로그인해 주세요.
          </p>
        ) : (
          <p className="notice">
            선생님(관리자) 계정이 아니에요. 지금 로그인한 메일: <b>{email}</b>
            <br />
            견본 SQL ②에 넣은 관리자 메일과 같은지, 구글이나 메일 숫자로 로그인했는지 확인해 주세요.
          </p>
        ))}

      {phase === "ready" && (
        <>
          <div className="row">
            <label className="row">
              콘텐츠
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">모두</option>
                {contentNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <span>{shown.length}개</span>
            <button className="secondary" onClick={loadRows} disabled={busy}>
              {busy ? "불러오는 중…" : "새로 고침"}
            </button>
            <button onClick={handleDownload} disabled={shown.length === 0}>
              CSV 내려받기
            </button>
          </div>
          {capped && (
            <p className="notice">
              답안이 많아 최근 {ROW_LIMIT}개만 보여요(CSV · AI 채점도 이 {ROW_LIMIT}개만). 더 옛 답은 Supabase 대시보드 → Table
              Editor → submissions에서 봐요. 연습한 답을 지우면(sql/세어-보고-지우기.sql) 줄어요.
            </p>
          )}
          {grading && <p className="muted small">내려받는 CSV에는 확정한 점수 · 피드백만 들어가요.</p>}

          {gradeSql === "missing" && (
            <p className="notice">
              채점 기준 · AI 채점 · 확정을 쓰려면 Supabase SQL 편집기에서 견본 SQL ④(sql/4-채점-표.sql)를 실행해 주세요.
            </p>
          )}
          {grading &&
            (filter ? (
              <>
                <RubricBox content={filter} rubric={rubric} onSaved={loadGrading} />
                <AiGradeBox pending={pending} ready={Boolean(rubric)} onGraded={loadGrading} />
              </>
            ) : (
              <p className="muted small">위에서 콘텐츠를 고르면 채점 기준과 AI 채점이 나와요.</p>
            ))}
          {grading && <GradeUploadBox onUploaded={loadGrading} />}

          {shown.length === 0 ? (
            <p className="muted">아직 들어온 답이 없어요.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>낸 때</th>
                  <th>콘텐츠</th>
                  <th>학생</th>
                  <th>답</th>
                  {grading && <th>점수</th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td>{formatKst(r.created_at)}</td>
                    <td>{r.content}</td>
                    <td>{r.student}</td>
                    <td className="answer-cell">{r.answer}</td>
                    {grading && (
                      <td>
                        <GradeCell
                          submissionId={r.id}
                          grade={grades[r.id]}
                          maxScore={rubrics[r.content]?.max_score}
                          onChanged={reloadGrade}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {message && <p className="error">{message}</p>}

      {email && phase !== "signed-out" && (
        <p className="muted">
          로그인됨: {email}{" "}
          <button className="secondary" onClick={signOut}>
            로그아웃
          </button>
        </p>
      )}
    </article>
  );
}
