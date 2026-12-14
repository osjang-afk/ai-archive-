"use client";
// 지시 이행 화면들이 함께 쓰는 것: 한 줄(담당 + 지시 + 신호등), 권한, 작은 표시 부품
import { createContext, useContext } from "react";
import {
  KIND_LABEL, SIGNAL_LABEL, STAGE_LABEL, mdLabel, personName, signalOf,
  type Assignment, type Directive, type Intake, type Lead, type Rules, type Signal,
} from "@/lib/dir";

export type Row = Assignment & { d: Directive; sig: ReturnType<typeof signalOf> };
export type View = "overview" | "my" | "list" | "nudge" | "report" | "admin";
export const VIEWS: { v: View; label: string }[] = [
  { v: "overview", label: "현황" },
  { v: "my", label: "내 할 일" },
  { v: "list", label: "지시 대장" },
  { v: "nudge", label: "독려판" },
  { v: "report", label: "주간 보고" },
  { v: "admin", label: "관리" },
];
// 담당 행동을 열 때 바로 펼칠 입력 칸
export type Act = "" | "report" | "extend" | "block" | "reject";
// 지시 등록 양식을 열 때 넘기는 값
export type FormInit = { directive?: Directive | null; intake?: Intake | null; self?: boolean };

export type Who = { name: string; team: string };

export type Ctx = {
  today: string;
  rules: Rules;
  me: Who | null; // 이 브라우저에서 고른 「내 이름」 (로그인 없음)
  isAdmin: boolean; // 관리 열쇠가 맞을 때
  adminKey: string;
  setAdminKey: (k: string) => void;
  askName: () => void; // 내 이름 고르기 창 열기
  teamList: string[];
  leads: Lead[];
  intakeN: number; // 승인을 기다리는 수집 후보
  lastCollect: string | null; // 마지막으로 후보가 들어온 때
  myTeams: string[]; // 행동할 수 있는 부서 (로그인이 없어 전 부서)
  isLead: (team: string) => boolean; // 로그인이 없어 누구나 확인·독려할 수 있습니다
  isMine: (a: Assignment) => boolean;
  canEdit: (d: Directive) => boolean;
  rows: Row[]; // 담당 전체
  byDir: Map<string, Row[]>;
  directives: Directive[];
  run: (fn: string, args: Record<string, unknown>, ok: string) => Promise<boolean>;
  // 여러 건을 차례로 처리하고 한 번만 알립니다
  batch: (calls: { fn: string; args: Record<string, unknown> }[], ok: (n: number) => string) => Promise<number>;
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: string }>;
  notify: (msg: string) => void;
  openRow: (id: string, act?: Act) => void;
  openForm: (init: FormInit) => void;
  go: (v: View, team?: string) => void;
};

export const DirCtx = createContext<Ctx | null>(null);
export function useDir(): Ctx {
  const c = useContext(DirCtx);
  if (!c) throw new Error("DirCtx 없음");
  return c;
}

// 오늘 이미 독려했는지 (책임자별이 아니라 한 건 기준의 대략 표시. 실제 제한은 DB가 합니다)
export const nudgedToday = (a: Assignment, today: string) =>
  Boolean(a.last_nudged_at && new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(a.last_nudged_at)) === today);

// 신호등 우선순위: 지연(오래된 것) → 임박 → 배정 필요 → 확인 대기 → 정상 → 완료
const ORDER: Record<Signal, number> = { late: 0, soon: 1, unassigned: 2, reported: 3, ok: 4, done: 5 };
export const bySignal = (a: Row, b: Row) =>
  ORDER[a.sig.s] - ORDER[b.sig.s] || b.sig.late - a.sig.late || (a.due_on ?? "9").localeCompare(b.due_on ?? "9");

export function Sig({ r }: { r: Row }) {
  const { s, late, left, stage } = r.sig;
  const txt =
    s === "late" ? `${late}일 지연` : s === "soon" ? (left === 0 ? "오늘 마감" : `D-${left}`) : s === "ok" ? `D-${left}` : SIGNAL_LABEL[s];
  return (
    <span className={"sig " + s + (stage >= 3 ? " deep" : "")} title={stage ? STAGE_LABEL[stage] : SIGNAL_LABEL[s]}>
      <i aria-hidden="true" />{txt}
    </span>
  );
}

export function KindChip({ d }: { d: Directive }) {
  return <span className={"kchip " + d.kind}>{KIND_LABEL[d.kind]}</span>;
}

// 담당 한 줄 (누르면 자세히)
export function RowLine({ r, showTeam = true, extra }: { r: Row; showTeam?: boolean; extra?: React.ReactNode }) {
  const { openRow } = useDir();
  return (
    <li className="rl">
      <button className="rl-hit" onClick={() => openRow(r.id)}>
        <Sig r={r} />
        <span className="rl-t">
          <span className="rl-title"><KindChip d={r.d} />{r.d.title}</span>
          <span className="rl-sub">
            {showTeam && <span>{r.team}</span>}
            <span>{personName(r)}</span>
            <span>기한 {mdLabel(r.due_on)}{r.ext_count > 0 && ` (연장 ${r.ext_count}회)`}</span>
            {r.nudge_count > 0 && r.status !== "done" && <span className="rl-nudge">독려 {r.nudge_count}회</span>}
            {r.blocked && <span className="rl-block">막힘</span>}
            {r.ext_due && <span className="rl-ext">연장 요청 {mdLabel(r.ext_due)}</span>}
          </span>
        </span>
      </button>
      {extra && <span className="rl-x">{extra}</span>}
    </li>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="dempty">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20v-8" /><path d="M12 14c-1-4-4-6-7-5 1 4 4 6 7 5Z" /><path d="M12 12c1-5 5-7 8-6-1 4-4 7-8 6Z" /></svg>
      <span>{children}</span>
    </p>
  );
}
