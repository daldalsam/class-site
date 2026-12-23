"use client";
// 교사 화면 — 「AI 채점」 버튼. 채점할 답을 하나씩 서버 함수(app/api/grade/route.js)에 보내 「초안」을 받습니다.
// - 한 번 누를 때 30개까지. 남으면 한 번 더 누릅니다(크레딧을 한꺼번에 쓰지 않게).
// - 이미 채점한 답은 다시 보내지 않습니다. 확정한 답도 보내지 않습니다. 채점 기준을 고친 뒤에는 초안을 다시 채점합니다.
// - 한꺼번에 셋씩 부릅니다(전북AI 한도: 60초에 300건).
import { useRef, useState } from "react";
import { callGradeApi, STOP_CODES } from "@/lib/gradeApi";

export const PER_RUN = 30;
const CONCURRENCY = 3;

export default function AiGradeBox({ pending, ready, onGraded }) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null); // { done, failed, total }
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [check, setCheck] = useState(null);
  const stopRef = useRef(false);

  async function checkConnection() {
    setCheck({ text: "확인하는 중…" });
    const r = await callGradeApi("GET");
    if (r.ok) {
      setCheck({
        ok: true,
        text: `✓ 전북AI에 닿았어요 · 남은 크레딧 ${r.credits ?? "(읽지 못함)"} · 모델 ${r.model}${r.modelHow ? `(${r.modelHow})` : ""} · 서버 지역 ${r.region}`,
        credits: r.credits,
      });
    } else {
      setCheck({ ok: false, text: `${r.message || r.note || "확인하지 못했어요."}${r.region ? ` (서버 지역 ${r.region})` : ""}` });
    }
    return r;
  }

  async function run() {
    const todo = pending.slice(0, PER_RUN);
    if (todo.length === 0) return;
    setRunning(true);
    setError("");
    setResult("");
    stopRef.current = false;
    const before = await callGradeApi("GET");
    if (!before.ok) {
      setRunning(false);
      setError(before.message || before.note || "전북AI에 닿지 못했어요.");
      return;
    }
    const started = Date.now();
    const queue = [...todo];
    let done = 0;
    let failed = 0;
    let kept = 0;
    let lastFail = "";
    let stopMessage = "";
    let charged = null; // 전북AI가 알려 준 차감 크레딧의 합(billing.deducted_credit — 오는 계정만)
    const models = new Set();
    setProgress({ done, failed, total: todo.length });

    async function worker() {
      while (queue.length && !stopRef.current && !stopMessage) {
        const row = queue.shift();
        const r = await callGradeApi("POST", { submission_id: row.id });
        if (r.ok) {
          done++;
          kept += r.kept_confirmed || 0;
          if (r.model && !r.skipped) models.add(r.model);
          if (typeof r.usage?.credit === "number") charged = (charged || 0) + r.usage.credit;
        } else if (STOP_CODES.includes(r.code)) {
          stopMessage = r.message;
        } else {
          failed++;
          lastFail = `제출번호 ${row.id}: ${r.message}`;
        }
        setProgress({ done, failed, total: todo.length });
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));

    const seconds = Math.round((Date.now() - started) / 1000);
    const after = await callGradeApi("GET");
    const used =
      charged != null
        ? Math.round(charged * 100) / 100
        : before.credits != null && after.credits != null
          ? Math.round((before.credits - after.credits) * 100) / 100
          : null;
    const parts = [`✓ ${done}개 채점 · ${seconds}초`];
    if (models.size) parts.push(`모델 ${[...models].join(", ")}`);
    if (kept) parts.push(`그사이 확정해 그대로 둔 것 ${kept}개`);
    if (failed) parts.push(`못 한 것 ${failed}개(다시 누르면 그것만 다시 해요)`);
    if (after.credits != null) parts.push(`남은 크레딧 ${after.credits}${used != null ? `(이번에 ${used})` : ""}`);
    else if (used != null) parts.push(`이번에 쓴 크레딧 ${used}`);
    if (stopRef.current) parts.push("멈춤");
    setResult(parts.join(" · "));
    if (stopMessage) setError(stopMessage);
    else if (failed) setError(lastFail);
    setRunning(false);
    onGraded();
  }

  return (
    <div className="panel">
      <div className="row">
        <button onClick={run} disabled={!ready || running || pending.length === 0}>
          {running ? "채점하는 중…" : `AI 채점 (${Math.min(pending.length, PER_RUN)}개)`}
        </button>
        {running && (
          <button className="secondary" onClick={() => (stopRef.current = true)}>
            멈추기
          </button>
        )}
        <span className="muted small">
          채점할 답 {pending.length}개{pending.length > PER_RUN ? ` — 한 번에 ${PER_RUN}개씩` : ""}
        </span>
        <button className="secondary" onClick={checkConnection} disabled={running}>
          연결 확인
        </button>
      </div>
      {running && progress && (
        <p className="small">
          {progress.done + progress.failed} / {progress.total}
          {progress.failed ? ` (못 한 것 ${progress.failed})` : ""}
        </p>
      )}
      {result && <p className="ok small">{result}</p>}
      {error && <p className="error small">{error}</p>}
      {check && <p className={`small ${check.ok === false ? "error" : check.ok ? "ok" : ""}`}>{check.text}</p>}
    </div>
  );
}
