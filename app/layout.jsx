// 모든 페이지의 틀: 왼쪽 메뉴 + 오른쪽 본문
import Link from "next/link";
import "./globals.css";
import siteConfig from "@/site.config";
import SideMenu from "@/components/SideMenu";

export const metadata = {
  title: siteConfig.title,
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>
        <div className="shell">
          <SideMenu />
          <main className="main">
            <div className="teacher-link">
              <Link href="/student">학생 로그인</Link>
              <Link href="/teacher">선생님</Link>
            </div>
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
