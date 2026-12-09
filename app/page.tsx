// 로그인 세션(쿠키)을 매 요청마다 읽는 페이지라 미리 렌더링하지 않습니다.
export const instant = false;

import { redirect } from "next/navigation";
import { connection } from "next/server";
import Dashboard from "@/components/Dashboard";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/supabase/env";
import type { Category, Item } from "@/lib/types";

export default async function Home() {
  await connection();
  if (!isConfigured)
    return (
      <main className="notice">
        <h1>설정이 필요합니다</h1>
        <p>NEXT_PUBLIC_SUPABASE_URL 과 NEXT_PUBLIC_SUPABASE_ANON_KEY 환경 변수를 설정한 뒤 다시 배포해 주세요. 자세한 방법은 README.md 에 있습니다.</p>
      </main>
    );

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: member } = await supabase.rpc("is_member");
  if (!member)
    return (
      <main className="notice">
        <h1>접근 권한이 없습니다</h1>
        <p>{user.email} 계정은 이 보관함에 등록된 회사 도메인이 아닙니다. 회사 이메일로 다시 로그인해 주세요.</p>
        <form action="/auth/signout" method="post"><button className="btn">로그아웃</button></form>
      </main>
    );

  const [items, cats, admin] = await Promise.all([
    supabase.from("items").select("*").order("created_at", { ascending: false }).limit(5000),
    supabase.from("categories").select("name,sort").order("sort").order("created_at"),
    supabase.rpc("is_admin"),
  ]);

  return (
    <Dashboard
      items={(items.data ?? []) as Item[]}
      categories={(cats.data ?? []) as Category[]}
      me={{ id: user.id, email: user.email ?? "" }}
      isAdmin={Boolean(admin.data)}
      loadError={items.error || cats.error ? "데이터를 불러오지 못했습니다. DB 스키마(supabase/schema.sql)를 실행했는지 확인해 주세요." : ""}
    />
  );
}
