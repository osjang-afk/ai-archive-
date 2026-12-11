// 로그인 세션(쿠키)을 매 요청마다 읽는 페이지라 미리 렌더링하지 않습니다.
export const instant = false;

import type { Metadata } from "next";
import Directives from "@/components/directives/Directives";
import NotConfigured from "@/components/NotConfigured";
import { loadDirectives } from "@/lib/loadDir";

export const metadata: Metadata = { title: "지시 이행 · 부서별 AI 자동화 모음 · 아이센스" };

// 회장님 지시 이행 자동관리: 현황 · 내 할 일 · 지시 대장 · 독려판 · 주간 보고 · 관리 (#v=화면&t=부서)
export default async function DirectivesPage() {
  const data = await loadDirectives();
  if (!data) return <NotConfigured />;
  return <Directives {...data} />;
}
