"use client";
// 학생 로그인 — 선생님이 만들어 준 학생 계정(아이디 · 비밀번호)으로 들어옵니다.
// 로그인하면 내가 낸 답과, 선생님이 「학생에게 보이기」를 켠 확정 점수 · 피드백이 보입니다.
// 계정은 Supabase 대시보드에서 선생님이 만듭니다(Authentication → Users → Add user, 「Auto Confirm User」 켬).
// 로그인 없이 내는 칸(번호 · 별명)은 그대로 있습니다(site.config.js의 anonymousSubmissions).
import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase, getConnectionState } from "@/lib/supabase";
import { useSession } from "@/lib/useSession";
import { idToEmail, accountName, loginErrorText } from "@/lib/student";
import { formatKst } from "@/lib/csv";
import ConnectionNotice from "@/components/ConnectionNotice";

// 로그인한 뒤 돌아갈 곳(?next=/content/…) — 이 사이트 안의 주소만.
// 「/」로 시작하고 영어 · 숫자 · / _ - 만 받습니다. 「//」로 시작하는 주소는 다른 사이트로 가는 꼴이라 받지 않습니다.
// 점(.) · 따옴표 · ? · # 이 든 주소도 받지 않습니다(이 사이트의 주소에는 없음).
function nextPath() {
  const next = new URLSearchParams(window.location.search).get("next") || "";
  return /^\/(?!\/)[a-z0-9/_-]*$/i.test(next) ? next : "";
}

function LoginForm() {
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function handleLogin(event) {
    event.preventDefault();
    setMessage("");
    const email = idToEmail(id);
    if (!email) {
      setMessage("아이디는 영어 소문자와 숫자로 써 주세요. 예: student1");
      return;
    }
    if (!password) {
      setMessage("비밀번호를 써 주세요.");
      return;
    }
    setBusy(true);
    const { error } = await getSupabase().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setMessage(loginErrorText(error));
  }

  return (
    <form className="submit-box" onSubmit={handleLogin}>
      <p className="muted">선생님이 알려 준 아이디와 비밀번호를 넣어요.</p>
      <label className="field">
        <span>아이디</span>
        <input
          value={id}
          onChange={(e) => setId(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={30}
          placeholder="예: student1"
        />
      </label>
      <label className="field">
        <span>비밀번호</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      </label>
      <div className="row">
        <button type="submit" disabled={busy}>
          {busy ? "확인하는 중…" : "로그인"}
        </button>
        {message && <span className="error" role="status">{message}</span>}
      </div>
    </form>
  );
}

function MyAnswers({ session }) {
  const [rows, setRows] = useState(null);
  const [grades, setGrades] = useState({});
  const [message, setMessage] = useState("");

  useEffect(() => {
    const supabase = getSupabase();
    let alive = true;
    (async () => {
      const { data, error } = await supabase
        .from("submissions")
        .select("id, content, answer, created_at")
        .eq("user_id", session.user.id)
        .order("created_at", { ascending: false })
        .limit(200);
      if (!alive) return;
      if (error) {
        setRows([]);
        setMessage(
          /user_id|does not exist|schema cache/i.test(error.message)
            ? "아직 내 답을 볼 수 없어요. (선생님: 견본 SQL ①②를 다시 실행해 주세요. ③ · ⑤로 제출을 닫아 두었으면 그 뒤에 ③ · ⑤도 다시)"
            : `내 답을 읽지 못했어요: ${error.message}`
        );
        return;
      }
      setRows(data || []);
      // 확정 점수(선생님이 보이기를 켠 것만). 채점 표(견본 SQL ④)가 없으면 조용히 넘어갑니다.
      const g = await supabase.rpc("my_grades");
      if (alive && !g.error) setGrades(Object.fromEntries((g.data || []).map((x) => [x.submission_id, x])));
    })();
    return () => {
      alive = false;
    };
  }, [session.user.id]);

  if (rows === null) return <p>불러오는 중…</p>;
  if (message) return <p className="notice">{message}</p>;
  if (rows.length === 0) return <p className="muted">아직 로그인하고 낸 답이 없어요.</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>낸 때</th>
          <th>콘텐츠</th>
          <th>내 답</th>
          <th>점수 · 피드백</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const g = grades[r.id];
          return (
            <tr key={r.id}>
              <td>{formatKst(r.created_at)}</td>
              <td>{r.content}</td>
              <td className="answer-cell">{r.answer}</td>
              <td className="answer-cell">
                {g ? (
                  <>
                    <b>
                      {g.score} / {g.max_score}점
                    </b>
                    {g.feedback && <div>{g.feedback}</div>}
                  </>
                ) : (
                  <span className="muted">아직</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function StudentPage() {
  const connected = getConnectionState() === "ready";
  const session = useSession();
  const [back, setBack] = useState("");

  useEffect(() => setBack(nextPath()), []);

  return (
    <article>
      <h1>학생 로그인</h1>
      {!connected && <ConnectionNotice />}
      {connected && session === undefined && <p>확인하는 중…</p>}
      {connected && session === null && <LoginForm />}
      {connected && session && (
        <>
          <p className="row">
            <span>
              <b>{accountName(session.user.email)}</b>(으)로 로그인했어요.
            </span>
            <button className="secondary" onClick={() => getSupabase().auth.signOut()}>
              로그아웃
            </button>
            {back && <Link href={back}>← 하던 곳으로</Link>}
          </p>
          <h2>내가 낸 답</h2>
          <MyAnswers session={session} />
        </>
      )}
    </article>
  );
}
