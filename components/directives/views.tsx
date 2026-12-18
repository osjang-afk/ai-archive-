"use client";
// 현황 · 내 할 일 · 지시 대장 · 독려판
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  KIND_LABEL, SOURCE_LABEL, STAGE_LABEL, addDays, hasOwner, kstDate, mdLabel, pct, personName, scoreOf,
  type Assignment, type Directive, type Kind, type Stage,
} from "@/lib/dir";
import { Empty, KindChip, RowLine, Sig, bySignal, nudgedToday, useDir, type Row } from "./ctx";
import { Sprout, Weather, skyOf, SKY_LABEL } from "./deco";
import { Journey } from "./admin";
import { DirThumb } from "./thumb";

const kindOfRow = (a: Assignment) => (a as Row).d.kind;

function TeamSky({ rows, team }: { rows: Row[]; team: string }) {
  const sky = skyOf(rows.filter((r) => r.team === team));
  return <span className="ds-wx" title={SKY_LABEL[sky]}><Weather sky={sky} size={30} /></span>;
}

const TILE_ICON: Record<string, React.ReactNode> = {
  run: <path d="M5 12h10M11 6l6 6-6 6" />,
  late: <><circle cx="12" cy="13" r="7" /><path d="M12 9v4l2.5 2M9 3h6" /></>,
  soon: <><path d="M12 3v3M5.6 5.6l2 2M3 12h3" /><circle cx="13" cy="13" r="6" /></>,
  wait: <><rect x="5" y="4" width="14" height="16" rx="3" /><path d="M9 9h6M9 13h4" /></>,
  done: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  need: <><circle cx="12" cy="9" r="3.5" /><path d="M5 20c1-4 4-6 7-6s6 2 7 6" /></>,
  score: <path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7Z" />,
};
function Tile({ n, l, s, tone, icon, cls }: { n: React.ReactNode; l: string; s?: string; tone?: "bad" | "warn" | "good"; icon?: string; cls?: string }) {
  return (
    <div className={"tile" + (tone ? " t-" + tone : "") + (cls ? " " + cls : "")}>
      {icon && <svg className="t-ic" viewBox="0 0 24 24" aria-hidden="true">{TILE_ICON[icon]}</svg>}
      <div className="l">{l}</div>
      <div className="n">{n}</div>
      {s && <div className="s">{s}</div>}
    </div>
  );
}

// 점수 표 한 줄에 쓰는 값
export type ScoreRow = { key: string; name: string; sub?: string; s: ReturnType<typeof scoreOf>; live: number; late: number };

export function useTeamScores(rows: Row[], asOf?: string) {
  const { today, rules, teamList } = useDir();
  const at = asOf ?? today;
  return useMemo(() => {
    const list: ScoreRow[] = teamList.map((t) => {
      const mine = rows.filter((r) => r.team === t);
      return {
        key: t, name: t, s: scoreOf(mine, kindOfRow, at, rules),
        live: mine.filter((r) => r.status !== "done").length,
        late: mine.filter((r) => r.sig.s === "late").length,
      };
    });
    const ranked = list.filter((x) => !x.s.small).sort((a, b) => b.s.score - a.s.score || a.late - b.late);
    const small = list.filter((x) => x.s.small);
    return { ranked, small };
  }, [rows, teamList, rules, at]);
}

