"use client";
// 「아직 연결 전」 표시 — site.config.js에 Supabase 주소와 공개 키가 들어가면 사라집니다.
import { getConnectionState } from "@/lib/supabase";

const MESSAGES = {
  "not-connected": "아직 연결 전 — 제출을 받으려면 Supabase를 이어야 해요(site.config.js).",
  "secret-key": "설정 파일에 비밀 키(sb_secret_…)가 들어 있어요. 지우고 공개 키(sb_publishable_…)를 넣어 주세요.",
  "bad-url": "Supabase 주소 꼴이 달라요. https://….supabase.co 꼴의 Project URL을 넣어 주세요.",
};

export default function ConnectionNotice({ compact = false }) {
  const state = getConnectionState();
  if (state === "ready") return null;
  const danger = state !== "not-connected";
  return (
    <p className={`notice${danger ? " notice-danger" : ""}${compact ? " notice-compact" : ""}`} role="status">
      {MESSAGES[state]}
    </p>
  );
}
