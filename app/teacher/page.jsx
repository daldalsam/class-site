"use client";
// 교사 화면 — 구글 로그인 → (관리자면) 답안 목록 → CSV 내려받기
// 구글 로그인을 쓸 수 없으면 「메일로 받은 숫자로 로그인」(components/EmailCodeLogin.jsx)으로 들어옵니다.
// 누가 관리자인지는 DB(견본 SQL ②의 관리자 명단)가 정합니다. 이 파일에는 메일을 넣지 않습니다.
// 답안을 지우는 버튼은 두지 않습니다. 지울 때는 sql/세어-보고-지우기.sql 꼴로 SQL 편집기에서 합니다.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getSupabase, getConnectionState } from "@/lib/supabase";
import ConnectionNotice from "@/components/ConnectionNotice";
import EmailCodeLogin from "@/components/EmailCodeLogin";
import { toCsv, downloadCsv, formatKst, safeFileName } from "@/lib/csv";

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
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const userId = useRef(null);

  async function loadRows() {
    const supabase = getSupabase();
    setBusy(true);
    const { data, error } = await supabase
      .from("submissions")
      .select("id, student, answer, content, created_at")
      .order("created_at", { ascending: false })
      .limit(1000);
    setBusy(false);
    if (error) {
      setPhase("error");
      setMessage(`답안을 읽지 못했어요: ${error.message}`);
      return;
    }
    setRows(data || []);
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
    setEmail("");
  }

  const contentNames = useMemo(
    () => [...new Set(rows.map((r) => r.content))].sort(),
    [rows]
  );
  const shown = filter ? rows.filter((r) => r.content === filter) : rows;

  function handleDownload() {
    const header = ["제출번호", "학생", "콘텐츠", "답", "낸때"];
    const body = shown.map((r) => [r.id, r.student, r.content, r.answer, formatKst(r.created_at)]);
    const today = formatKst(new Date().toISOString()).slice(0, 10);
    const name = filter ? `답안-${safeFileName(filter)}-${today}.csv` : `답안-${today}.csv`;
    downloadCsv(name, toCsv(header, body));
  }

  return (
    <article>
      <h1>교사 화면</h1>
      <p className="muted">
        선생님만 쓰는 곳이에요. 학생은 로그인하지 않아요. <Link href="/">← 처음으로</Link>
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

      {phase === "not-admin" && (
        <p className="notice">
          선생님(관리자) 계정이 아니에요. 지금 로그인한 메일: <b>{email}</b>
          <br />
          견본 SQL ②에 넣은 관리자 메일과 같은지 확인해 주세요.
        </p>
      )}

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
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td>{formatKst(r.created_at)}</td>
                    <td>{r.content}</td>
                    <td>{r.student}</td>
                    <td className="answer-cell">{r.answer}</td>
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
