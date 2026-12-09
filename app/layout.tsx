import type { Metadata } from "next";
import { Inter, Noto_Sans_KR, Outfit } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--f-body", subsets: ["latin"] });
const noto = Noto_Sans_KR({ variable: "--f-kr", weight: ["400", "500", "700"], subsets: ["latin"] });
const outfit = Outfit({ variable: "--f-head", weight: ["500", "600"], subsets: ["latin"] });

export const metadata: Metadata = {
  title: "팀별 AI 산출물 보관함",
  description: "각 팀이 AI로 만든 산출물과 아티팩트를 등록하고 찾아보는 사내 보관함",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${inter.variable} ${noto.variable} ${outfit.variable}`}>
      <body>{children}</body>
    </html>
  );
}
