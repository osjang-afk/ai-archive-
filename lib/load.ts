import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/supabase/env";
import type { Item } from "@/lib/types";
import { checkHost, linkStates } from "@/lib/linkHealth";

// 로그인하지 않은 방문자에게는 등록자 이메일을 내려보내지 않습니다.
const PUBLIC_COLS =
  "id,title,team,url,description,tags,tools,file_path,file_name,thumb_path,boss_shared,boss_check,author_id,author_name,created_at,updated_at";
// 로그인한 구성원에게는 등록자 이메일도 보여 줍니다. 자세히 보기 본문(detail)은 목록에서 빼서 가볍게 읽습니다.
const MEMBER_COLS = PUBLIC_COLS + ",author_email";

export type ArchiveData = {
  items: Item[];
  teamList: string[];
  me: { id: string; email: string } | null;
  signedIn: boolean;
  isAdmin: boolean;
  loadError: string;
};

// 첫 화면(부서별 자동화)과 전체 대시보드가 함께 쓰는 데이터. 설정이 안 됐으면 null.
export async function loadArchive(): Promise<ArchiveData | null> {
  await connection();
  if (!isConfigured) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [items, teams, member, admin] = await Promise.all([
    supabase.from("items").select(user ? MEMBER_COLS : PUBLIC_COLS).order("created_at", { ascending: false }).limit(5000),
    supabase.from("teams").select("name").order("sort").order("name"),
    user ? supabase.rpc("is_member") : Promise.resolve({ data: false }),
    user ? supabase.rpc("is_admin") : Promise.resolve({ data: false }),
  ]);
  const me = user && member.data ? { id: user.id, email: user.email ?? "" } : null;
  const rows = (items.data ?? []) as unknown as Item[];
  const states = await linkStates(rows.map((i) => i.url));
  return {
    items: rows.map((i) => ({ ...i, link_state: states[checkHost(i.url) ?? ""] ?? null })),
    teamList: (teams.data ?? []).map((t) => t.name as string),
    me,
    signedIn: Boolean(user),
    isAdmin: Boolean(me && admin.data),
    loadError: items.error || teams.error ? "데이터를 불러오지 못했습니다. DB 스키마(supabase/schema.sql)를 실행했는지 확인해 주세요." : "",
  };
}

export type ItemData = Omit<ArchiveData, "items" | "teamList"> & { item: Item | null };

// 자세히 보기 화면: 자동화 하나를 본문까지 읽습니다. 없는 번호면 item 이 null.
export async function loadItem(id: string): Promise<ItemData | null> {
  await connection();
  if (!isConfigured) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const valid = /^[0-9a-f-]{36}$/i.test(id);
  const [row, member, admin] = await Promise.all([
    valid
      ? supabase.from("items").select((user ? MEMBER_COLS : PUBLIC_COLS) + ",detail").eq("id", id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    user ? supabase.rpc("is_member") : Promise.resolve({ data: false }),
    user ? supabase.rpc("is_admin") : Promise.resolve({ data: false }),
  ]);
  const me = user && member.data ? { id: user.id, email: user.email ?? "" } : null;
  const one = (row.data ?? null) as unknown as Item | null;
  const states = one ? await linkStates([one.url]) : {};
  return {
    item: one ? { ...one, link_state: states[checkHost(one.url) ?? ""] ?? null } : null,
    me,
    signedIn: Boolean(user),
    isAdmin: Boolean(me && admin.data),
    loadError: row.error ? "자동화를 불러오지 못했습니다." : "",
  };
}
