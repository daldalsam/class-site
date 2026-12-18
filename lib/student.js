// 학생 계정 — 아이디 · 비밀번호로 로그인합니다(테스트 학생 계정 셋, 나중에는 학번 계정).
//
// Supabase 로그인은 메일 꼴만 받으므로, 화면에는 아이디만 넣고 뒤의 「@class-site.test」는 앱이 붙입니다.
//   「.test」는 인터넷 표준(RFC 2606)이 시험용으로 남겨 둔 이름이라 세상에 없는 주소입니다. 메일이 가지 않습니다.
//   그래서 학생 계정은 Supabase 대시보드에서 「Auto Confirm User」를 켜고 만듭니다(확인 메일을 보내지 않게).
// 아이디는 영어 소문자 · 숫자 · . _ - 만 씁니다(Supabase가 메일 앞부분에 한글을 받지 않음). 예: student1, 20301
// 비밀번호는 파일에 적지 않습니다. 저장소가 비공개여도 올린 것은 공개된다고 봅니다.

export const STUDENT_DOMAIN = "class-site.test";

const ID_RULE = /^[a-z0-9][a-z0-9._-]{0,29}$/;

// 화면에 넣은 아이디를 로그인 메일 꼴로 바꿉니다. 맞지 않는 꼴이면 null.
export function idToEmail(id) {
  const clean = String(id || "").trim().toLowerCase();
  if (!ID_RULE.test(clean)) return null;
  return `${clean}@${STUDENT_DOMAIN}`;
}

export function isStudentEmail(email) {
  return String(email || "").toLowerCase().endsWith(`@${STUDENT_DOMAIN}`);
}

// 화면에 보일 이름: 학생 계정이면 아이디, 그 밖의 계정이면 메일의 @ 앞부분
export function accountName(email) {
  return String(email || "").split("@")[0];
}

// 로그인 오류를 쉬운 말로 바꿉니다.
export function loginErrorText(error) {
  const code = error?.code || "";
  const text = error?.message || "";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(text)) {
    return "아이디나 비밀번호가 맞지 않아요.";
  }
  if (code === "email_not_confirmed" || /not confirmed/i.test(text)) {
    return "아직 쓸 수 없는 계정이에요. (선생님: Supabase에서 계정을 만들 때 「Auto Confirm User」를 켜야 해요)";
  }
  if (code === "over_request_rate_limit" || /rate limit/i.test(text)) return "너무 여러 번 눌렀어요. 몇 분 뒤에 다시 해 주세요.";
  if (/fetch|network|load failed/i.test(text)) return "인터넷 연결을 확인하고 다시 눌러 주세요.";
  return `로그인하지 못했어요: ${text}`;
}
