"use client";
// 지시 등록·수정 양식 (담당 배정까지 한 번에). 책임자가 아니면 「나에게 맡긴 개별 업무」만 올립니다.
import { useEffect, useMemo, useState } from "react";
import { KIND_LABEL, SOURCE_LABEL, addDays, type Kind, type Source } from "@/lib/dir";
import { useDir } from "./ctx";
import type { FormInit } from "./ctx";

type ARow = { key: string; id?: string; team: string; assignee_name: string; assignee_email: string; due_on: string; criteria: string };
const blank = (team = ""): ARow => ({ key: crypto.randomUUID(), team, assignee_name: "", assignee_email: "", due_on: "", criteria: "" });
const EMAIL = /^[^@\s]+@[^@\s]+$/;

export function DirectiveForm({ init, onClose, onSaved }: { init: FormInit; onClose: () => void; onSaved: (m: string) => void }) {
  const { me, myTeams, teamList, isLead, byDir, rows: allRows, rpc, today } = useDir();
  const d = init.directive ?? null;
  const it = init.intake ?? null;
  const leadMode = myTeams.length > 0 && !init.self;
  const existing = useMemo(() => (d ? byDir.get(d.id) ?? [] : []), [d, byDir]);
  // 내가 고칠 수 있는 담당과 그렇지 않은 담당
  const canTouch = (team: string, email: string | null) => isLead(team) || (!leadMode && (email ?? "").toLowerCase() === me.email);
  const readOnly = existing.filter((r) => !canTouch(r.team, r.assignee_email));

  const [kind, setKind] = useState<Kind>(leadMode ? d?.kind ?? it?.kind ?? "chairman" : "task");
  const [title, setTitle] = useState(d?.title ?? it?.title ?? "");
  const [body, setBody] = useState(d?.body ?? it?.excerpt ?? "");
  const [source, setSource] = useState<Source>(d?.source ?? it?.source ?? "direct");
  const [sourceUrl, setSourceUrl] = useState(d?.source_url ?? it?.source_url ?? "");
  const [issuedBy, setIssuedBy] = useState(d?.issued_by ?? it?.issued_by ?? (leadMode ? "회장님" : ""));
  const [issuedOn, setIssuedOn] = useState(d?.issued_on ?? it?.issued_on ?? today);
  const myTeamGuess = useMemo(() => {
    try { return localStorage.getItem("aiArchive.team") ?? ""; } catch { return ""; }
  }, []);
  const [rows, setRows] = useState<ARow[]>(() => {
    if (d) {
      const mineRows = existing.filter((r) => canTouch(r.team, r.assignee_email)).map((r) => ({
        key: r.id, id: r.id, team: r.team, assignee_name: r.assignee_name ?? "", assignee_email: r.assignee_email ?? "",
        due_on: r.due_on ?? "", criteria: r.criteria ?? "",
      }));
      return mineRows.length || !leadMode ? mineRows : [blank(myTeams[0])];
    }
    if (!leadMode) return [{ ...blank(teamList.includes(myTeamGuess) ? myTeamGuess : ""), assignee_email: me.email, due_on: addDays(today, 7) }];
    if (it) {
      const t = it.team && isLead(it.team) ? it.team : myTeams.length === 1 ? myTeams[0] : "";
      return [{ ...blank(t), assignee_name: it.assignee_name ?? "", assignee_email: it.assignee_email ?? "", due_on: it.due_on ?? "" }];
    }
    return [blank(myTeams.length === 1 ? myTeams[0] : "")];
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [busy, onClose]);

  // 부서별로 이미 아는 담당자 (이름 → 메일) — 이름을 고르면 메일이 채워집니다
  const people = useMemo(() => {
    const m = new Map<string, Map<string, string>>();
    for (const r of allRows) {
      if (!r.assignee_name) continue;
      const t = m.get(r.team) ?? m.set(r.team, new Map()).get(r.team)!;
      if (r.assignee_email || !t.has(r.assignee_name)) t.set(r.assignee_name, r.assignee_email ?? "");
    }
    return m;
  }, [allRows]);
  const teamOpts = leadMode ? myTeams : teamList;

  const set = (key: string, patch: Partial<ARow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!title.trim()) return setErr("지시 내용(제목)을 적어 주세요.");
    if (sourceUrl.trim() && !/^https:\/\//i.test(sourceUrl.trim())) return setErr("원문 링크는 https:// 로 시작해야 합니다.");
    for (const r of rows) {
      if (!r.team) return setErr("담당마다 부서를 골라 주세요.");
      if (r.assignee_email.trim() && !EMAIL.test(r.assignee_email.trim())) return setErr(`메일 주소가 올바르지 않습니다: ${r.assignee_email}`);
    }
    if (!leadMode && !rows.length) return setErr("담당을 한 줄 넣어 주세요.");
    const p = {
      id: d?.id ?? "", title: title.trim(), body, kind: leadMode ? kind : "task", source, source_url: sourceUrl.trim(),
      issued_by: issuedBy, issued_on: issuedOn, intake_id: it?.id ?? "",
      assignments: rows.map((r) => ({
        id: r.id ?? "", team: r.team, assignee_name: r.assignee_name, assignee_email: leadMode ? r.assignee_email.trim() : me.email,
        due_on: r.due_on, criteria: r.criteria,
      })),
    };
    setBusy(true);
    const { error } = await rpc("dir_save", { p });
    setBusy(false);
    if (error) return setErr(error);
    onSaved(d ? "지시를 고쳤습니다." : it ? "후보를 승인해 지시로 등록했습니다." : leadMode ? "지시를 등록했습니다." : "내 업무를 추가했습니다.");
  }

  const heading = d ? "지시 수정 · 담당 배정" : it ? "수집 후보 승인" : leadMode ? "지시 등록" : "내 업무 추가";
  return (
    <>
      <div className="mdl-scrim" onClick={() => !busy && onClose()} />
      <form className="mdl wide" role="dialog" aria-modal="true" aria-labelledby="df-t" onSubmit={save} noValidate>
        <div className="mdl-h">
          <div>
            <h2 id="df-t">{heading}</h2>
            <div className="mdl-sub">
              {leadMode
                ? `${myTeams.length === teamList.length ? "전 부서" : myTeams.join(", ")}에 담당을 배정할 수 있습니다. 담당자와 기한이 있어야 지연을 셉니다.`
                : "부서 책임자가 아니면 나에게 맡긴 개별 업무만 올릴 수 있습니다. 회장님 지시는 부서 책임자가 배정합니다."}
            </div>
          </div>
          <button type="button" className="dw-x" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className="mdl-b">
          {it?.excerpt && <div className="wnote">원문: {it.excerpt}</div>}
          {leadMode && (
            <div className="seg" role="group" aria-label="구분">
              {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
                <button type="button" key={k} className={kind === k ? "on" : ""} aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>
              ))}
            </div>
          )}
          <label className="fld"><span>지시 내용 (한 줄) *</span>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus placeholder="예: 가맹점 POS 매출 자동 집계 보고서 만들기" />
          </label>
          <label className="fld"><span>자세한 내용</span>
            <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} placeholder="지시 원문, 배경, 참고 사항" />
          </label>
          <div className="fgrid">
            <label className="fld"><span>출처</span>
              <select value={source} onChange={(e) => setSource(e.target.value as Source)}>
                {(Object.keys(SOURCE_LABEL) as Source[]).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
              </select>
            </label>
            <label className="fld"><span>지시한 분</span><input type="text" value={issuedBy} onChange={(e) => setIssuedBy(e.target.value)} maxLength={40} placeholder="회장님" /></label>
            <label className="fld"><span>지시일</span><input type="date" value={issuedOn} onChange={(e) => setIssuedOn(e.target.value)} /></label>
          </div>
          <label className="fld"><span>원문 링크</span><input type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https:// (센스톡 메시지·회의록)" maxLength={2000} /></label>

          <div className="fld">
            <span>담당 {leadMode ? "(부서·담당자·기한)" : ""}</span>
            <div className="arows">
              {rows.map((r) => {
                const known = people.get(r.team);
                return (
                  <div key={r.key} className="arow">
                    <select value={r.team} onChange={(e) => set(r.key, { team: e.target.value })} aria-label="부서">
                      <option value="">부서 선택</option>
                      {teamOpts.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <input type="text" list={"pp-" + r.key} value={r.assignee_name} maxLength={40} placeholder="담당자 이름" aria-label="담당자 이름"
                      onChange={(e) => {
                        const v = e.target.value, em = known?.get(v);
                        set(r.key, leadMode && em !== undefined && !r.assignee_email ? { assignee_name: v, assignee_email: em } : { assignee_name: v });
                      }} />
                    {known && <datalist id={"pp-" + r.key}>{[...known.keys()].map((n) => <option key={n} value={n} />)}</datalist>}
                    {leadMode ? (
                      <input type="email" value={r.assignee_email} maxLength={120} placeholder="담당자 메일 (내 할 일에 뜸)" aria-label="담당자 메일"
                        onChange={(e) => set(r.key, { assignee_email: e.target.value })} />
                    ) : (
                      <input type="email" value={me.email} disabled aria-label="담당자 메일" />
                    )}
                    <input type="date" value={r.due_on} min={r.id ? undefined : today} onChange={(e) => set(r.key, { due_on: e.target.value })} aria-label="기한" />
                    <span className="aquick">
                      {[3, 7, 14].map((n) => <button type="button" key={n} className="lnk" onClick={() => set(r.key, { due_on: addDays(today, n) })}>+{n}일</button>)}
                    </span>
                    <input className="acrit" type="text" value={r.criteria} maxLength={300} placeholder="완료 기준 (무엇이 나오면 끝인가)" aria-label="완료 기준"
                      onChange={(e) => set(r.key, { criteria: e.target.value })} />
                    {leadMode && (
                      <button type="button" className="kdel" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label="이 담당 빼기">빼기</button>
                    )}
                  </div>
                );
              })}
              {leadMode && <button type="button" className="btn ghost sm" onClick={() => setRows((rs) => [...rs, blank(myTeams.length === 1 ? myTeams[0] : "")])}>+ 담당 추가</button>}
            </div>
          </div>
          {readOnly.length > 0 && (
            <div className="wnote">
              다른 부서 담당 {readOnly.length}건은 그 부서 책임자가 관리합니다: {readOnly.map((r) => `${r.team} ${r.assignee_name ?? ""}`).join(", ")}
            </div>
          )}
          {d && rows.length < existing.filter((r) => canTouch(r.team, r.assignee_email)).length && (
            <div className="wnote warn">저장하면 뺀 담당과 그 진행 기록이 지워집니다.</div>
          )}
          {err && <p className="err">{err}</p>}
        </div>
        <div className="mdl-f">
          <button className="btn" disabled={busy}>{busy ? "저장 중…" : it ? "승인하고 등록" : "저장"}</button>
          <button type="button" className="btn ghost" onClick={onClose}>취소</button>
        </div>
      </form>
    </>
  );
}
