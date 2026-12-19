"use client";
// 교사 화면 — 「채점 결과 올리기」(예비 길 ②). 앱 안 AI 채점을 Vercel에서도 내 컴퓨터에서 켠 사이트에서도 쓸 수 없을 때,
// 내 컴퓨터에서 채점 프로그램(채점/grade.mjs)으로 만든 결과 CSV를 채점 표에 「초안」으로 올립니다.
// 확정한 줄은 덮지 않고, 제출의 답과 다른 줄은 건너뜁니다(견본 SQL ④의 grade_upload가 지킴).
import { useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { readCsvFile } from "@/lib/csv";

const CHUNK = 500;

export default function GradeUploadBox({ onUploaded }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);

  async function handleFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setMessage("");
    setOk(false);
    try {
      const rows = await readCsvFile(file);
      const header = (rows[0] || []).map((h) => h.trim());
      const col = (...names) => header.findIndex((h) => names.includes(h));
      const idx = {
        id: col("제출번호", "id", "submission_id"),
        answer: col("답", "answer"),
        score: col("점수", "ai_score"),
        feedback: col("피드백", "ai_feedback"),
        alt: col("다른 후보", "alt_score"),
        model: col("모델", "model"),
      };
      if (idx.id < 0 || idx.answer < 0 || idx.score < 0) {
        throw new Error("결과 파일에 「제출번호」 · 「답」 · 「점수」 칸이 있어야 해요. 채점 프로그램이 만든 「결과-…csv」를 골라 주세요.");
      }
      const items = rows
        .slice(1)
        .filter((r) => (r[idx.score] || "").trim() !== "")
        .map((r) => ({
          submission_id: (r[idx.id] || "").trim(),
          answer: r[idx.answer] ?? "",
          ai_score: (r[idx.score] || "").trim(),
          ai_feedback: idx.feedback >= 0 ? r[idx.feedback] : "",
          alt_score: idx.alt >= 0 ? (r[idx.alt] || "").trim() : "",
          model: idx.model >= 0 ? r[idx.model] : "",
        }));
      if (items.length === 0) throw new Error("점수가 든 줄이 없어요.");
      const sum = { written: 0, kept_confirmed: 0, mismatched: 0, skipped: 0 };
      for (let i = 0; i < items.length; i += CHUNK) {
        const { data, error } = await getSupabase().rpc("grade_upload", { items: items.slice(i, i + CHUNK) });
        if (error) throw new Error(`올리지 못했어요: ${error.message}`);
        for (const k of Object.keys(sum)) sum[k] += data?.[k] || 0;
      }
      const parts = [`✓ ${sum.written}개 올림`];
      if (sum.kept_confirmed) parts.push(`확정이라 그대로 ${sum.kept_confirmed}개`);
      if (sum.mismatched) parts.push(`답이 달라 건너뜀 ${sum.mismatched}개(다른 답안 파일의 결과)`);
      if (sum.skipped) parts.push(`그 밖에 건너뜀 ${sum.skipped}개`);
      setOk(true);
      setMessage(parts.join(" · "));
      onUploaded();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="panel">
      <summary>채점 결과 올리기 — 내 컴퓨터에서 채점했을 때</summary>
      <p className="muted small">
        앱 안 AI 채점을 쓸 수 없을 때, 채점 프로그램(채점/grade.mjs)이 만든 「결과-…csv」를 고르면 초안으로 올라갑니다. 확정한
        답은 그대로 둡니다.
      </p>
      <input type="file" accept=".csv,text/csv" onChange={handleFile} disabled={busy} />
      {busy && <p className="small">올리는 중…</p>}
      {message && <p className={`small ${ok ? "ok" : "error"}`}>{message}</p>}
    </details>
  );
}
