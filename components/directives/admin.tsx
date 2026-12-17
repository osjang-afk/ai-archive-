"use client";
// 관리 — 수집 후보 승인 · 운영 규칙 · 부서 책임자 · 수집 열쇠
import { useState } from "react";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { DEFAULT_RULES, KIND_LABEL, SOURCE_LABEL, addDays, days, dmDue, dmText, mdLabel, personName, similar, type Intake, type Rules } from "@/lib/dir";
import { Empty, useDir } from "./ctx";

export function Admin({ intake, lastCollect }: { intake: Intake[]; lastCollect: string | null }) {
  const { isAdmin } = useDir();
  return (
    <div className="adm">
      <AutoPlan lastCollect={lastCollect} />
      <IntakeList list={intake} />
      <Decide />
      <DmPreview />
      <AdminKey />
      {isAdmin && <LeadsAdmin />}
      {isAdmin && <RulesAdmin />}
      {isAdmin && <TokenAdmin />}
    </div>
  );
}

// 관리 열쇠: 운영 규칙·책임자·수집 열쇠·지시 지우기에만 필요합니다 (로그인 대신)
function AdminKey() {
  const { isAdmin, adminKey, setAdminKey } = useDir();
  const [v, setV] = useState("");
  if (isAdmin) {
    return (
      <div className="wnote">
        관리 열쇠가 맞습니다. 이 브라우저에서 운영 규칙·책임자·수집 열쇠를 바꿀 수 있습니다.{" "}
        <button className="lnk" onClick={() => setAdminKey("")}>이 브라우저에서 열쇠 지우기</button>
      </div>
    );
  }
  return (
    <section className="panel">
      <div className="ph"><h2>관리 열쇠</h2><span className="muted sm">운영 규칙·부서 책임자·수집 열쇠를 바꾸거나 지시를 지울 때만 필요합니다. 등록·보고·독려는 열쇠 없이 됩니다.</span></div>
      <form className="frow" onSubmit={(e) => { e.preventDefault(); if (v.trim()) setAdminKey(v); }}>
        <input type="password" value={v} onChange={(e) => setV(e.target.value)} placeholder="관리 열쇠" aria-label="관리 열쇠" style={{ maxWidth: 280 }} autoComplete="off" />
        <button className="btn sm">확인</button>
        {adminKey && <span className="muted sm">확인 중…</span>}
      </form>
    </section>
  );
}

const SAME = 0.6; // 이 정도 겹치면 같은 지시로 봅니다

