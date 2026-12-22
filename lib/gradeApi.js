// 교사 화면 → AI 채점 서버 함수(app/api/grade/route.js)를 부르는 곳.
// 교사의 로그인 토큰을 함께 보내, 서버 함수가 관리자인지 확인하게 합니다. 전북AI 키는 화면에 없습니다.
import { getSupabase } from "@/lib/supabase";

// 이 코드가 오면 더 채점하지 않고 멈춥니다(다시 눌러도 같은 까닭으로 안 되는 것들).
// 여기에 없는 코드(AI_SLOW · SERVER_SLOW · AI_BUSY · AI_FAILED 등)는 그 답만 「못 한 것」으로 두고 다음 답으로 갑니다.
export const STOP_CODES = [
  "NO_LOGIN",
  "NOT_ADMIN",
  "NO_KEY",
  "NOT_CONNECTED",
  "NO_GRADE_SQL",
  "NO_RUBRIC",
  "AI_KEY_BAD",
  "AI_NO_CREDIT",
  "AI_BLOCKED",
  "AI_OFFLINE",
  "NO_SERVER",
  "DB_FAILED",
];

export async function callGradeApi(method, body) {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, code: "NO_LOGIN", message: "교사 화면에서 다시 로그인해 주세요." };
  let res;
  try {
    res = await fetch("/api/grade", {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch {
    return { ok: false, code: "OFFLINE", message: "사이트에 닿지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요(내 컴퓨터에서 켠 사이트면 켜져 있는지도)." };
  }
  try {
    return await res.json();
  } catch {
    // 서버 함수가 아닌 곳이 답했습니다(JSON이 아닌 답). 시간 한도로 끊긴 것(504)은 그 답만 다시 하면 됩니다.
    if (res.status === 504 || res.status === 408) {
      return { ok: false, code: "SERVER_SLOW", message: "채점이 시간 안에 끝나지 못했어요. 잠시 뒤 다시 눌러 주세요." };
    }
    return {
      ok: false,
      code: "NO_SERVER",
      message:
        `AI 채점 서버 함수에 닿지 못했어요(응답 ${res.status}). 사이트를 새로 올리는 중이면 1~2분 뒤 새로 고침해 주세요. ` +
        "계속되면 Vercel 대시보드에서 배포가 Ready인지 봐 주세요(내 컴퓨터에서 켠 사이트면 npm run dev 창에 오류가 없는지).",
    };
  }
}
