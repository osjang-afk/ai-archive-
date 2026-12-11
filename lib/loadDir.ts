import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/supabase/env";
import { DEFAULT_RULES, kstDate, type Assignment, type Directive, type Intake, type Lead, type Rules } from "@/lib/dir";

export type DirData = {
  directives: Directive[];
  assignments: Assignment[];
  intake: Intake[];
  leads: Lead[];
  rules: Rules;
  teamList: string[];
  me: { id: string; email: string } | null;
  signedIn: boolean;
  isAdmin: boolean;
  loadError: string;
  today: string; // 한국 날짜 YYYY-MM-DD (서버에서 정해 화면과 어긋나지 않게)
};

// 지시 이행 화면 데이터. 로그인한 회사 구성원만 읽을 수 있습니다(DB 권한이 막습니다).
export async function loadDirectives(): Promise<DirData | null> {
  await connection();
  if (!isConfigured) return null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [member, admin, teams] = await Promise.all([
    user ? supabase.rpc("is_member") : Promise.resolve({ data: false }),
    user ? supabase.rpc("is_admin") : Promise.resolve({ data: false }),
    supabase.from("teams").select("name").order("sort").order("name"),
  ]);
  const me = user && member.data ? { id: user.id, email: (user.email ?? "").toLowerCase() } : null;
  const base: DirData = {
    directives: [], assignments: [], intake: [], leads: [], rules: DEFAULT_RULES,
    teamList: (teams.data ?? []).map((t) => t.name as string),
    me, signedIn: Boolean(user), isAdmin: Boolean(me && admin.data), loadError: "", today: kstDate(),
  };
  if (!me) return base;

  const [d, a, i, l, r] = await Promise.all([
    supabase.from("directives").select("id,title,body,kind,source,source_url,issued_by,issued_on,created_email,created_at")
      .order("issued_on", { ascending: false }).order("created_at", { ascending: false }).limit(3000),
    supabase.from("dir_assignments").select("*").order("created_at").limit(20000),
    supabase.from("dir_intake").select("id,source,source_ref,source_url,excerpt,title,kind,issued_by,issued_on,team,assignee_name,assignee_email,due_on,status,created_at")
      .eq("status", "pending").order("created_at", { ascending: false }).limit(300),
    supabase.from("dir_leads").select("email,team,role"),
    supabase.from("dir_rules").select("*").eq("id", 1).maybeSingle(),
  ]);
  const err = d.error || a.error || i.error || l.error || r.error;
  return {
    ...base,
    directives: (d.data ?? []) as Directive[],
    assignments: (a.data ?? []) as Assignment[],
    intake: (i.data ?? []) as Intake[],
    leads: ((l.data ?? []) as Lead[]).map((x) => ({ ...x, email: x.email.toLowerCase() })),
    rules: { ...DEFAULT_RULES, ...((r.data ?? {}) as Partial<Rules>) },
    loadError: err ? "지시 이행 데이터를 불러오지 못했습니다. DB 스키마(supabase/directives.sql)를 실행했는지 확인해 주세요." : "",
  };
}
