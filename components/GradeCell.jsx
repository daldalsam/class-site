"use client";
// 교사 화면 — 답 하나의 점수 칸. AI 초안을 보고 확정하거나 고칩니다.
//   초안: [2점 확정]  두 점수 사이에서 갈렸으면 다른 후보 [3점]이 연하게 — 누르면 그 점수로 확정
//   [고치기]: 점수 · 피드백을 고쳐 확정(AI 점수와 다르면 「고침」 기록이 남음)
//   확정: [확정 풀기]로 초안으로 되돌림
// 확정은 견본 SQL ④의 grade_confirm · grade_unconfirm으로만 합니다(DB가 관리자인지 다시 확인).
import { useState } from "react";
import { getSupabase } from "@/lib/supabase";

export default function GradeCell({ submissionId, grade, maxScore, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const confirmed = grade?.status === "확정";

  async function confirm(value, text = null) {
    setBusy(true);
    setMessage("");
    const { error } = await getSupabase().rpc("grade_confirm", {
      p_submission_id: submissionId,
      p_score: Number(value),
      p_feedback: text,
    });
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setEditing(false);
    onChanged(submissionId);
  }

  async function unconfirm() {
    setBusy(true);
    setMessage("");
    const { error } = await getSupabase().rpc("grade_unconfirm", { p_submission_id: submissionId });
    setBusy(false);
    if (error) setMessage(error.message);
    else onChanged(submissionId);
  }

  function startEdit() {
    setScore(String(confirmed ? grade.final_score : grade?.ai_score ?? ""));
    setFeedback((confirmed ? grade.final_feedback : grade?.ai_feedback) || "");
    setMessage("");
    setEditing(true);
  }

  if (editing) {
    const n = Number(score);
    const valid = score !== "" && Number.isInteger(n) && n >= 0 && (!maxScore || n <= maxScore);
    return (
      <div className="grade-edit">
        <label className="row small">
          점수
          <input
            type="number"
            min={0}
            max={maxScore || undefined}
            value={score}
            onChange={(e) => setScore(e.target.value)}
            style={{ width: "4.5em" }}
          />
          {maxScore ? `/ ${maxScore}` : ""}
        </label>
        <textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={3} maxLength={2000} placeholder="피드백(비우면 AI 피드백)" />
        <div className="row">
          <button className="small-button" disabled={busy || !valid} onClick={() => confirm(n, feedback.trim() || null)}>
            확정
          </button>
          <button className="secondary small-button" disabled={busy} onClick={() => setEditing(false)}>
            취소
          </button>
        </div>
        {message && <p className="error small">{message}</p>}
      </div>
    );
  }

  return (
    <div className="grade-cell">
      {!grade && <span className="muted small">아직</span>}

      {grade && !confirmed && grade.ai_score != null && (
        <div className="row">
          <button className="small-button" disabled={busy} onClick={() => confirm(grade.ai_score)} title="AI 점수로 확정">
            {grade.ai_score}점 확정
          </button>
          {grade.alt_score != null && (
            <button
              className="secondary small-button alt"
              disabled={busy}
              onClick={() => confirm(grade.alt_score)}
              title="AI가 두 점수 사이에서 갈렸어요. 누르면 이 점수로 확정"
            >
              {grade.alt_score}점?
            </button>
          )}
        </div>
      )}

      {confirmed && (
        <p className="small">
          <b className="ok">✓ {grade.final_score}점 확정</b>
          {grade.edited && <span className="muted"> (고침 — AI {grade.ai_score}점)</span>}
        </p>
      )}

      {grade && (confirmed ? grade.final_feedback : grade.ai_feedback) && (
        <p className={`small answer-cell${confirmed ? "" : " muted"}`}>{confirmed ? grade.final_feedback : grade.ai_feedback}</p>
      )}

      <div className="row">
        <button className="secondary small-button" disabled={busy} onClick={startEdit}>
          {grade ? "고치기" : "직접 매기기"}
        </button>
        {confirmed && (
          <button className="secondary small-button" disabled={busy} onClick={unconfirm}>
            확정 풀기
          </button>
        )}
      </div>
      {message && <p className="error small">{message}</p>}
    </div>
  );
}
