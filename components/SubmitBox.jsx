"use client";
// 학생 제출 칸 — 어느 페이지에든 한 줄로 붙입니다.
//   <SubmitBox content="콘텐츠 이름" />
// 모든 제출은 Supabase의 submissions 표 하나에 들어가고, content 칸(콘텐츠 이름)으로 나뉩니다.
// 학생은 로그인하지 않습니다. 이름은 받지 않고 번호나 별명만 받습니다.
import { useState } from "react";
import siteConfig from "@/site.config";
import { getConnectionState, getSupabase } from "@/lib/supabase";
import ConnectionNotice from "./ConnectionNotice";

const MAX_STUDENT = 20;
const MAX_ANSWER = 2000;

// Supabase 오류를 쉬운 말로 바꿉니다.
function friendlyError(error) {
  const code = error?.code || "";
  const text = `${error?.message || ""} ${error?.details || ""}`;
  if (code === "42501" || /row-level security|permission denied/i.test(text)) {
    return "제출이 막혀 있어요. 선생님께 여쭤보세요. (선생님: 견본 SQL ①을 실행했는지, ③으로 닫지 않았는지 확인해 주세요)";
  }
  if (code === "42P01" || code === "PGRST205" || /does not exist|schema cache/i.test(text)) {
    return "제출 표가 아직 없어요. (선생님: 견본 SQL ①을 실행했는지 확인해 주세요)";
  }
  if (code === "23514") return "비어 있거나 너무 긴 칸이 있어요.";
  if (/api key|apikey|jwt|401/i.test(text)) {
    return "연결 키가 맞지 않아요. (선생님: site.config.js의 공개 키를 확인해 주세요)";
  }
  if (/fetch|network|load failed/i.test(text)) return "인터넷 연결을 확인하고 다시 눌러 주세요.";
  return "제출하지 못했어요. 잠시 뒤 다시 눌러 주세요.";
}

export default function SubmitBox({ content, label = "내 답" }) {
  const [student, setStudent] = useState("");
  const [answer, setAnswer] = useState("");
  const [status, setStatus] = useState("idle"); // idle | sending | done | error
  const [message, setMessage] = useState("");

  const connected = getConnectionState() === "ready";
  const open = siteConfig.acceptSubmissions;
  const disabled = !connected || !open || status === "sending";

  async function handleSubmit(event) {
    event.preventDefault();
    const s = student.trim();
    const a = answer.trim();
    if (!s || !a) {
      setStatus("error");
      setMessage("번호(또는 별명)와 답을 모두 써 주세요.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    setStatus("sending");
    setMessage("");
    const { error } = await supabase
      .from("submissions")
      .insert({ student: s, answer: a, content });
    if (error) {
      setStatus("error");
      setMessage(friendlyError(error));
      return;
    }
    setStatus("done");
    setMessage("제출했어요 ✓");
    setAnswer("");
  }

  return (
    <form className="submit-box" onSubmit={handleSubmit}>
      <label className="field">
        <span>번호 또는 별명 <small>(이름은 쓰지 않아요)</small></span>
        <input
          value={student}
          onChange={(e) => setStudent(e.target.value)}
          maxLength={MAX_STUDENT}
          placeholder="예: 7번"
          autoComplete="off"
        />
      </label>
      <label className="field">
        <span>{label}</span>
        <textarea
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          maxLength={MAX_ANSWER}
          rows={4}
        />
      </label>
      {!open && <p className="notice">지금은 받지 않아요.</p>}
      {open && !connected && <ConnectionNotice />}
      <div className="row">
        <button type="submit" disabled={disabled}>
          {status === "sending" ? "보내는 중…" : "제출"}
        </button>
        {message && (
          <span className={status === "done" ? "ok" : "error"} role="status">
            {message}
          </span>
        )}
      </div>
    </form>
  );
}
