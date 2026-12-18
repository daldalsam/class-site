"use client";
// 교사 화면 — 채점 기준(콘텐츠 하나에 하나). DB의 채점 기준 표(견본 SQL ④)에 두고 여기서 고칩니다.
// 관리자만 읽으므로 모범 답을 넣어도 학생에게는 보이지 않습니다. AI 채점 서버 함수가 이 기준을 읽습니다.
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

const TEMPLATE = `- 문제:

## 점수 주는 법

-
- 맞춤법은 점수에 넣지 않습니다.

## 피드백

- 학생에게 직접 말하듯 존댓말로 두 문장 안에
- 잘한 점 하나, 더하면 좋을 점 하나`;

export default function RubricBox({ content, rubric, onSaved }) {
  const [text, setText] = useState("");
  const [maxScore, setMaxScore] = useState(3);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // 콘텐츠를 바꾸거나 저장한 값이 새로 오면 칸을 채웁니다.
  useEffect(() => {
    setText(rubric?.rubric ?? TEMPLATE);
    setMaxScore(rubric?.max_score ?? 3);
  }, [content, rubric?.rubric, rubric?.max_score]);
  useEffect(() => setMessage(""), [content]);

  const changed = !rubric || text.trim() !== rubric.rubric || Number(maxScore) !== rubric.max_score;

  async function save() {
    setBusy(true);
    setMessage("");
    const { error } = await getSupabase().rpc("rubric_save", {
      p_content: content,
      p_rubric: text,
      p_max_score: Number(maxScore),
    });
    setBusy(false);
    if (error) {
      setMessage(`저장하지 못했어요: ${error.message}`);
      return;
    }
    setMessage("저장했어요 ✓");
    onSaved();
  }

  async function toggleShow(show) {
    setBusy(true);
    setMessage("");
    const { error } = await getSupabase().rpc("grade_release", { p_content: content, p_show: show });
    setBusy(false);
    if (error) setMessage(`바꾸지 못했어요: ${error.message}`);
    else onSaved();
  }

  return (
    <details className="panel" open={!rubric}>
      <summary>
        채점 기준 {rubric ? <span className="muted">(만점 {rubric.max_score}점)</span> : <span className="error">— 아직 없어요</span>}
      </summary>
      <p className="muted small">
        이 글이 AI에게 채점 기준으로 갑니다. 모범 답을 넣어도 학생에게는 보이지 않아요. 기준을 고쳐 저장하면, 그 전에
        채점한 초안은 「AI 채점」에서 다시 채점해요(확정한 답은 그대로).
      </p>
      <label className="row">
        만점
        <input
          type="number"
          min={1}
          max={100}
          value={maxScore}
          onChange={(e) => setMaxScore(e.target.value)}
          style={{ width: "5em" }}
        />
        점
      </label>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} maxLength={8000} className="wide" />
      <div className="row">
        <button onClick={save} disabled={busy || !changed || !text.trim()}>
          {busy ? "저장하는 중…" : "채점 기준 저장"}
        </button>
        {rubric && (
          <label className="row small">
            <input
              type="checkbox"
              checked={rubric.show_to_students}
              disabled={busy}
              onChange={(e) => toggleShow(e.target.checked)}
            />
            확정한 점수 · 피드백을 로그인한 학생에게 보이기
          </label>
        )}
        {message && <span className={message.endsWith("✓") ? "ok" : "error"}>{message}</span>}
      </div>
    </details>
  );
}
