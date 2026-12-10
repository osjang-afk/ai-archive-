import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
// 회장님 오토보드와 같은 글꼴: 본문 Pretendard(쓰는 글자만 내려받는 분할본), 숫자 JetBrains Mono
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

const mono = JetBrains_Mono({ variable: "--f-jbm", weight: ["500"], subsets: ["latin"] });

const THEME_BOOT =
  "try{if(localStorage.getItem('aiArchive.theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}";

export const metadata: Metadata = {
  title: "부서별 AI 자동화 모음 · 아이센스",
  description: "각 부서가 AI로 자동화한 업무를 등록하고 찾아보는 모음",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={mono.variable} suppressHydrationWarning>
      <head>
        {/* 화면이 그려지기 전에 저장된 테마를 적용해 깜빡임을 막습니다 */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
