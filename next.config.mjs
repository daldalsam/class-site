// Next.js 설정 — 보통은 고치지 않습니다.
// 이 사이트는 화면을 미리 만들어 두고, 데이터는 브라우저에서 Supabase로 바로 주고받습니다.
// 서버 코드는 AI 채점(app/api/grade/route.js) 하나뿐입니다(전북AI 키를 브라우저에 보내지 않으려고).

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 켤 때마다 영어 안내 파일(AGENTS.md)을 만들지 않게 합니다. Claude에게 주는 안내는 CLAUDE.md 하나로 둡니다.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
