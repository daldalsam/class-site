"use client";
// 왼쪽 메뉴 — 목록은 menu.js에서 읽습니다. 메뉴를 더할 때는 menu.js만 고칩니다.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { contents, tools } from "@/menu";
import siteConfig from "@/site.config";
import ConnectionNotice from "./ConnectionNotice";

function MenuGroup({ title, items, pathname }) {
  return (
    <section className="menu-group">
      <h2 className="menu-title">{title}</h2>
      <ul className="menu-list">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className={pathname === item.href ? "menu-link active" : "menu-link"}
            >
              {item.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function SideMenu() {
  const pathname = usePathname();
  return (
    <nav className="side">
      <Link href="/" className="site-title">
        {siteConfig.title}
      </Link>
      <MenuGroup title="수업 콘텐츠" items={contents} pathname={pathname} />
      <MenuGroup title="수업 도구" items={tools} pathname={pathname} />
      <div className="side-bottom">
        <ConnectionNotice compact />
      </div>
    </nav>
  );
}
