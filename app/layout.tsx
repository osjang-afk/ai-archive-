import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans_KR } from "next/font/google";
import "./globals.css";

const body = IBM_Plex_Sans_KR({ variable: "--f-plex", weight: ["400", "500", "600", "700"], subsets: ["latin"] });
const mono = IBM_Plex_Mono({ variable: "--f-plexmono", weight: ["500"], subsets: ["latin"] });

const THEME_BOOT =
  "try{if(localStorage.getItem('aiArchive.theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}";

export const metadata: Metadata = {
  title: "AI 산출물 보관함 · 아이센스",
  description: "각 팀이 AI로 만든 산출물과 아티팩트를 등록하고 찾아보는 사내 보관함",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${body.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* 화면이 그려지기 전에 저장된 테마를 적용해 깜빡임을 막습니다 */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
