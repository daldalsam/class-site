// Next.js 설정 — 보통은 고치지 않습니다.
// 이 사이트는 서버 코드 없이 화면만 만들어 두고, 데이터는 브라우저에서 Supabase로 바로 주고받습니다.

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 켤 때마다 영어 안내 파일(AGENTS.md)을 만들지 않게 합니다. Claude에게 주는 안내는 CLAUDE.md 하나로 둡니다.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
