// ─────────────────────────────────────────────
//  AI 채점 서버 함수 — 이 사이트에 하나뿐인 서버 코드입니다.
//  전북AI 키를 화면(브라우저)에 두지 않으려고, 전북AI는 여기서만 부릅니다.
//  키는 Vercel 환경 변수 JBAI_API_KEY(내 컴퓨터에서 켤 때는 .env.local)에서만 읽습니다.
//  이름에 NEXT_PUBLIC_을 붙이지 않습니다(붙이면 화면 코드에 들어가 누구나 봅니다).
//
//  GET  /api/grade                      연결 확인: 관리자인지 · 키가 있는지 · 전북AI에 닿는지(남은 크레딧) · 서버 지역
//  POST /api/grade  { submission_id }   답 하나 채점 → 채점 표에 「초안」(견본 SQL ④의 grade_upload)
//
//  지키는 것
//   - 로그인한 관리자만 됩니다. 교사 화면의 로그인 토큰으로 DB의 is_admin()에 묻습니다. 남이 크레딧을 쓰지 못합니다.
//   - Supabase 비밀 키는 쓰지 않습니다. 교사의 로그인 토큰으로 DB를 읽고 씁니다(권한은 견본 SQL이 지킴).
//   - AI에는 채점 기준과 답만 보냅니다. 학생 칸(번호 · 별명 · 계정)은 보내지 않습니다. 답을 서버 기록(log)에 남기지 않습니다.
//   - 한 번 부를 때 답 하나만 채점합니다(교사 화면이 차례로 부름). 전북AI는 한 번에 40초까지만 기다리고(lib/grading.mjs),
//     늦으면 「AI_SLOW」로 알립니다 — 함수 시간 한도(60초)에 걸려 끊기지 않게. 교사 화면은 그 답만 「못 한 것」으로 두고 계속합니다.
//   - 지역은 vercel.json의 서울(icn1)입니다.
//   - 모델은 JBAI_MODEL로 정합니다. 비우면 가장 새 Sonnet — 전북AI 모델 목록을 한 시간에 한 번 받아 고릅니다(lib/grading.mjs의 pickModel).
//     고른 모델이 「API로 쓸 수 없음」(403)이면 그다음으로 새 것으로 한 번 더 합니다.
// ─────────────────────────────────────────────
import { createClient } from "@supabase/supabase-js";
import siteConfig from "@/site.config";
import { GRADE_BUDGET_MS, JBAI_BASE_URL, getCredits, gradeOne, pickModel, skipModel } from "@/lib/grading.mjs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const onVercel = Boolean(process.env.VERCEL);
const where = onVercel ? "vercel" : "local";

function reply(status, body) {
  return Response.json(body, { status });
}

function fail(status, code, message, extra = {}) {
  return reply(status, { ok: false, code, message, ...extra });
}

function settings() {
  return {
    key: (process.env.JBAI_API_KEY || "").trim(),
    modelSetting: (process.env.JBAI_MODEL || "").trim(), // 비우면 가장 새 Sonnet
    // JBAI_BASE_URL은 강사가 가짜 전북AI로 시험할 때만 씁니다.
    baseUrl: (process.env.JBAI_BASE_URL || "").trim() || JBAI_BASE_URL,
  };
}

function noKeyText() {
  return onVercel
    ? "전북AI 키가 아직 없어요. Vercel 대시보드 → 내 프로젝트 → Settings → Environment Variables에 JBAI_API_KEY를 넣고, 다시 배포(Redeploy)해 주세요."
    : "전북AI 키가 아직 없어요. .env.local의 JBAI_API_KEY= 뒤에 키를 넣고 저장한 뒤, 사이트를 껐다 켜 주세요(Claude에게 「키 넣을 파일을 메모장으로 열어 줘」). 그다음 이 화면에서 「연결 확인」을 다시 눌러요.";
}

