"use client";
// 메일로 받은 숫자로 로그인 — 구글 로그인을 쓸 수 없을 때의 예비 길입니다(교사 화면에 붙음).
// 서버 코드 없이 Supabase가 메일로 숫자를 보내고, 그 숫자로 로그인합니다.
//
// - 메일에 숫자가 오게 하려면 Supabase 대시보드에서 메일 틀 둘에 {{ .Token }}을 넣습니다
//   (Authentication → Emails → 「Magic link or OTP」, 「Confirm sign up」). 넣지 않으면 메일에 링크만 옵니다.
// - Supabase 기본 메일은 내 Supabase 팀의 메일로만 보내고, 한 시간에 보내는 수가 아주 적습니다.
// - 관리자인지는 여기서 정하지 않습니다. 로그인한 뒤 DB(견본 SQL ②)가 정합니다.
// - 메일은 화면에만 잠깐 두고, 파일이나 브라우저 저장소에 남기지 않습니다.
import { useState } from "react";
import { getSupabase } from "@/lib/supabase";

// 처음 로그인하는 관리자도 계정이 만들어지게 둡니다(구글 로그인을 한 번도 못 했을 때).
// - Supabase 기본 메일은 내 Supabase 팀의 메일로만 숫자를 보냅니다. 그 밖의 메일은 숫자를 받지 못해 로그인할 수 없습니다.
// - 구글 로그인 차시에 Supabase의 새 가입을 끄면(Allow new users to sign up 끔) 이 값과 관계없이 새 계정은 생기지 않습니다.
// - 계정이 생겨도 관리자 명단(견본 SQL ②)에 없으면 답안 · 채점은 하나도 보이지 않습니다.
// 나중에 바깥 메일 서비스(SMTP)를 잇고 새 가입을 켜 두면 아무 메일로나 계정이 생길 수 있으니 false로 바꿉니다.
const CREATE_USER = true;

// 숫자를 보내지 못했을 때의 말
function sendErrorText(error) {
  const code = error?.code || "";
  const text = error?.message || "";
  if (code === "email_address_not_authorized") {
    return "이 메일로는 숫자를 보낼 수 없어요. Supabase 기본 메일은 내 Supabase 계정의 메일로만 보내요. Supabase에 들어갈 때 쓴 메일인지 봐 주세요.";
  }
  if (code === "over_email_send_rate_limit") {
    const wait = text.match(/after (\d+) seconds/);
    if (wait) return `방금 보냈어요. ${wait[1]}초 뒤에 다시 받을 수 있어요.`;
    return "메일을 너무 많이 보냈어요. Supabase 기본 메일은 한 시간에 보낼 수 있는 수가 아주 적어요. 한 시간쯤 뒤에 다시 해 주세요.";
  }
  if (code === "over_request_rate_limit") return "요청이 너무 잦아요. 몇 분 뒤에 다시 해 주세요.";
  if (code === "otp_disabled" || code === "signup_disabled") {
    return "이 메일로는 새 계정을 만들 수 없어요. (Supabase에서 새 가입이 꺼져 있어요)";
  }
  if (code === "email_provider_disabled") {
    return "Supabase에서 메일 로그인이 꺼져 있어요. (Authentication → Sign In / Providers → Email)";
  }
  if (code === "email_address_invalid" || code === "validation_failed") return "메일 꼴이 맞지 않아요.";
  if (/fetch|network|load failed/i.test(text)) return "인터넷 연결을 확인하고 다시 눌러 주세요.";
  return `숫자를 보내지 못했어요: ${text}`;
}

// 숫자로 로그인하지 못했을 때의 말
function verifyErrorText(error) {
  const code = error?.code || "";
  const text = error?.message || "";
  if (code === "otp_expired") {
    return "숫자가 틀렸거나 시간이 지났어요. 숫자를 다시 보고 넣거나, 「메일 다시 쓰기」로 새 숫자를 받아 주세요.";
  }
  if (code === "over_request_rate_limit") return "너무 여러 번 넣었어요. 몇 분 뒤에 다시 해 주세요.";
  if (/fetch|network|load failed/i.test(text)) return "인터넷 연결을 확인하고 다시 눌러 주세요.";
  return `로그인하지 못했어요: ${text}`;
}

export default function EmailCodeLogin() {
  const [step, setStep] = useState("email"); // email | code
  const [mail, setMail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function sendCode(e) {
    e.preventDefault();
    const address = mail.trim();
    if (!address) {
      setError("관리자 메일을 써 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    const { error: err } = await getSupabase().auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: CREATE_USER, emailRedirectTo: `${window.location.origin}/teacher` },
    });
    setBusy(false);
    if (err) {
      setError(sendErrorText(err));
      return;
    }
    setCode("");
    setStep("code");
  }

  async function verify(e) {
    e.preventDefault();
    const token = code.replace(/\D/g, "");
    if (token.length < 6) {
      setError("메일로 받은 숫자를 모두 넣어 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    const { error: err } = await getSupabase().auth.verifyOtp({ email: mail.trim(), token, type: "email" });
    setBusy(false);
    // 로그인되면 교사 화면이 알아서 관리자인지 확인합니다.
    if (err) setError(verifyErrorText(err));
  }

  function backToEmail() {
    setStep("email");
    setCode("");
    setError("");
  }

  return (
    <details className="email-code">
      <summary>메일로 받은 숫자로 로그인</summary>
      <p className="muted">
        구글 로그인을 쓸 수 없을 때 씁니다. 관리자 메일(견본 SQL ②에 넣은 메일)로 숫자를 받아 로그인합니다.
      </p>

      {step === "email" && (
        <form className="row" onSubmit={sendCode}>
          <input
            type="email"
            value={mail}
            onChange={(e) => setMail(e.target.value)}
            placeholder="관리자 메일"
            aria-label="관리자 메일"
            autoComplete="email"
          />
          <button type="submit" disabled={busy}>
            {busy ? "보내는 중…" : "숫자 받기"}
          </button>
        </form>
      )}

      {step === "code" && (
        <>
          <p className="ok">메일로 숫자를 보냈어요. 메일함(안 보이면 스팸함)에서 찾아 넣어 주세요.</p>
          <form className="row" onSubmit={verify}>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="메일로 받은 숫자"
              aria-label="메일로 받은 숫자"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={12}
            />
            <button type="submit" disabled={busy}>
              {busy ? "확인하는 중…" : "로그인"}
            </button>
            <button type="button" className="secondary" onClick={backToEmail}>
              메일 다시 쓰기
            </button>
          </form>
          <p className="muted">
            메일에 숫자 없이 링크만 있으면, 이 브라우저에서 그 링크를 눌러도 로그인됩니다. 숫자로 받으려면 Supabase의 메일 틀에
            숫자를 넣습니다(연수 가이드 「구글 로그인」의 막혔을 때).
          </p>
        </>
      )}

      {error && <p className="error">{error}</p>}
    </details>
  );
}
