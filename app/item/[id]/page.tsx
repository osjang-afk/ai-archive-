// 로그인 세션(쿠키)을 매 요청마다 읽는 페이지라 미리 렌더링하지 않습니다.
export const instant = false;

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ItemDetail from "@/components/ItemDetail";
import NotConfigured from "@/components/NotConfigured";
import { loadItem } from "@/lib/load";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const data = await loadItem(id);
  const t = data?.item?.title;
  return { title: t ? `${t} · 자세히 보기 · 부서별 AI 자동화 모음` : "자세히 보기 · 부서별 AI 자동화 모음" };
}

// 자세히 보기: 미리 보기(오른쪽 창)에서 “자세히 보기”를 누르면 오는 전체 글 화면
export default async function ItemPage({ params }: Props) {
  const { id } = await params;
  const data = await loadItem(id);
  if (!data) return <NotConfigured />;
  if (!data.item) notFound();
  return <ItemDetail {...data} item={data.item} />;
}
