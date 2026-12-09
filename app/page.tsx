// 로그인 세션(쿠키)을 매 요청마다 읽는 페이지라 미리 렌더링하지 않습니다.
export const instant = false;

import { connection } from "next/server";
import Dashboard from "@/components/Dashboard";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/supabase/env";
import type { Category, Item } from "@/lib/types";

// 로그인하지 않은 방문자에게는 등록자 이메일을 내려보내지 않습니다.
const PUBLIC_COLS: string =
  "id,title,team,category,url,description,tags,file_path,file_name,author_id,author_name,created_at,updated_at";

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
  // 보기는 로그인 없이 누구나. 등록·수정은 회사 도메인으로 로그인한 구성원만.
  const [items, cats, teams, member, admin] = await Promise.all([
    supabase.from("items").select(user ? "*" : PUBLIC_COLS).order("created_at", { ascending: false }).limit(5000),
    supabase.from("categories").select("name,sort").order("sort").order("created_at"),
    supabase.from("teams").select("name").order("sort").order("name"),
    user ? supabase.rpc("is_member") : Promise.resolve({ data: false }),
    user ? supabase.rpc("is_admin") : Promise.resolve({ data: false }),
  ]);
  const me = user && member.data ? { id: user.id, email: user.email ?? "" } : null;

  return (
    <Dashboard
      items={(items.data ?? []) as unknown as Item[]}
      categories={(cats.data ?? []) as Category[]}
      teamList={(teams.data ?? []).map((t) => t.name as string)}
      me={me}
      signedIn={Boolean(user)}
      isAdmin={Boolean(me && admin.data)}
      loadError={items.error || cats.error ? "데이터를 불러오지 못했습니다. DB 스키마(supabase/schema.sql)를 실행했는지 확인해 주세요." : ""}
    />
  );
}
