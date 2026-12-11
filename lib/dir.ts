// 지시 이행 — 자료 모양과 계산(신호등·독려 단계·이행 점수). 서버와 화면이 함께 씁니다.

export type Kind = "chairman" | "task";
export type Source = "direct" | "senstalk_task" | "minutes" | "chairman_talk";

export type Directive = {
  id: string;
  title: string;
  body: string | null;
  kind: Kind;
  source: Source;
  source_url: string | null;
  issued_by: string | null;
  issued_on: string; // YYYY-MM-DD
  created_email: string | null;
  created_name?: string | null;
  created_at: string;
};

export type Assignment = {
  id: string;
  directive_id: string;
  team: string;
  assignee_name: string | null;
  assignee_email: string | null;
  due_on: string | null;
  first_due: string | null;
  criteria: string | null;
  status: "open" | "reported" | "done";
  blocked: string | null;
  report_url: string | null;
  report_note: string | null;
  reported_at: string | null;
  done_at: string | null;
  confirmed_by: string | null;
  reject_note: string | null;
  ext_count: number;
  ext_due: string | null;
  ext_reason: string | null;
  nudge_count: number;
  last_nudged_at: string | null;
  created_at: string;
};

export type Rules = {
  warn_days: number;
  dept_days: number;
  boss_days: number;
  company_days: number;
  w_ontime: number;
  w_done: number;
  w_late: number;
  chairman_weight: number;
  score_weeks: number;
  min_sample: number;
  confirm_required: boolean;
};

export const DEFAULT_RULES: Rules = {
  warn_days: 2, dept_days: 3, boss_days: 7, company_days: 14,
  w_ontime: 60, w_done: 20, w_late: 20, chairman_weight: 2, score_weeks: 4, min_sample: 3, confirm_required: true,
};

export type Lead = { email: string; team: string; role: string };

export type Intake = {
  id: string;
  source: Source;
  source_ref: string | null;
  source_url: string | null;
  excerpt: string | null;
  title: string;
  kind: Kind;
  issued_by: string | null;
  issued_on: string | null;
  team: string | null;
  assignee_name: string | null;
  assignee_email: string | null;
  due_on: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

export const KIND_LABEL: Record<Kind, string> = { chairman: "회장님 지시", task: "개별 업무" };
export const SOURCE_LABEL: Record<Source, string> = {
  direct: "직접 입력", senstalk_task: "센스톡 과업", minutes: "회장님 회의록", chairman_talk: "회장님 메시지",
};

// ── 날짜 (모두 한국 시각) ─────────────────────────────────────────────
const KST = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });
export const kstDate = (d: Date | string = new Date()) => KST.format(typeof d === "string" ? new Date(d) : d);
const dayMs = 864e5;
// a 에서 b 까지 며칠 (b - a). 둘 다 YYYY-MM-DD.
export const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / dayMs);
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * dayMs).toISOString().slice(0, 10);
// 그 날짜가 든 주의 월요일
export const monday = (d: string) => addDays(d, -((new Date(Date.parse(d)).getUTCDay() + 6) % 7));
export const mdLabel = (d: string | null) => (d ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일` : "—");
export const shortDate = (d: string | null) => (d ? `${d.slice(5, 7)}.${d.slice(8, 10)}` : "—");

// ── 신호등 ───────────────────────────────────────────────────────────
// done 완료 · reported 확인 대기 · unassigned 배정 필요 · ok 정상 · soon 임박 · late 지연
export type Signal = "done" | "reported" | "unassigned" | "ok" | "soon" | "late";
// 독려 단계: 0 없음 · 1 지연(빨강) · 2 부서 지연 명단 · 3 본부장 보고 · 4 전사 장기 지연
export type Stage = 0 | 1 | 2 | 3 | 4;

export const hasOwner = (a: Assignment) => Boolean(a.assignee_name || a.assignee_email);

export function signalOf(a: Assignment, today: string, r: Rules): { s: Signal; late: number; left: number; stage: Stage } {
  if (a.status === "done") return { s: "done", late: 0, left: 0, stage: 0 };
  if (a.status === "reported") return { s: "reported", late: 0, left: 0, stage: 0 };
  if (!a.due_on || !hasOwner(a)) return { s: "unassigned", late: 0, left: 0, stage: 0 };
  const left = days(today, a.due_on);
  if (left < 0) {
    const late = -left;
    const stage: Stage = late >= r.company_days ? 4 : late >= r.boss_days ? 3 : late >= r.dept_days ? 2 : 1;
    return { s: "late", late, left, stage };
  }
  return { s: left <= r.warn_days ? "soon" : "ok", late: 0, left, stage: 0 };
}

export const SIGNAL_LABEL: Record<Signal, string> = {
  late: "지연", soon: "임박", ok: "정상", unassigned: "배정 필요", reported: "확인 대기", done: "완료",
};
export const STAGE_LABEL: Record<Stage, string> = {
  0: "", 1: "지연", 2: "부서 지연 명단", 3: "본부장 보고", 4: "전사 장기 지연",
};

// ── 이행 점수 ─────────────────────────────────────────────────────────
// 기한이 지난 건(최근 score_weeks 주) 가운데
//   기한 내 완료율 × w_ontime + 완료율 × w_done + w_late × max(0, 1 − 평균 지연 일수 / 10)
// 회장님 지시는 chairman_weight 배로 셉니다. 담당자가 없는 건은 넣지 않습니다.
export type Score = { n: number; score: number; ontime: number; done: number; avgLate: number; small: boolean };

export function scoreOf(list: Assignment[], kindOf: (a: Assignment) => Kind, today: string, r: Rules): Score {
  const from = addDays(today, -r.score_weeks * 7);
  let wsum = 0, won = 0, wdone = 0, lateW = 0, lateSum = 0, n = 0;
  for (const a of list) {
    if (!a.due_on || !hasOwner(a) || a.due_on >= today || a.due_on < from) continue;
    const w = kindOf(a) === "chairman" ? r.chairman_weight : 1;
    const fin = a.reported_at ? kstDate(a.reported_at) : null;
    n++;
    wsum += w;
    if (fin) wdone += w;
    if (fin && fin <= a.due_on) won += w;
    const late = fin ? Math.max(0, days(a.due_on, fin)) : days(a.due_on, today);
    if (late > 0) { lateW += w; lateSum += w * late; }
  }
  if (!wsum) return { n: 0, score: 0, ontime: 0, done: 0, avgLate: 0, small: true };
  const ontime = won / wsum, done = wdone / wsum, avgLate = lateW ? lateSum / lateW : 0;
  const score = r.w_ontime * ontime + r.w_done * done + r.w_late * Math.max(0, 1 - avgLate / 10);
  return { n, score: Math.round(score * 10) / 10, ontime, done, avgLate, small: n < r.min_sample };
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const personKey = (a: Assignment) => (a.assignee_email ? a.assignee_email.toLowerCase() : `${a.team}/${a.assignee_name ?? ""}`);
export const personName = (a: Assignment) => a.assignee_name || (a.assignee_email ? a.assignee_email.split("@")[0] : "담당 미정");
