// Supabase에 잇는 곳 — 주소와 키는 site.config.js에서 읽습니다. 보통은 고치지 않습니다.
import { createClient } from "@supabase/supabase-js";
import siteConfig from "@/site.config";

// 비밀 키인지 살핍니다. 비밀 키는 브라우저에 두면 안 되므로, 들어 있으면 쓰지 않습니다.
function isSecretKey(key) {
  if (key.startsWith("sb_secret_")) return true;
  // 옛 꼴의 키(eyJ…로 시작)는 안에 적힌 역할을 봅니다.
  if (key.startsWith("eyJ")) {
    try {
      const part = key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
      return payload.role === "service_role";
    } catch {
      return false;
    }
  }
  return false;
}

// 지금 연결 상태
//   "ready"         연결됨
//   "not-connected" 주소나 키가 비어 있음 → 「아직 연결 전」
//   "secret-key"    비밀 키가 들어 있음 → 쓰지 않음
//   "bad-url"       주소 꼴이 다름(대시보드 주소를 넣었을 때 등)
export function getConnectionState() {
  const url = (siteConfig.supabaseUrl || "").trim();
  const key = (siteConfig.supabasePublishableKey || "").trim();
  if (!url || !key) return "not-connected";
  if (isSecretKey(key)) return "secret-key";
  if (!/^https:\/\/[^/]+$/.test(url.replace(/\/+$/, "")) || url.includes("supabase.com/dashboard")) {
    return "bad-url";
  }
  return "ready";
}

let client = null;

// 연결돼 있으면 Supabase를 돌려주고, 아니면 null을 돌려줍니다.
export function getSupabase() {
  if (getConnectionState() !== "ready") return null;
  if (!client) {
    client = createClient(
      siteConfig.supabaseUrl.trim().replace(/\/+$/, ""),
      siteConfig.supabasePublishableKey.trim(),
      { auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true } }
    );
  }
  return client;
}