// 교사의 로그인 토큰으로 DB에 잇고, 관리자인지 봅니다.
async function asAdmin(request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return { error: fail(401, "NO_LOGIN", "교사 화면에서 다시 로그인해 주세요.") };
  const url = (siteConfig.supabaseUrl || "").trim().replace(/\/+$/, "");
  const publicKey = (siteConfig.supabasePublishableKey || "").trim();
  if (!/^https:\/\/[^/]+$/.test(url) || !publicKey || publicKey.startsWith("sb_secret_")) {
    return { error: fail(503, "NOT_CONNECTED", "site.config.js의 Supabase 주소와 공개 키를 확인해 주세요.") };
  }
  const db = createClient(url, publicKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await db.rpc("is_admin");
  if (error) {
    if (/jwt|PGRST30/i.test(`${error.code} ${error.message}`)) {
      return { error: fail(401, "NO_LOGIN", "로그인이 끝났어요. 교사 화면에서 다시 로그인해 주세요.") };
    }
    return { error: fail(502, "DB_FAILED", `관리자인지 확인하지 못했어요: ${error.message}`) };
  }
  if (data !== true) return { error: fail(403, "NOT_ADMIN", "관리자만 AI 채점을 쓸 수 있어요.") };
  return { db };
}

function missingTable(error) {
  return ["42P01", "PGRST205"].includes(error?.code) || /does not exist|schema cache/i.test(error?.message || "");
}

// 연결 확인
export async function GET(request) {
  const { error } = await asAdmin(request);
  if (error) return error;
  const { key, modelSetting, baseUrl } = settings();
  const region = process.env.VERCEL_REGION || "내 컴퓨터";
  if (!key) return fail(503, "NO_KEY", noKeyText(), { region, model: modelSetting || "가장 새 Sonnet(자동)" });
  const [credits, pick] = await Promise.all([getCredits({ baseUrl, key, where }), pickModel({ baseUrl, key, setting: modelSetting })]);
  return reply(200, {
    ok: credits.value != null || credits.status === 200,
    status: credits.status,
    credits: credits.value,
    note: credits.note,
    region,
    model: pick.model,
    modelHow: pick.how,
  });
}

// 답 하나 채점
export async function POST(request) {
  const started = Date.now();
  const { db, error } = await asAdmin(request);
  if (error) return error;

  let id = NaN;
  try {
    id = Number((await request.json())?.submission_id);
  } catch {
    // 아래에서 거절합니다.
  }
  if (!Number.isSafeInteger(id) || id <= 0) return fail(400, "BAD_INPUT", "제출번호가 맞지 않아요.");

  const { key, modelSetting, baseUrl } = settings();
  if (!key) return fail(503, "NO_KEY", noKeyText());

  const sub = await db.from("submissions").select("id, answer, content").eq("id", id).maybeSingle();
  if (sub.error) return fail(502, "DB_FAILED", `답을 읽지 못했어요: ${sub.error.message}`);
  if (!sub.data) return fail(404, "NO_SUBMISSION", `제출번호 ${id}인 답이 없어요.`);

  const rb = await db.from("rubrics").select("rubric, max_score").eq("content", sub.data.content).maybeSingle();
  if (rb.error) {
    if (missingTable(rb.error)) return fail(503, "NO_GRADE_SQL", "채점 표가 아직 없어요. 견본 SQL ④(sql/4-채점-표.sql)를 먼저 실행해 주세요.");
    return fail(502, "DB_FAILED", `채점 기준을 읽지 못했어요: ${rb.error.message}`);
  }
  if (!rb.data) {
    return fail(400, "NO_RUBRIC", `「${sub.data.content}」의 채점 기준이 없어요. 교사 화면 「채점 기준」에서 먼저 저장해 주세요.`);
  }

  // 이미 확정한 답은 AI를 부르지 않습니다(크레딧을 아끼고, 확정을 덮지 않게).
  const old = await db.from("grades").select("status").eq("submission_id", id).maybeSingle();
  if (old.data?.status === "확정") {
    return Response.json({ ok: true, submission_id: id, written: 0, kept_confirmed: 1, skipped: true });
  }

  const grade = (model) =>
    gradeOne({
      baseUrl,
      key,
      model,
      rubric: { text: rb.data.rubric, maxScore: rb.data.max_score },
      answer: sub.data.answer,
      where,
      budgetMs: GRADE_BUDGET_MS - (Date.now() - started), // DB 읽기 · 모델 고르기에 쓴 시간을 빼고(함수 60초 안에 끝나게)
    });
  let pick = await pickModel({ baseUrl, key, setting: modelSetting });
  let result = await grade(pick.model);
  if (result.modelBlocked && pick.auto) {
    // 목록에는 있는데 API로 쓸 수 없는 모델 — 빼고 그다음으로 새 것으로 한 번 더(크레딧은 쓰지 않았음)
    skipModel(pick.model);
    const next = await pickModel({ baseUrl, key, setting: modelSetting });
    if (next.model !== pick.model) {
      pick = next;
      result = await grade(pick.model);
    }
  }
  const model = pick.model;
  if (result.error) {
    const code = { 0: "AI_OFFLINE", 401: "AI_KEY_BAD", 402: "AI_NO_CREDIT", 403: "AI_BLOCKED", 408: "AI_SLOW", 429: "AI_BUSY" }[result.status] || "AI_FAILED";
    return fail(502, code, result.error);
  }

  const up = await db.rpc("grade_upload", {
    items: [
      {
        submission_id: id,
        answer: sub.data.answer,
        ai_score: result.score,
        ai_feedback: result.feedback,
        alt_score: result.alt,
        model,
      },
    ],
  });
  if (up.error) return fail(502, "DB_FAILED", `채점 결과를 저장하지 못했어요: ${up.error.message}`);

  return reply(200, {
    ok: true,
    submission_id: id,
    score: result.score,
    alt: result.alt,
    written: up.data?.written ?? 0,
    kept_confirmed: up.data?.kept_confirmed ?? 0,
    model,
    usage: result.usage,
  });
}
