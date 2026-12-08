// 첫 화면
import Link from "next/link";
import siteConfig from "@/site.config";
import { contents, tools } from "@/menu";

export default function HomePage() {
  return (
    <article>
      <h1>{siteConfig.title}</h1>
      <p>메뉴에서 수업 콘텐츠와 수업 도구를 고르세요.</p>

      <h2>수업 콘텐츠</h2>
      <ul>
        {contents.map((item) => (
          <li key={item.href}>
            <Link href={item.href}>{item.name}</Link>
          </li>
        ))}
      </ul>

      <h2>수업 도구</h2>
      <ul>
        {tools.map((item) => (
          <li key={item.href}>
            <Link href={item.href}>{item.name}</Link>
          </li>
        ))}
      </ul>
    </article>
  );
}