function IntakeList({ list }: { list: Intake[] }) {
  const { openForm, run, directives } = useDir();
  // 후보마다: 이미 대장에 있는 비슷한 지시, 앞에 나온 같은 후보
  const info = list.map((i, k) => {
    let best: { id: string; title: string; s: number } | null = null;
    for (const d of directives) {
      const v = similar(i.title, d.title);
      if (v >= SAME && (!best || v > best.s)) best = { id: d.id, title: d.title, s: v };
    }
    const twin = list.slice(0, k).find((j) => similar(i.title, j.title) >= SAME) ?? null;
    return { best, twin };
  });
  const dupN = info.filter((x) => x.best || x.twin).length;
  return (
    <section className="panel">
      <div className="ph">
        <h2>수집 후보 <small className="cnt">{list.length}</small></h2>
        <span className="muted sm">AI가 센스톡 과업·회장님 회의록·회장님 메시지에서 모은 지시입니다. 바로 들어가지 않고, 부본부장이 한 번 보고 승인해야 지시 대장에 올라갑니다.</span>
      </div>
      {dupN > 0 && <div className="wnote">같은 지시로 보이는 후보가 {dupN}건 있습니다. 「이 지시에 묶기」를 누르면 새로 만들지 않고 이미 있는 지시 하나로 묶습니다.</div>}
      {list.length === 0 ? <Empty>확인할 후보가 없습니다.</Empty> : (
        <ul className="rls">
          {list.map((i, k) => {
            const { best, twin } = info[k];
            return (
              <li key={i.id} className={"rl intake" + (best || twin ? " dup" : "")}>
                <div className="rl-t">
                  <span className="rl-title"><span className={"kchip " + i.kind}>{KIND_LABEL[i.kind]}</span>{i.title}</span>
                  <span className="rl-sub">
                    <span>{SOURCE_LABEL[i.source]}</span>
                    {i.issued_on && <span>{mdLabel(i.issued_on)}</span>}
                    {i.issued_by && <span>{i.issued_by}</span>}
                    <span>{i.team ?? "부서 미정"}</span>
                    {i.assignee_name && <span>{i.assignee_name}</span>}
                    {i.due_on && <span>기한 {mdLabel(i.due_on)}</span>}
                    {i.source_url && <a className="lnk" href={i.source_url} target="_blank" rel="noreferrer">원문 ↗</a>}
                  </span>
                  {i.excerpt && <span className="rl-ex">{i.excerpt}</span>}
                  {best && <span className="rl-same">이미 대장에 있는 지시와 비슷해요: 「{best.title}」</span>}
                  {!best && twin && <span className="rl-same">위 후보 「{twin.title}」와 같은 지시로 보여요</span>}
                </div>
                <span className="rl-x">
                  {best ? (
                    <button className="btn sm" onClick={() => run("dir_intake_merge", { p_id: i.id, p_directive: best.id }, "이미 있는 지시에 묶었습니다.")}>이 지시에 묶기</button>
                  ) : (
                    <button className="btn sm" onClick={() => openForm({ intake: i })}>승인·배정</button>
                  )}
                  {best && <button className="btn ghost sm" onClick={() => openForm({ intake: i })}>따로 승인</button>}
                  <button className="btn ghost sm" onClick={() => run("dir_intake_reject", { p_id: i.id }, twin ? "같은 후보를 하나로 묶었습니다." : "후보를 거절했습니다.")}>{twin && !best ? "같은 후보라 빼기" : "거절"}</button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// 첫 화면: 지시가 끝까지 가는 길 (기획 영상의 흐름을 지금 숫자와 함께)
export function Journey() {
  const { rules, today, rows, directives, intakeN, go } = useDir();
  const live = rows.filter((r) => r.status !== "done");
  const c = (s: string) => live.filter((r) => r.sig.s === s).length;
  const green = c("ok") + c("reported");
  const dmNow = rows.filter((r) => dmDue(r, today, rules)).length;
  const step = ROADMAP.filter((x) => x.d <= today).length;
  const hm = (h: number) => `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}시`;
  const steps: { ic: string; t: string; s: string; n: string; go: () => void }[] = [
    { ic: "📥", t: "모으기", s: `매일 ${hm(rules.collect_hour)} · 센스톡 과업·회의록·회장님 메시지·직접 입력`, n: `후보 ${intakeN}건`, go: () => go("admin") },
    { ic: "✅", t: "사람이 한 번 확인", s: "AI가 모은 지시는 부본부장 승인 뒤 대장에", n: intakeN ? `승인 대기 ${intakeN}` : "대기 없음", go: () => go("admin") },
    { ic: "📒", t: "지시 대장", s: "누가 · 언제까지 · 무엇이 끝인지 한 줄로", n: `지시 ${directives.length} · 담당 ${rows.length}`, go: () => go("list") },
    { ic: "🚦", t: "신호등", s: `잘 가면 초록 · ${rules.warn_days}일 전 노랑 · 넘기면 빨강`, n: `🟢${green} 🟡${c("soon")} 🔴${c("late")}`, go: () => go("nudge") },
    { ic: "💬", t: "알아서 챙기기", s: `만기 ${rules.dm_before_days}일 전부터 ${rules.dm_every_hours}시간마다 센스톡 · ${rules.dept_days}·${rules.boss_days}·${rules.company_days}일 계단`, n: rules.dm_on ? `알릴 차례 ${dmNow}` : "센스톡 연동 준비 중", go: () => go("nudge") },
    { ic: "📄", t: "월요일 보고서", s: `매주 월요일 ${hm(rules.report_hour)} · 끝낸 일·늦은 일·막힌 일·판단 필요`, n: "지난주 보고서 보기", go: () => go("report") },
  ];
  return (
    <section className="panel journey">
      <div className="ph"><h2>지시가 끝까지 가는 길</h2><span className="muted sm">지시는 한 번, 챙기는 건 사이트가 매일.</span></div>
      <ol className="jr">
        {steps.map((x, i) => (
          <li key={x.t}>
            <button className="jr-s" onClick={x.go}>
              <span className="jr-ic" aria-hidden="true">{x.ic}</span>
              <span className="jr-k">{i + 1}</span>
              <b>{x.t}</b>
              <small>{x.s}</small>
              <em>{x.n}</em>
            </button>
          </li>
        ))}
      </ol>
      <div className="jr-road">
        {ROADMAP.map((x, k) => (
          <span key={x.d} className={k < step ? "done" : k === step ? "next" : ""}>{mdLabel(x.d)} {x.l}</span>
        ))}
      </div>
    </section>
  );
}

// 자동으로 도는 일과 운영 일정 (기획 영상 「지시는 한 번, 챙기는 건 매일」)
const ROADMAP = [
  { d: "2026-12-15", l: "개발 2주", s: "사이트 만들기" },
  { d: "2026-12-29", l: "시범 2주", s: "전 부서 시범 운영" },
  { d: "2027-01-12", l: "결과 보고", s: "본부장과 함께 보고" },
];
function AutoPlan({ lastCollect }: { lastCollect: string | null }) {
  const { rules, today, rows } = useDir();
  const dmNow = rows.filter((r) => dmDue(r, today, rules)).length;
  const hm = (h: number) => `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}시`;
  const collected = lastCollect ? `마지막 수집 ${mdLabel(lastCollect.slice(0, 10))} ${new Date(lastCollect).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" })}` : "아직 수집 기록 없음";
  const step = ROADMAP.filter((x) => x.d <= today).length;
  const steps = [
    { ic: "📥", t: `매일 ${hm(rules.collect_hour)} 지시 모으기`, s: `센스톡 과업 · 회장님 회의록 · 회장님 메시지 · 직접 입력, 같은 지시는 하나로 · ${collected}` },
    { ic: "🚦", t: "매일 아침 신호등 다시 켜기", s: `잘 가면 초록 · 기한 ${rules.warn_days}일 전 노랑 · 넘기면 빨강` },
    { ic: "💬", t: `만기 ${rules.dm_before_days}일 전부터 ${rules.dm_every_hours}시간마다 센스톡 알림`, s: rules.dm_on ? `켜짐 · 지금 보낼 차례 ${dmNow}건` : "연동 키 준비 후 켭니다 (아래 「센스톡 알림」에서 미리 보기)" },
    { ic: "🪜", t: "늦어지면 한 계단씩", s: `담당자 → ${rules.dept_days}일 부서 → ${rules.boss_days}일 본부장 → ${rules.company_days}일 전사` },
    { ic: "📄", t: `매주 월요일 ${hm(rules.report_hour)} 본부장 보고서`, s: "지난주 끝낸 일 · 늦은 일 · 막힌 일 · 판단 필요" },
  ];
  return (
    <section className="panel autoplan">
      <div className="ph"><h2>자동으로 도는 일</h2><span className="muted sm">지시는 한 번, 챙기는 건 사이트가 매일.</span></div>
      <ol className="ap-steps">
        {steps.map((x) => (
          <li key={x.t}><span className="ap-ic" aria-hidden="true">{x.ic}</span><span><b>{x.t}</b><small>{x.s}</small></span></li>
        ))}
      </ol>
      <div className="ap-road" aria-label="운영 일정">
        {ROADMAP.map((x, k) => (
          <div key={x.d} className={"ap-r" + (k < step ? " done" : "") + (k === step - 1 ? " now" : "")}>
            <i /><b>{mdLabel(x.d)} · {x.l}</b><small>{x.s}{k === step - 1 && x.d !== ROADMAP[ROADMAP.length - 1].d ? ` · ${days(x.d, today) + 1}일째` : ""}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

// 시작 전에 정할 세 가지 (보이는 건 누구나, 바꾸는 건 관리 열쇠)
const CHOICES: { k: "rank_scope" | "task_scope" | "confirm_by"; q: string; opts: { v: string; l: string; s: string }[] }[] = [
  { k: "rank_scope", q: "순위를 누구까지 볼까요?", opts: [
    { v: "all", l: "모두에게", s: "부서 순위와 담당자 순위를 모두 공개" },
    { v: "team", l: "부서 순위만", s: "담당자 개인 순위는 숨김" },
    { v: "admin", l: "관리자만", s: "관리 열쇠가 있는 사람만 순위를 봄" },
  ] },
  { k: "task_scope", q: "개별 업무는 어디까지 넣을까요?", opts: [
    { v: "all", l: "센스톡 과업 전체", s: "센스톡 과업을 모두 후보로 모음" },
    { v: "direct", l: "직접 올린 일만", s: "개별 업무는 사이트에 직접 올린 것만" },
  ] },
  { k: "confirm_by", q: "완료는 누가 확인할까요?", opts: [
    { v: "lead", l: "부서 책임자", s: "부본부장이 확인해야 완료" },
    { v: "issuer", l: "지시한 사람", s: "지시를 내린 사람이 확인" },
  ] },
];
function Decide() {
  const { rules, isAdmin, run, leads, teamList } = useDir();
  const [v, setV] = useState({ rank_scope: rules.rank_scope, task_scope: rules.task_scope, confirm_by: rules.confirm_by });
  const changed = CHOICES.some((c) => v[c.k] !== rules[c.k]);
  const leadTeams = new Set(leads.map((l) => l.team)).size;
  return (
    <section className="panel decide">
      <div className="ph"><h2>시작 전에 정할 세 가지</h2><span className="muted sm">{isAdmin ? "골라서 저장하면 바로 반영됩니다." : "바꾸려면 아래 「관리 열쇠」를 넣어 주세요."}</span></div>
      <div className="dc-grid">
        {CHOICES.map((c) => (
          <fieldset key={c.k} className="dc" disabled={!isAdmin}>
            <legend>{c.q}</legend>
            {c.opts.map((o) => (
              <label key={o.v} className={"dc-o" + (v[c.k] === o.v ? " on" : "")}>
                <input type="radio" name={c.k} value={o.v} checked={v[c.k] === o.v} onChange={() => setV({ ...v, [c.k]: o.v })} />
                <span><b>{o.l}</b><small>{o.s}</small></span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <ul className="dc-check">
        <li className={leadTeams ? "ok" : ""}>담당자·책임자 명단 — {leadTeams ? `${teamList.length}개 부서 중 ${leadTeams}곳 책임자 등록` : "아래 「부서 책임자」에 넣어 주세요"}</li>
        <li className={rules.dm_on ? "ok" : ""}>센스톡 연동 키 — {rules.dm_on ? "알림 켜짐" : "준비되면 「운영 규칙」에서 센스톡 알림을 켭니다"}</li>
      </ul>
      {isAdmin && (
        <div className="frow">
          <button className="btn sm" disabled={!changed} onClick={() => run("dir_set_rules", { p: v }, "정한 내용을 저장했습니다.")}>저장</button>
        </div>
      )}
    </section>
  );
}

// 센스톡 개인 메시지 미리 보기: 지금 보낼 차례인 담당자
function DmPreview() {
  const { rows, rules, today, openRow } = useDir();
  const list = rows.filter((r) => dmDue(r, today, rules)).sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? ""));
  const soon = rows.filter((r) => r.status === "open" && r.due_on && r.due_on <= addDays(today, rules.dm_before_days)).length;
  return (
    <section className="panel">
      <div className="ph">
        <h2>센스톡 알림 <small className="cnt">{list.length}</small></h2>
        <span className="muted sm">만기 {rules.dm_before_days}일 전부터 {rules.dm_every_hours}시간마다 담당자 한 사람 한 사람에게 개인 메시지로 알립니다. {rules.dm_on ? "켜져 있습니다." : "지금은 꺼져 있어 미리 보기만 합니다."}</span>
      </div>
      {list.length === 0 ? <Empty>{soon ? `기한이 가까운 ${soon}건은 최근에 알렸습니다. ${rules.dm_every_hours}시간 뒤 다시 알립니다.` : "지금 알릴 담당자가 없습니다."}</Empty> : (
        <ul className="rls">
          {list.slice(0, 12).map((r) => (
            <li key={r.id} className="rl">
              <button className="rl-hit" onClick={() => openRow(r.id)}>
                <span className="rl-t">
                  <span className="rl-title">{personName(r)} <small className="muted">· {r.team}{r.dm_count ? ` · 알림 ${r.dm_count}회` : ""}</small></span>
                  <span className="rl-ex">{dmText(r.d.title, r.due_on ?? today, today)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > 12 && <p className="muted sm">외 {list.length - 12}건</p>}
    </section>
  );
}

function LeadsAdmin() {
  const { leads, teamList, run } = useDir();
  const [email, setEmail] = useState("");
  const [team, setTeam] = useState("");
  const [role, setRole] = useState("부본부장");
  return (
    <section className="panel">
      <div className="ph">
        <h2>부서 책임자</h2>
        <span className="muted sm">부서별 책임자(부본부장)를 적어 두면 현황과 보고서에서 누가 챙기는지 보입니다. 한 사람이 여러 부서를 맡을 수 있습니다.</span>
      </div>
      <table className="dtable">
        <thead><tr><th>부서</th><th>책임자</th></tr></thead>
        <tbody>
          {teamList.map((t) => {
            const ls = leads.filter((l) => l.team === t);
            return (
              <tr key={t}>
                <th>{t}</th>
                <td>
                  {ls.length === 0 ? <span className="muted">없음</span> : (
                    <span className="chips">
                      {ls.map((l) => (
                        <span key={l.email} className="chip2">
                          {l.email.includes("@") ? l.email.split("@")[0] : l.email} · {l.role}
                          <button className="lnk" aria-label={`${l.email} 빼기`} onClick={() => run("dir_lead_set", { p_who: l.email, p_team: t, p_role: l.role, p_on: false }, "책임자에서 뺐습니다.")}>✕</button>
                        </span>
                      ))}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <form className="frow addlead" onSubmit={async (e) => {
        e.preventDefault();
        if (!email.trim() || !team) return;
        if (await run("dir_lead_set", { p_who: email.trim(), p_team: team, p_role: role, p_on: true }, `${team} 책임자로 넣었습니다.`)) setEmail("");
      }}>
        <input type="text" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="이름 (또는 메일)" aria-label="책임자 이름" maxLength={80} required />
        <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="부서" required>
          <option value="">부서 선택</option>
          {teamList.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <input type="text" value={role} onChange={(e) => setRole(e.target.value)} maxLength={20} aria-label="직책" placeholder="부본부장" />
        <button className="btn sm">넣기</button>
      </form>
    </section>
  );
}

const NUM: { k: keyof Rules; l: string; help: string }[] = [
  { k: "warn_days", l: "임박 (일 전)", help: "기한 며칠 전부터 노란불" },
  { k: "dept_days", l: "부서 지연 명단 (일)", help: "며칠 지연부터 부서 명단" },
  { k: "boss_days", l: "본부장 보고 (일)", help: "주간 보고에 자동 포함" },
  { k: "company_days", l: "전사 장기 지연 (일)", help: "현황 첫 화면에 공유" },
  { k: "w_ontime", l: "점수: 기한 내 완료", help: "세 칸 합 100" },
  { k: "w_done", l: "점수: 완료율", help: "" },
  { k: "w_late", l: "점수: 지연 일수", help: "평균 10일 지연이면 0" },
  { k: "chairman_weight", l: "회장님 지시 가중치 (배)", help: "개별 업무 1 기준" },
  { k: "score_weeks", l: "점수 기간 (주)", help: "최근 몇 주를 볼지" },
  { k: "min_sample", l: "순위 최소 건수", help: "이보다 적으면 표본 부족" },
  { k: "dm_before_days", l: "센스톡 알림 시작 (일 전)", help: "만기 며칠 전부터" },
  { k: "dm_every_hours", l: "센스톡 알림 간격 (시간)", help: "몇 시간마다" },
  { k: "collect_hour", l: "매일 수집 시각 (시)", help: "한국 시각 0~23" },
  { k: "report_hour", l: "월요일 보고서 시각 (시)", help: "한국 시각 0~23" },
];

function RulesAdmin() {
  const { rules, run } = useDir();
  const [v, setV] = useState<Rules>(rules);
  const sum = Number(v.w_ontime) + Number(v.w_done) + Number(v.w_late);
  return (
    <section className="panel">
      <div className="ph"><h2>운영 규칙</h2><span className="muted sm">독려 단계와 이행 점수 계산에 바로 반영됩니다.</span></div>
      <form onSubmit={(e) => { e.preventDefault(); run("dir_set_rules", { p: v }, "운영 규칙을 저장했습니다."); }}>
        <div className="fgrid">
          {NUM.map((x) => (
            <label key={x.k} className="fld"><span>{x.l}{x.help && <small> · {x.help}</small>}</span>
              <input type="number" min={0} max={100} value={String(v[x.k])} onChange={(e) => setV({ ...v, [x.k]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
        <label className="chk rchk">
          <input type="checkbox" checked={v.confirm_required} onChange={(e) => setV({ ...v, confirm_required: e.target.checked })} />
          <span>담당자의 완료 보고는 책임자가 확인해야 완료로 셉니다</span>
        </label>
        <label className="chk rchk">
          <input type="checkbox" checked={v.dm_on} onChange={(e) => setV({ ...v, dm_on: e.target.checked })} />
          <span>센스톡 개인 메시지로 알리기 (연동 키를 준비한 뒤 켜 주세요)</span>
        </label>
        <div className="frow">
          <button className="btn sm" disabled={sum !== 100}>저장</button>
          <button type="button" className="btn ghost sm" onClick={() => setV(DEFAULT_RULES)}>기본값으로</button>
          {sum !== 100 && <span className="err">점수 세 칸의 합이 {sum}입니다. 100으로 맞춰 주세요.</span>}
        </div>
      </form>
    </section>
  );
}

function TokenAdmin() {
  const { rpc, notify } = useDir();
  const [label, setLabel] = useState("센스톡 수집");
  const [token, setToken] = useState("");
  const example = `curl -X POST "${SUPABASE_URL}/rest/v1/rpc/dir_intake_add" \\
  -H "apikey: ${SUPABASE_KEY}" -H "Content-Type: application/json" \\
  -d '{"p_key":"${token || "<수집 열쇠>"}","p_rows":[{"source":"chairman_talk","source_ref":"메시지번호","source_url":"https://...","title":"지시 한 줄","excerpt":"원문 문장","issued_by":"회장님","issued_on":"2026-12-11","team":"PC가맹부","due_on":"2026-12-18"}]}'`;
  return (
    <section className="panel">
      <div className="ph"><h2>자동 수집 열쇠</h2><span className="muted sm">수집 프로그램(예약 작업)이 후보를 넣을 때 씁니다. 열쇠로는 후보 넣기만 할 수 있습니다.</span></div>
      <div className="frow">
        <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} aria-label="열쇠 이름" style={{ maxWidth: 240 }} />
        <button className="btn sm" onClick={async () => {
          const { data, error } = await rpc("dir_token_new", { p_label: label });
          if (error) return notify(error);
          setToken(String(data));
          notify("새 열쇠를 만들었습니다. 지금 한 번만 보여 줍니다.");
        }}>새 열쇠 만들기</button>
        <button className="btn ghost sm" onClick={async () => {
          if (!confirm("수집 열쇠를 모두 지울까요? 수집 프로그램이 멈춥니다.")) return;
          const { error } = await rpc("dir_token_clear", {});
          notify(error || "수집 열쇠를 모두 지웠습니다.");
          setToken("");
        }}>모두 지우기</button>
      </div>
      {token && <div className="wnote warn">열쇠: <code className="mono-ish">{token}</code> — 지금 복사해 수집 프로그램에 넣어 두세요. 다시 볼 수 없습니다.</div>}
      <details className="howto">
        <summary>수집 프로그램이 후보를 넣는 방법</summary>
        <p className="muted sm">같은 출처·번호(source_ref)는 한 번만 들어갑니다. source: senstalk_task(센스톡 과업) · chairman_talk(회장님 메시지) · minutes(회의록) · direct</p>
        <pre>{example}</pre>
      </details>
      <details className="howto">
        <summary>센스톡 알림 프로그램이 보낼 목록을 받는 방법</summary>
        <p className="muted sm">같은 열쇠로 「지금 보낼 차례」 목록을 받고(dir_dm_queue), 보낸 뒤 dir_dm_sent로 표시하면 {"{"}알림 간격{"}"} 시간 뒤에 다시 차례가 옵니다. 운영 규칙에서 센스톡 알림을 켜야 목록이 나옵니다.</p>
        <pre>{`curl -X POST "${SUPABASE_URL}/rest/v1/rpc/dir_dm_queue" -H "apikey: ${SUPABASE_KEY}" -H "Content-Type: application/json" -d '{"p_key":"${token || "<수집 열쇠>"}"}'
# 보낸 뒤
curl -X POST "${SUPABASE_URL}/rest/v1/rpc/dir_dm_sent" -H "apikey: ${SUPABASE_KEY}" -H "Content-Type: application/json" -d '{"p_key":"${token || "<수집 열쇠>"}","p_ids":["담당 id", "..."]}'`}</pre>
      </details>
    </section>
  );
}