export function Overview({ rows, team }: { rows: Row[]; team: string }) {
  const { today, rules, go, byDir, directives, openForm, isAdmin } = useDir();
  const showTeam = rules.rank_scope !== "admin" || isAdmin; // 순위 공개 범위 (관리 › 시작 전에 정할 세 가지)
  const live = rows.filter((r) => r.status !== "done");
  const n = (s: string) => live.filter((r) => r.sig.s === s).length;
  const late = n("late");
  const { ranked, small } = useTeamScores(rows);
  const longLate = live.filter((r) => r.sig.stage >= 4).sort((a, b) => b.sig.late - a.sig.late);
  const bossLate = live.filter((r) => r.sig.stage === 3).length;
  const total = rows.filter((r) => r.due_on && r.due_on < today).length;
  const recent = directives
    .filter((d) => d.kind === "chairman" && (!team || (byDir.get(d.id) ?? []).some((r) => r.team === team)));

  if (!rows.length) {
    return (
      <>
      <Journey />
      <section className="panel dstart">
        <h2>{team ? `${team}에 배정된 일이 아직 없습니다.` : "아직 등록된 지시가 없습니다."}</h2>
        <ol>
          <li>오른쪽 위 <b>내 이름 정하기</b>로 이름을 정합니다. 로그인은 필요 없습니다.</li>
          <li>「+ 지시 등록」으로 회장님 지시를 올리고 부서·담당자·기한을 정합니다. 센스톡·회의록에서 모은 후보는 「관리」에서 승인합니다.</li>
          <li>담당자는 「내 할 일」에서 완료 보고·연장 요청·막힘을 남깁니다. 기한이 지나면 독려판에 단계별로 자동으로 올라옵니다.</li>
        </ol>
        <p><button className="btn" onClick={() => openForm({})}>+ 지시 등록</button></p>
      </section>
      </>
    );
  }

  return (
    <>
      <div className="tiles">
        <Tile icon="run" cls="m-hide" n={<>{live.length}<small className="t-of"> / {rows.length}</small></>} l="진행 중" s={`${team || "전 부서"} 담당 ${rows.length}건 중 완료 제외`} />
        <Tile icon="late" n={late} l="지연" s={bossLate + longLate.length ? `본부장 보고 ${bossLate} · 장기 ${longLate.length}` : "기한을 넘긴 일"} tone={late ? "bad" : undefined} />
        <Tile icon="wait" n={n("reported")} l="확인 대기" s="완료 보고 후 확인 전" />
        <Tile icon="need" n={n("unassigned")} l="배정 필요" s="담당자·기한 없음" tone={n("unassigned") ? "warn" : undefined} />
        <Tile icon="done" n={<>{rows.length - live.length}<small className="t-of"> / {rows.length}</small></>} l="완료" s="확인까지 끝난 일" tone={rows.length - live.length ? "good" : undefined} />
      </div>

      {!team && <Journey />}

      {!team && showTeam && (
        <section className="panel dscore">
          <div className="ph">
            <h2>부서별 이행 점수</h2>
            <span className="muted sm">최근 {rules.score_weeks}주 기한 도래 {total}건 기준 · 기한 내 {rules.w_ontime} + 완료 {rules.w_done} + 지연 일수 {rules.w_late} · 회장님 지시 ×{rules.chairman_weight}</span>
          </div>
          {ranked.length === 0 ? (
            <Empty>아직 점수를 낼 만큼 기한이 지난 일이 없습니다. 부서마다 {rules.min_sample}건이 넘으면 순위가 나옵니다.</Empty>
          ) : (
            <ol className="ds-grid">
              {ranked.map((x, i) => (
                <li key={x.key}>
                  <button className={"ds-card" + (i === 0 ? " first" : "")} onClick={() => go("list", x.key)}
                    aria-label={`${i + 1}위 ${x.name}: ${x.s.score}점, 기한 내 ${pct(x.s.ontime)}, 지연 ${x.late}건`}>
                    <span className="ds-top"><span className="ds-rank">{i + 1}</span><span className="ds-name">{x.name}</span>
                      <TeamSky rows={rows} team={x.key} /></span>
                    <span className="ds-big"><b>{x.s.score}</b>점<small>기한 내 {pct(x.s.ontime)}</small></span>
                    <span className="ds-bar"><i style={{ width: `${x.s.score}%` }} /></span>
                    <span className="ds-foot">
                      {x.late > 0 ? <b className="ds-late">지연 {x.late}건</b> : <span>지연 없음</span>}
                      <span>진행 {x.live}건</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {small.length > 0 && (
            <p className="muted sm dsmall">
              표본 부족(기한 도래 {rules.min_sample}건 미만): {small.map((x) => `${x.name}${x.live ? ` 진행 ${x.live}` : ""}${x.late ? ` · 지연 ${x.late}` : ""}`).join(" / ")}
            </p>
          )}
        </section>
      )}

      <section className="panel">
        <div className="ph"><h2>회장님 지시 <small className="cnt">{recent.length}</small></h2><button className="lnk" onClick={() => go("list")}>지시 대장 전체</button></div>
        {recent.length === 0 ? <Empty>아직 회장님 지시가 없습니다.</Empty> : (
          <DirGroups list={recent} team={team} />
        )}
      </section>
    </>
  );
}

// ── 지시 카드: 한 장에 한 지시. 누르면 지시 → 부서 → 담당 트리로 펼칩니다 ─────
const SIG_WORD: Record<Row["sig"]["s"], string> = {
  late: "지연", soon: "임박", unassigned: "배정 필요", reported: "확인 대기", ok: "진행 중", done: "완료",
};
const NONE: Row[] = [];
const worstOf = (rs: Row[]) => (rs.length ? [...rs].sort(bySignal)[0].sig.s : "unassigned");

// ── 카드 묶음: 지연 · 진행 중 · 배정 필요 (모두 끝난 지시가 있으면 완료). 제목을 누르면 접고 펼칩니다 ──
type GroupKey = "late" | "run" | "need" | "done";
const GROUPS: { k: GroupKey; label: string; hint: string }[] = [
  { k: "late", label: "지연", hint: "기한을 넘긴 담당이 있는 지시" },
  { k: "run", label: "진행 중", hint: "담당·기한이 정해져 진행 중인 지시" },
  { k: "need", label: "배정 필요", hint: "담당자나 기한을 아직 정하지 않은 지시" },
  { k: "done", label: "완료", hint: "모든 담당이 끝난 지시" },
];
const FOLD_KEY = "dir.fold";
const MOBILE_FIRST = 5; // 휴대폰에서 묶음마다 먼저 보여 줄 카드 수
const readFold = () => { try { return localStorage.getItem(FOLD_KEY) ?? "[]"; } catch { return "[]"; } };
const subFold = (cb: () => void) => {
  window.addEventListener(FOLD_KEY, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(FOLD_KEY, cb); window.removeEventListener("storage", cb); };
};
function groupOf(rs: Row[]): GroupKey {
  if (!rs.length) return "need";
  if (rs.some((r) => r.sig.s === "late")) return "late";
  if (rs.some((r) => r.sig.s === "unassigned")) return "need";
  if (rs.every((r) => r.status === "done")) return "done";
  return "run";
}

export function DirGroups({ list, team }: { list: Directive[]; team?: string }) {
  const { byDir } = useDir();
  // 접힘 상태는 이 브라우저에 저장합니다 (서버 화면은 모두 펼친 채로 그림)
  const raw = useSyncExternalStore(subFold, readFold, () => "[]");
  const fold = useMemo(() => { try { return JSON.parse(raw) as GroupKey[]; } catch { return []; } }, [raw]);
  const toggle = (k: GroupKey) => {
    const next = fold.includes(k) ? fold.filter((x) => x !== k) : [...fold, k];
    try { localStorage.setItem(FOLD_KEY, JSON.stringify(next)); } catch {}
    window.dispatchEvent(new Event(FOLD_KEY));
  };
  const [more, setMore] = useState<GroupKey[]>([]); // 휴대폰에서 다 펼친 묶음
  const by = new Map<GroupKey, Directive[]>();
  for (const d of list) {
    const rs = (byDir.get(d.id) ?? NONE).filter((r) => !team || r.team === team);
    const g = groupOf(rs);
    (by.get(g) ?? by.set(g, []).get(g)!).push(d);
  }
  return (
    <div className="dgroups">
      {GROUPS.filter((g) => g.k !== "done" || by.get("done")?.length).map((g) => {
        const ds = by.get(g.k) ?? [];
        const closed = fold.includes(g.k);
        return (
          <section key={g.k} className={`dgroup g-${g.k}` + (closed ? " closed" : "")}>
            <button className="dg-h" onClick={() => toggle(g.k)} aria-expanded={!closed}>
              <i className="dg-dot" aria-hidden="true" />
              <b>{g.label}</b>
              <span className="dg-n">{ds.length}<em> / {list.length}</em></span>
              <small>{g.hint}</small>
              <span className="dg-tog">{closed ? "펼치기" : "숨기기"}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></span>
            </button>
            {!closed && (ds.length ? (
              <>
                <DirCards list={ds} team={team} fold={more.includes(g.k) ? undefined : MOBILE_FIRST} />
                {ds.length > MOBILE_FIRST && (
                  <button className="dg-more" onClick={() => setMore(more.includes(g.k) ? more.filter((x) => x !== g.k) : [...more, g.k])}>
                    {more.includes(g.k) ? "접기" : `${ds.length - MOBILE_FIRST}건 더 보기`}
                  </button>
                )}
              </>
            ) : <p className="dg-empty">해당하는 지시가 없어요.</p>)}
          </section>
        );
      })}
    </div>
  );
}

// fold: 휴대폰(600px 이하)에서 이 순번부터는 「더 보기」를 눌러야 보입니다. PC는 모두 보입니다.
export function DirCards({ list, team, fold }: { list: Directive[]; team?: string; fold?: number }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <ul className="dcards">
      {list.map((d, i) => (
        <DirCard key={d.id} d={d} team={team} extra={fold !== undefined && i >= fold && openId !== d.id}
          open={openId === d.id} onToggle={() => setOpenId(openId === d.id ? null : d.id)} />
      ))}
    </ul>
  );
}

function DirCard({ d, team, open, extra, onToggle }: { d: Directive; team?: string; open: boolean; extra?: boolean; onToggle: () => void }) {
  const { byDir, canEdit, openForm, teamList } = useDir();
  const [allTeams, setAllTeams] = useState(false);
  const all = byDir.get(d.id) ?? NONE;
  const done = all.filter((r) => r.status === "done").length;
  const cnt = (s: string) => all.filter((r) => r.sig.s === s).length;
  const late = cnt("late"), wait = cnt("reported"), soon = cnt("soon");
  const need = all.filter((r) => r.sig.s === "unassigned" && !hasOwner(r)).length;
  const noDue = all.filter((r) => r.sig.s === "unassigned" && hasOwner(r)).length;
  // 부서별로 묶기 (지연이 있는 부서부터, 같으면 부서 순서대로)
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of all) (m.get(r.team) ?? m.set(r.team, []).get(r.team)!).push(r);
    const order = (t: string) => { const i = teamList.indexOf(t); return i < 0 ? 99 : i; };
    return [...m.entries()]
      .map(([t, rs]) => ({ team: t, rows: [...rs].sort(bySignal), worst: worstOf(rs), done: rs.filter((r) => r.status === "done").length }))
      .sort((a, b) => (team ? Number(b.team === team) - Number(a.team === team) : 0) || bySignal(a.rows[0], b.rows[0]) || order(a.team) - order(b.team));
  }, [all, teamList, team]);
  const whole = teamList.length > 0 && teamList.every((t) => groups.some((g) => g.team === t));
  const names = groups.map((g) => g.team);
  const reach = whole ? `전사 · ${names.length}개 부서` : names.length <= 3 ? names.join(" · ") : `${names.slice(0, 3).join(" · ")} 외 ${names.length - 3}곳`;
  const tone = all.length === 0 ? "unassigned" : done === all.length ? "done" : worstOf(all);

  return (
    <li className={`dcard t-${tone}` + (open ? " open" : "") + (extra ? " m-extra" : "")} id={`dc-${d.id}`}>
      <button
        className="dcard-hit" aria-expanded={open}
        onClick={() => {
          onToggle();
          if (!open) setTimeout(() => document.getElementById(`dc-${d.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 30);
        }}
      >
        <DirThumb d={d} rows={all} teamOrder={teamList} />
        <span className="dcard-top">
          <KindChip d={d} />
          <span className="dcard-date">{mdLabel(d.issued_on)}</span>
          <span className="dcard-tog" aria-hidden="true">{open ? "접기" : "트리 보기"}</span>
        </span>
        <span className="dcard-title">{d.title}</span>
        <span className="dcard-reach">
          <span className="dcard-dots" aria-hidden="true">
            {groups.map((g) => <i key={g.team} className={"s-" + (g.done === g.rows.length ? "done" : g.worst)} title={`${g.team} · ${SIG_WORD[g.done === g.rows.length ? "done" : g.worst]}`} />)}
          </span>
          <span>{all.length ? reach : "담당 부서 없음"}</span>
        </span>
        <span className="dcard-prog">
          <span className="dl-bar" aria-label={`완료 ${done}/${all.length}`}><i style={{ width: all.length ? `${(done / all.length) * 100}%` : 0 }} /></span>
          <span className="mono sm">완료 {done}/{all.length}</span>
        </span>
        <span className="dcard-tags">
          {late > 0 && <span className="sig late"><i aria-hidden="true" />지연 {late}</span>}
          {soon > 0 && <span className="sig soon"><i aria-hidden="true" />임박 {soon}</span>}
          {wait > 0 && <span className="sig reported"><i aria-hidden="true" />확인 대기 {wait}</span>}
          {need > 0 && <span className="sig unassigned"><i aria-hidden="true" />배정 필요 {need}</span>}
          {noDue > 0 && <span className="sig unassigned"><i aria-hidden="true" />기한 미정 {noDue}</span>}
          {all.length > 0 && done === all.length && <span className="sig done"><i aria-hidden="true" />모두 완료</span>}
        </span>
      </button>

      {open && (
        <div className="dtree">
          <div className="dt-root">
            <span className="dt-ic" aria-hidden="true">📜</span>
            <div className="dt-rb">
              <b>지시 원문</b>
              <small>{[mdLabel(d.issued_on), d.issued_by, SOURCE_LABEL[d.source]].filter(Boolean).join(" · ")}</small>
              {d.body && <p className="desc">{d.body}</p>}
              <div className="frow sm">
                {d.source_url && <a className="lnk" href={d.source_url} target="_blank" rel="noreferrer">원문 열기 ↗</a>}
                {canEdit(d) && <button className="lnk" onClick={() => openForm({ directive: d })}>지시 수정·담당 배정</button>}
              </div>
            </div>
          </div>
          {groups.length === 0 ? <Empty>아직 담당이 없습니다. 「지시 수정·담당 배정」에서 부서·담당자·기한을 넣어 주세요.</Empty> : (
            <ul className={"dt-teams" + (allTeams ? "" : " m-cut")}>
              {groups.map((g) => {
                const s = g.done === g.rows.length ? "done" : g.worst;
                return (
                  <li key={g.team} className={"dt-team" + (team && g.team === team ? " mine" : "")}>
                    <div className={"dt-tn s-" + s}>
                      <i aria-hidden="true" />
                      <span><b>{g.team}</b><small>{SIG_WORD[s]} · 완료 {g.done}/{g.rows.length}</small></span>
                    </div>
                    <ul className="dt-leaves">
                      {g.rows.map((r) => <TreeLeaf key={r.id} r={r} />)}
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
          {groups.length > 5 && (
            <button className="dg-more dt-more" onClick={() => setAllTeams(!allTeams)}>{allTeams ? "부서 접기" : `${groups.length - 5}개 부서 더 보기`}</button>
          )}
          <div className="dt-foot">
            <span className="muted sm dt-help">담당을 누르면 자세히 보고 보고·연장·독려를 할 수 있어요.</span>
            <button className="btn ghost sm" onClick={onToggle}>접기</button>
          </div>
        </div>
      )}
    </li>
  );
}

function TreeLeaf({ r }: { r: Row }) {
  const { openRow } = useDir();
  const has = Boolean(r.assignee_name || r.assignee_email);
  return (
    <li className="dt-leaf">
      <button className={"dt-ln s-" + r.sig.s} onClick={() => openRow(r.id)} title={r.criteria ?? undefined}>
        <span className={"dt-who" + (has ? "" : " none")}>{personName(r)}</span>
        <span className="dt-cr">{r.criteria ?? ""}</span>
        <span className="dt-meta">
          {r.due_on && <span>기한 {mdLabel(r.due_on)}{r.ext_count > 0 && ` (연장 ${r.ext_count}회)`}</span>}
          {r.reported_at && <span>보고 {mdLabel(kstDate(r.reported_at))}</span>}
          {r.nudge_count > 0 && r.status !== "done" && <span className="rl-nudge">독려 {r.nudge_count}회</span>}
          {r.blocked && <span className="rl-block">막힘</span>}
        </span>
        {r.sig.s === "unassigned" && has ? <span className="sig unassigned"><i aria-hidden="true" />기한 미정</span> : <Sig r={r} />}
      </button>
    </li>
  );
}

// ── 내 할 일 ───────────────────────────────────────────────────────
export function MyWork() {
  const { rows, isMine, today, rules, openRow, openForm, me, askName } = useDir();
  const mine = rows.filter(isMine);
  const todo = mine.filter((r) => r.status === "open").sort(bySignal);
  const waiting = mine.filter((r) => r.status === "reported");
  const since = addDays(today, -30);
  const done = mine.filter((r) => r.status === "done" && r.done_at && kstDate(r.done_at) >= since);
  const nudged = todo.filter((r) => r.nudge_count > 0);
  const late = todo.filter((r) => r.sig.s === "late").length;
  const score = scoreOf(mine, kindOfRow, today, rules);

  if (!me) {
    return (
      <section className="panel dstart">
        <Sprout size={72} />
        <h2>내 이름을 먼저 정해 주세요.</h2>
        <p className="muted">로그인 대신 이 브라우저에 이름을 기억합니다. 담당자 이름과 같은 일이 「내 할 일」에 모입니다.</p>
        <p><button className="btn" onClick={askName}>내 이름 정하기</button></p>
      </section>
    );
  }

  return (
    <>
      <div className="ptitle sub">
        <div className="pt-l">
          <h2>{me.name} 님의 할 일{me.team && <small className="muted"> · {me.team}</small>}</h2>
          <span className="muted sm">담당자 이름이 내 이름과 같은 일이 모입니다. 기한이 지나기 전에 완료 보고나 연장 요청을 남겨 주세요.</span>
        </div>
        <button className="btn ghost sm" onClick={() => openForm({ self: true })}>+ 내 업무 추가</button>
      </div>
      <div className="tiles">
        <Tile icon="run" n={todo.length} l="해야 할 일" />
        <Tile icon="late" n={late} l="지연" tone={late ? "bad" : undefined} s={late ? "오늘 처리해 주세요" : "지연 없음"} />
        <Tile icon="wait" n={waiting.length} l="확인 대기" s="책임자 확인 전" />
        <Tile icon="score" n={score.n ? score.score : "—"} l="내 이행 점수" s={score.n ? `최근 ${rules.score_weeks}주 · ${score.n}건 · 기한 내 ${pct(score.ontime)}` : "기한 도래 건 없음"} />
      </div>
      {nudged.length > 0 && (
        <div className="wnote warn">
          책임자가 <b>{nudged.length}건</b>을 독려했습니다: {nudged.map((r) => `「${r.d.title}」 ${r.nudge_count}회`).join(", ")}. 완료 보고나 연장 요청, 막힘 알리기 중 하나를 남겨 주세요.
        </div>
      )}
      <section className="panel">
        <div className="ph"><h2>해야 할 일 <small className="cnt">{todo.length}</small></h2></div>
        {todo.length === 0 ? <Empty>지금 해야 할 일이 없습니다.</Empty> : (
          <ul className="rls">
            {todo.map((r) => (
              <RowLine key={r.id} r={r} showTeam={false} extra={
                <>
                  <button className="btn sm" onClick={() => openRow(r.id, "report")}>완료 보고</button>
                  <button className="btn ghost sm" onClick={() => openRow(r.id, "extend")}>연장</button>
                  <button className="btn ghost sm" onClick={() => openRow(r.id, "block")}>{r.blocked ? "막힘 수정" : "막힘"}</button>
                </>
              } />
            ))}
          </ul>
        )}
      </section>
      {waiting.length > 0 && (
        <section className="panel">
          <div className="ph"><h2>확인 대기 <small className="cnt">{waiting.length}</small></h2><span className="muted sm">책임자가 확인하면 완료로 바뀝니다.</span></div>
          <ul className="rls">{waiting.map((r) => <RowLine key={r.id} r={r} showTeam={false} />)}</ul>
        </section>
      )}
      {done.length > 0 && (
        <section className="panel">
          <div className="ph"><h2>최근 30일 완료 <small className="cnt">{done.length}</small></h2></div>
          <ul className="rls">{done.map((r) => <RowLine key={r.id} r={r} showTeam={false} />)}</ul>
        </section>
      )}
    </>
  );
}

// ── 지시 대장 ──────────────────────────────────────────────────────
type StateF = "" | "late" | "open" | "done" | "unassigned";
export function Ledger({ team }: { team: string }) {
  const { directives, byDir } = useDir();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"" | Kind>("");
  const [st, setSt] = useState<StateF>("");
  const [limit, setLimit] = useState(60);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return directives.filter((d) => {
      const rs = (byDir.get(d.id) ?? []).filter((r) => !team || r.team === team);
      if (team && !rs.length) return false;
      if (kind && d.kind !== kind) return false;
      if (st === "late" && !rs.some((r) => r.sig.s === "late")) return false;
      if (st === "open" && !rs.some((r) => r.status !== "done")) return false;
      if (st === "done" && (!rs.length || rs.some((r) => r.status !== "done"))) return false;
      if (st === "unassigned" && rs.length && !rs.some((r) => r.sig.s === "unassigned")) return false;
      if (s) {
        const hay = [d.title, d.body, d.issued_by, ...rs.flatMap((r) => [r.team, r.assignee_name, r.assignee_email, r.criteria])]
          .filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [directives, byDir, team, q, kind, st]);

  return (
    <section className="board">
      <div className="bh">
        <h2>지시 대장 <small>{list.length}건</small></h2>
        <div className="tools">
          <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="지시·담당자·부서 검색" aria-label="검색" />
          <select value={kind} onChange={(e) => setKind(e.target.value as "" | Kind)} aria-label="구분">
            <option value="">구분 전체</option>
            {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
          <select value={st} onChange={(e) => setSt(e.target.value as StateF)} aria-label="상태">
            <option value="">상태 전체</option><option value="late">지연 있음</option><option value="open">진행 중</option>
            <option value="done">모두 완료</option><option value="unassigned">배정 필요</option>
          </select>
        </div>
      </div>
      {list.length === 0 ? <p className="bempty">조건에 맞는 지시가 없습니다.</p> : (
        <DirGroups list={list.slice(0, limit)} team={team} />
      )}
      {list.length > limit && <div className="foot"><button className="btn ghost sm" onClick={() => setLimit(limit + 60)}>더 보기 ({list.length - limit}건 남음)</button></div>}
    </section>
  );
}

// 휴대폰에서는 앞 5건만 보이고 「N건 더 보기」로 펼침 (PC는 전부 보임)
const CUT = 5;
function CutList({ n, children }: { n: number; children: React.ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className={"rls" + (all ? "" : " m-cut")}>{children}</ul>
      {n > CUT && (
        <button className="dg-more" onClick={() => setAll(!all)}>{all ? "접기" : `${n - CUT}건 더 보기`}</button>
      )}
    </>
  );
}

// ── 독려판 ─────────────────────────────────────────────────────────
export function NudgeBoard({ rows }: { rows: Row[] }) {
  const { rules, isLead, run, batch, openRow, today, teamList } = useDir();
  const [busy, setBusy] = useState("");
  const live = rows.filter((r) => r.status !== "done");
  const late = live.filter((r) => r.sig.s === "late").sort(bySignal);
  const reported = live.filter((r) => r.status === "reported");
  const ext = live.filter((r) => r.ext_due);
  const blocked = live.filter((r) => r.blocked);
  const unassigned = live.filter((r) => r.sig.s === "unassigned");
  const canNudge = (r: Row) => isLead(r.team) && !nudgedToday(r, today);

  async function nudgeAll(list: Row[], key: string) {
    const targets = list.filter(canNudge);
    if (!targets.length) return;
    setBusy(key);
    await batch(targets.map((r) => ({ fn: "dir_nudge", args: { p_id: r.id } })), (ok) => `${ok}건을 독려했습니다.`);
    setBusy("");
  }

  const stages: Stage[] = [4, 3, 2, 1];
  const stageHelp: Record<number, string> = {
    4: `${rules.company_days}일 이상 · 전사 장기 지연으로 공유`,
    3: `${rules.boss_days}일 이상 · 본부장 주간 보고에 자동으로 올라갑니다`,
    2: `${rules.dept_days}일 이상 · 부서 지연 명단`,
    1: `기한을 넘긴 일`,
  };
  const teamLate = teamList
    .map((t) => ({ t, list: late.filter((r) => r.team === t) }))
    .filter((x) => x.list.length)
    .sort((a, b) => b.list.length - a.list.length);

  const nudgeBtn = (r: Row) =>
    isLead(r.team) ? (
      <button className="btn sm" disabled={!canNudge(r) || busy !== ""} onClick={() => run("dir_nudge", { p_id: r.id }, `${personName(r)} 님을 독려했습니다.`)}>
        {nudgedToday(r, today) ? "오늘 독려함" : "독려"}
      </button>
    ) : null;

  return (
    <>
      <section className="panel ladder">
        <div className="ph"><h2>늦어지면 한 계단씩</h2><span className="muted sm">기본값이며 관리 › 운영 규칙에서 바꿀 수 있어요.</span></div>
        <ol className="ld">
          {[
            { k: "1", t: "담당자", s: rules.dm_on ? `만기 ${rules.dm_before_days}일 전부터 센스톡 알림 · 화면이 빨개짐` : "화면이 빨개지고 「내 할 일」 맨 위에", n: late.filter((r) => r.sig.stage === 1).length },
            { k: "2", t: `${rules.dept_days}일 · 부서`, s: "부서 전체가 보는 지연 명단", n: late.filter((r) => r.sig.stage === 2).length },
            { k: "3", t: `${rules.boss_days}일 · 본부장`, s: "본부장 주간 보고에 자동 포함", n: late.filter((r) => r.sig.stage === 3).length },
            { k: "4", t: `${rules.company_days}일 · 전사`, s: "현황 첫 화면 장기 지연", n: late.filter((r) => r.sig.stage === 4).length },
          ].map((x) => (
            <li key={x.k} className={"ld-s s" + x.k + (x.n ? " has" : "")}>
              <b>{x.t}</b><small>{x.s}</small><span className="ld-n">{x.n}건</span>
            </li>
          ))}
        </ol>
        <p className="muted sm ld-help">「독려」를 누르면 담당자의 「내 할 일」 맨 위에 독려 표시가 뜨고 횟수가 쌓입니다(하루 한 번). 담당자는 사정이 있으면 연장 요청이나 막힘 알림을 남길 수 있어요.</p>
      </section>

      {(blocked.length > 0 || ext.length > 0) && (
        <section className="panel judge">
          <div className="ph"><h2>본부장 판단 필요 <small className="cnt">{blocked.length + ext.length}</small></h2><span className="muted sm">막힌 일과 연장 요청은 이 칸으로 바로 옵니다.</span></div>
          <CutList n={blocked.length + ext.length}>
            {blocked.map((r) => <RowLine key={"b" + r.id} r={r} extra={<span className="bnote">막힘 · {r.blocked}</span>} />)}
            {ext.map((r) => (
              <RowLine key={"e" + r.id} r={r} extra={
                <>
                  <span className="bnote ext">연장 {mdLabel(r.ext_due)}까지{r.ext_reason ? ` · ${r.ext_reason}` : ""}</span>
                  {isLead(r.team) && <button className="btn sm" onClick={() => run("dir_extend_decide", { p_id: r.id, p_ok: true }, `기한을 ${mdLabel(r.ext_due)}로 바꿨습니다.`)}>승인</button>}
                  {isLead(r.team) && <button className="btn ghost sm" onClick={() => run("dir_extend_decide", { p_id: r.id, p_ok: false }, "연장 요청을 거절했습니다.")}>거절</button>}
                </>
              } />
            ))}
          </CutList>
        </section>
      )}

      {teamLate.length > 0 && (
        <section className="panel">
          <div className="ph"><h2>부서 지연 명단</h2><span className="muted sm">지연이 많은 부서부터</span></div>
          <table className="dtable">
            <thead><tr><th>부서</th><th>지연</th><th>{STAGE_LABEL[2]}</th><th>{STAGE_LABEL[3]}</th><th>{STAGE_LABEL[4]}</th><th>담당자</th></tr></thead>
            <tbody>
              {teamLate.map(({ t, list }) => (
                <tr key={t}>
                  <th>{t}</th>
                  <td className="mono">{list.length}</td>
                  <td className="mono">{list.filter((r) => r.sig.stage === 2).length}</td>
                  <td className="mono">{list.filter((r) => r.sig.stage === 3).length}</td>
                  <td className="mono">{list.filter((r) => r.sig.stage === 4).length}</td>
                  <td>{[...new Set(list.map(personName))].join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {stages.map((s) => {
        const list = late.filter((r) => r.sig.stage === s);
        if (!list.length) return null;
        const n = list.filter(canNudge).length;
        return (
          <section key={s} className={"panel stage s" + s}>
            <div className="ph">
              <h2>{STAGE_LABEL[s]} <small className="cnt">{list.length}</small></h2>
              <span className="muted sm">{stageHelp[s]}</span>
              {n > 0 && (
                <button className="btn sm" disabled={busy !== ""} onClick={() => nudgeAll(list, "s" + s)}>
                  {busy === "s" + s ? "독려 중…" : `${n}건 모두 독려`}
                </button>
              )}
            </div>
            <CutList n={list.length}>{list.map((r) => <RowLine key={r.id} r={r} extra={nudgeBtn(r)} />)}</CutList>
          </section>
        );
      })}

      {reported.length > 0 && (
        <section className="panel">
          <div className="ph"><h2>완료 확인 대기 <small className="cnt">{reported.length}</small></h2><span className="muted sm">책임자가 확인하면 완료로 셉니다.</span></div>
          <CutList n={reported.length}>
            {reported.map((r) => (
              <RowLine key={r.id} r={r} extra={isLead(r.team) && (
                <>
                  <button className="btn sm" onClick={() => run("dir_confirm", { p_id: r.id, p_ok: true, p_note: null }, "완료로 확인했습니다.")}>확인</button>
                  <button className="btn ghost sm" onClick={() => openRow(r.id, "reject")}>보완 요청</button>
                </>
              )} />
            ))}
          </CutList>
        </section>
      )}

      {unassigned.length > 0 && (
        <section className="panel">
          <div className="ph"><h2>배정 필요 <small className="cnt">{unassigned.length}</small></h2><span className="muted sm">담당자나 기한이 비어 있어 지연을 셀 수 없습니다.</span></div>
          <CutList n={unassigned.length}>{unassigned.map((r) => <RowLine key={r.id} r={r} />)}</CutList>
        </section>
      )}

      {!late.length && !reported.length && !ext.length && !blocked.length && !unassigned.length && (
        <section className="panel"><Empty>지금 독려하거나 확인할 일이 없습니다.</Empty></section>
      )}
    </>
  );
}
