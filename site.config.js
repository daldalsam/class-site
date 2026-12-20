// ─────────────────────────────────────────────
//  사이트 설정 — 이 파일 한 곳만 고치면 됩니다.
//  이 파일의 값은 사이트를 여는 누구나 볼 수 있습니다(브라우저로 보내짐). 저장소가 비공개여도 그렇습니다.
//  그래서 비밀 키 · 비밀번호 · 학생 이름 · 메일(AIDEN 메일 · 개인 메일)은 넣지 않습니다.
//  Supabase 자동 깨우기(.github/workflows/keepalive.yml)도 아래 주소와 공개 키를 씁니다.
// ─────────────────────────────────────────────

const siteConfig = {
  // 사이트 제목: 왼쪽 메뉴 맨 위와 브라우저 탭에 보입니다.
  title: "우리 반 수업 사이트",

  // Supabase 프로젝트 주소(Project URL). 예: "https://abcdefghijkl.supabase.co"
  // 비어 있으면 화면에 「아직 연결 전」이 보이고, 제출 버튼은 눌리지 않습니다.
  supabaseUrl: "",

  // Supabase 공개 키(publishable key). "sb_publishable_"로 시작합니다.
  // 공개 키는 브라우저에 보여도 되는 키라 여기에 둡니다. 누가 무엇을 할 수 있는지는 DB 권한(견본 SQL)이 지킵니다.
  // "sb_secret_"로 시작하는 비밀 키는 절대 넣지 않습니다.
  supabasePublishableKey: "",

  // 제출 받기: true면 학생 제출을 받고, false면 제출 칸에 「지금은 받지 않아요」가 보입니다.
  // 연수가 끝나 더 받지 않을 때 false로 바꾸고 올립니다. 완전히 닫으려면 sql/3-쓰기-닫기.sql도 실행합니다.
  acceptSubmissions: true,

  // 로그인 없이 내기: true면 학생이 로그인하지 않고 번호 · 별명으로 낼 수 있어요(연수 · 「서로 써 보기」).
  // 실제 수업에서 학생 계정으로만 받으려면 false로 바꾸고 올립니다. 그러면 「학생 로그인을 해야 낼 수 있어요」가 보입니다.
  // DB에서도 막으려면 sql/5-로그인한-학생만-내기.sql을 실행합니다(이 줄은 화면만 바꿉니다).
  anonymousSubmissions: true,
};

export default siteConfig;
