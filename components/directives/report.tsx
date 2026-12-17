"use client";
// 주간 보고 — 본부장님들과 함께 보는 한 장. 글로 복사하거나 인쇄합니다.
import { useMemo, useState } from "react";
import { KIND_LABEL, addDays, kstDate, mdLabel, monday, pct, personName, signalOf } from "@/lib/dir";
import { Empty, useDir, type Row } from "./ctx";
import { useTeamScores } from "./views";

export function WeeklyReport({ rows, team }: { rows: Row[]; team: string }) {
  const { today, rules, directives, byDir, notify } = useDir();
  // 월요일 아침 보고서는 지난주를 봅니다
  const [wk, setWk] = useState(() => addDays(monday(today), -7));
  const [allNew, setAllNew] = useState(false);
  const end = addDays(wk, 6);
  const asOf = end < today ? end : today;
  const isNow = wk === monday(today);
  const isLast = wk === addDays(monday(today), -7);
  const wkName = isNow ? "이번 주" : isLast ? "지난주" : `${mdLabel(wk)} 주`;

  const r = useMemo(() => {
    const at = rows.map((x) => ({ ...x, sig: signalOf(x, asOf, rules) }));
    const inWeek = (s: string | null) => Boolean(s && s >= wk && s <= end);
    const newDirs = directives.filter(
      (d) => inWeek(d.issued_on) && (!team || (byDir.get(d.id) ?? []).some((x) => x.team === team)),
    );
    const done = at.filter((x) => x.status === "done" && x.done_at && inWeek(kstDate(x.done_at)));
    const boss = at.filter((x) => x.status !== "done" && x.sig.stage >= 3).sort((a, b) => b.sig.late - a.sig.late);
    const late = at.filter((x) => x.status !== "done" && x.sig.s === "late");
    const blocked = rows.filter((x) => x.status !== "done" && x.blocked);
    const ext = rows.filter((x) => x.status !== "done" && x.ext_due);
    const dueNext = at
      .filter((x) => x.status === "open" && x.due_on && x.due_on > end && x.due_on <= addDays(end, 7))
      .sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? ""));
    late.sort((a, b) => b.sig.late - a.sig.late);
    return { newDirs, done, boss, late, blocked, ext, dueNext };
  }, [rows, asOf, rules, wk, end, directives, byDir, team]);
  const { ranked, small } = useTeamScores(rows, asOf);
  const scope = team || "전 부서";

  const line = (x: Row) => `- [${x.team}] ${x.d.title} · ${personName(x)} · 기한 ${mdLabel(x.due_on)}`;
  const text = [
    `[지시 이행 본부장 보고] ${scope} · ${mdLabel(wk)} ~ ${mdLabel(end)}${isNow ? ` (${mdLabel(today)} 현재)` : ""}`,
    ``,
    `■ 요약: ${wkName} 끝낸 일 ${r.done.length}건 · 늦은 일 ${r.late.length}건 · 막힌 일 ${r.blocked.length}건 · 판단 필요 ${r.ext.length + r.boss.length}건 · 새 지시 ${r.newDirs.length}건`,
    ``,
    `■ ${wkName} 끝낸 일`,
    ...(r.done.length ? r.done.map(line) : ["- 없음"]),
    ``,
    `■ 늦은 일`,
    ...(r.late.length ? r.late.map((x) => `${line(x)} · ${x.sig.late}일 지연${x.nudge_count ? ` · 독려 ${x.nudge_count}회` : ""}`) : ["- 없음"]),
    ``,
    `■ 막힌 일`,
    ...(r.blocked.length ? r.blocked.map((x) => `${line(x)} · ${x.blocked}`) : ["- 없음"]),
    ``,
    `■ 판단 필요 (연장 요청 · ${rules.boss_days}일 이상 지연)`,
    ...(r.ext.length + r.boss.length
      ? [...r.ext.map((x) => `${line(x)} · ${mdLabel(x.ext_due)}까지 연장 요청 · ${x.ext_reason ?? ""}`), ...r.boss.map((x) => `${line(x)} · ${x.sig.late}일 지연`)]
      : ["- 없음"]),
    ``,
    `■ 부서별 이행 점수 (최근 ${rules.score_weeks}주)`,
    ...ranked.map((x, i) => `${i + 1}. ${x.name} ${x.s.score}점 · 기한 내 ${pct(x.s.ontime)} · 완료 ${pct(x.s.done)} · 지연 ${x.late}건`),
    ...(small.length ? [`(표본 부족: ${small.map((x) => x.name).join(", ")})`] : []),
    ``,
    `■ 다음 주 마감`,
    ...(r.dueNext.length ? r.dueNext.map(line) : ["- 없음"]),
  ].join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      notify("보고 글을 복사했습니다. 메신저나 메일에 붙여 넣으세요.");
    } catch {
      notify("복사하지 못했습니다. 화면을 인쇄해 주세요.");
    }
  }

  return (
    <>
      <div className="rbar noprint">
        <div className="seg" role="group" aria-label="주 고르기">
          <button onClick={() => setWk(addDays(wk, -7))}>‹ 앞 주</button>
          <button className={isLast ? "on" : ""} onClick={() => setWk(addDays(monday(today), -7))}>지난주<span className="m-off"> · 월요일 보고서</span></button>
          <button className={isNow ? "on" : ""} onClick={() => setWk(monday(today))}>이번 주<span className="m-off"> (진행 중)</span></button>
          <button disabled={isNow} onClick={() => setWk(addDays(wk, 7))}>다음 주 ›</button>
        </div>
        <span className="muted sm rb-note">상태는 지금 기준, 지연 일수는 {mdLabel(asOf)} 기준입니다.</span>
        <span className="gap" />
        <button className="btn ghost sm" onClick={copy}>글로 복사</button>
        <button className="btn sm" onClick={() => window.print()}>인쇄 · PDF</button>
      </div>

      <section className="panel report">
        <div className="rh">
          <h2>지시 이행 본부장 보고서</h2>
          {isLast && <span className="chip rh-chip">매주 월요일 아침 {rules.report_hour}시에 저절로 만들어져요</span>}
          <span className="muted">{scope} · {mdLabel(wk)} ~ {mdLabel(end)}{isNow ? ` (${mdLabel(today)} 현재)` : ""}</span>
        </div>
        <div className="tiles">
          <div className="tile t-good"><div className="l">{wkName} 끝낸 일</div><div className="n">{r.done.length}</div></div>
          <div className={"tile" + (r.late.length ? " t-bad" : "")}><div className="l">늦은 일</div><div className="n">{r.late.length}</div><div className="s">본부장 보고 {r.boss.length}건</div></div>
          <div className={"tile" + (r.blocked.length ? " t-warn" : "")}><div className="l">막힌 일</div><div className="n">{r.blocked.length}</div></div>
          <div className="tile"><div className="l">판단 필요</div><div className="n">{r.ext.length + r.boss.length}</div><div className="s">연장 요청 {r.ext.length} · 장기 지연 {r.boss.length}</div></div>
        </div>

        <h3>{wkName} 끝낸 일</h3>
        <List list={r.done} note={(x) => (x.report_url ? <a href={x.report_url} target="_blank" rel="noreferrer">산출물 ↗</a> : x.report_note ?? "")} />

        <h3>늦은 일</h3>
        <List list={r.late} note={(x) => `${x.sig.late}일 지연${x.nudge_count ? ` · 독려 ${x.nudge_count}회` : ""}`} />

        <h3>막힌 일</h3>
        <List list={r.blocked} note={(x) => x.blocked} />

        <h3>판단 필요 <small className="muted">연장 요청 · {rules.boss_days}일 이상 지연</small></h3>
        <List list={[...r.ext, ...r.boss.filter((x) => !x.ext_due)]} note={(x) => (x.ext_due ? `${mdLabel(x.ext_due)}까지 연장 요청 · ${x.ext_reason ?? ""}` : `${x.sig.late}일 지연${x.blocked ? ` · 막힘: ${x.blocked}` : ""}`)} />

        <h3>부서별 이행 점수 <small className="muted">최근 {rules.score_weeks}주</small></h3>
        {ranked.length ? (
          <table className="dtable">
            <thead><tr><th>순위</th><th>부서</th><th>점수</th><th>기한 내</th><th>완료율</th><th>평균 지연</th><th>지연 중</th><th>건수</th></tr></thead>
            <tbody>
              {ranked.map((x, i) => (
                <tr key={x.key}>
                  <td className="mono">{i + 1}</td><th>{x.name}</th><td className="mono"><b>{x.s.score}</b></td>
                  <td className="mono">{pct(x.s.ontime)}</td><td className="mono">{pct(x.s.done)}</td>
                  <td className="mono">{x.s.avgLate ? `${x.s.avgLate.toFixed(1)}일` : "—"}</td>
                  <td className="mono">{x.late}</td><td className="mono">{x.s.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>아직 점수를 낼 만큼 기한이 지난 일이 없습니다.</Empty>}
        {small.length > 0 && <p className="muted sm">표본 부족: {small.map((x) => x.name).join(", ")}</p>}

        <h3>다음 주 마감</h3>
        <List list={r.dueNext} />

        {r.newDirs.length > 0 && (
          <>
            <h3>{wkName} 새 지시</h3>
            <ul className={"rnew" + (allNew ? "" : " m-cut")}>{r.newDirs.map((d) => <li key={d.id}><span className={"kdot " + d.kind} />{d.title} <small className="muted">{mdLabel(d.issued_on)}{d.issued_by ? ` · ${d.issued_by}` : ""}</small></li>)}</ul>
            {r.newDirs.length > 5 && <button className="dg-more noprint" onClick={() => setAllNew(!allNew)}>{allNew ? "접기" : `${r.newDirs.length - 5}건 더 보기`}</button>}
          </>
        )}
      </section>
    </>
  );
}

function List({ list, note }: { list: Row[]; note?: (x: Row) => React.ReactNode }) {
  return list.length ? (
    <table className="dtable">
      <thead><tr><th>부서</th><th>지시</th><th>담당</th><th>기한</th>{note && <th>비고</th>}</tr></thead>
      <tbody>
        {list.map((x) => (
          <tr key={x.id}>
            <td>{x.team}</td>
            <td><span className={"kdot " + x.d.kind} title={KIND_LABEL[x.d.kind]} />{x.d.title}</td>
            <td>{personName(x)}</td>
            <td className="mono">{mdLabel(x.due_on)}</td>
            {note && <td>{note(x)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  ) : <Empty>없음</Empty>;
}
