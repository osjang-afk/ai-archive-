// 늘 최신 이행 현황을 보여 주도록 요청마다 읽습니다.
export const instant = false;

import type { Metadata } from "next";
import Directives from "@/components/directives/Directives";
import NotConfigured from "@/components/NotConfigured";
import { loadDirectives } from "@/lib/loadDir";

export const metadata: Metadata = { title: "회장님 지시 이행 관리 · 아이센스" };

// 회장님 지시 이행 자동관리: 현황 · 내 할 일 · 지시 대장 · 독려판 · 주간 보고 · 관리 (#v=화면&t=부서)
export default async function DirectivesPage() {
  const data = await loadDirectives();
  if (!data) return <NotConfigured />;
  return <Directives {...data} />;
}
