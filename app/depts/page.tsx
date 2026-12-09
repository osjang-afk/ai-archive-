// 로그인 세션(쿠키)을 매 요청마다 읽는 페이지라 미리 렌더링하지 않습니다.
export const instant = false;

import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";
import NotConfigured from "@/components/NotConfigured";
import { loadArchive } from "@/lib/load";

export const metadata: Metadata = { title: "부서별 자동화 · 부서별 AI 자동화 모음 · 아이센스" };

// 부서별 화면: 부서 버튼으로 고른 부서의 요약과 자동화 목록 (#t=부서명)
export default async function DeptsPage() {
  const data = await loadArchive();
  if (!data) return <NotConfigured />;
  return <Dashboard page="depts" {...data} />;
}
