// 로그인 세션(쿠키)을 매 요청마다 읽는 페이지라 미리 렌더링하지 않습니다.
export const instant = false;

import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";
import NotConfigured from "@/components/NotConfigured";
import { loadArchive } from "@/lib/load";

export const metadata: Metadata = { title: "전체 대시보드 · 부서별 AI 자동화 모음 · 아이센스" };

// 전체 대시보드: 지표, 부서별 현황표, 12주 추이, 최근 등록
export default async function DashboardPage() {
  const data = await loadArchive();
  if (!data) return <NotConfigured />;
  return <Dashboard page="dashboard" {...data} />;
}
