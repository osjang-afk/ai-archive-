"use client";
// 담당 한 건 자세히 보기 + 권한에 맞는 행동(완료 보고·연장·막힘·확인·독려)
import { useEffect, useState } from "react";
import { KIND_LABEL, SOURCE_LABEL, STAGE_LABEL, addDays, mdLabel, personName } from "@/lib/dir";
import { Sig, nudgedToday, useDir, type Act, type Row } from "./ctx";

const fmt = (s: string | null) => (s ? new Date(s).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

export function RowDrawer({ r, act, onAct, onClose }: { r: Row; act: Act; onAct: (a: Act) => void; onClose: () => void }) {
  const { isMine, isLead, canEdit, openForm, run, today, isAdmin, rules, leads } = useDir();
  const mine = isMine(r), lead = isLead(r.team), open = r.status !== "done";
  const [url, setUrl] = useState(r.report_url ?? "");
  const [note, setNote] = useState(r.report_note ?? "");
  const [due, setDue] = useState(r.ext_due ?? (r.due_on && r.due_on > today ? addDays(r.due_on, 7) : addDays(today, 7)));
  const [reason, setReason] = useState("");
  const [block, setBlock] = useState(r.blocked ?? "");
  const [reject, setReject] = useState("");
  const [busy, setBusy] = useState(false);
  const [fullDesc, setFullDesc] = useState(false);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    document.body.classList.add("lock");
    return () => { document.removeEventListener("keydown", k); document.body.classList.remove("lock"); };
  }, [onClose]);

  async function go(fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(true);
    const done = await run(fn, args, ok);
    setBusy(false);
    if (done) onAct("");
  }

  const d = r.d;
  const teamLeads = leads.filter((l) => l.team === r.team).map((l) => (l.email.includes("@") ? l.email.split("@")[0] : l.email));
  const confirmer = rules.confirm_by === "issuer"
    ? `지시한 사람${d.issued_by ? ` (${d.issued_by})` : d.created_name ? ` (${d.created_name})` : ""}이 확인하면 완료`
    : `부서 책임자${teamLeads.length ? ` (${teamLeads.join(", ")})` : ""}가 확인하면 완료`;
  return (
    <>
      <div className="dw-scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="rd-t">
        <div className="dw-h">
          <div className="dw-top">
            <span className={"kchip " + d.kind}>{KIND_LABEL[d.kind]}</span>
            <Sig r={r} />
            {r.sig.stage > 0 && <span className="chip">{STAGE_LABEL[r.sig.stage]}</span>}
            <button className="dw-x" onClick={onClose} aria-label="닫기">✕</button>
          </div>
          <h2 id="rd-t">{d.title}</h2>
          <div className="dw-meta">
            <span>{mdLabel(d.issued_on)} · {d.issued_by || "지시자 미기재"} · {SOURCE_LABEL[d.source]}{d.created_name ? ` · 올린 사람 ${d.created_name}` : ""}</span>
            {d.source_url && <a className="lnk" href={d.source_url} target="_blank" rel="noreferrer">원문 열기 ↗</a>}
          </div>
        </div>
        <div className="dw-b">
          {d.body && <p className={"desc" + (fullDesc ? "" : " m-clamp")}>{d.body}</p>}
          {d.body && d.body.length > 90 && (
            <button className="desc-more" onClick={() => setFullDesc(!fullDesc)}>{fullDesc ? "접기" : "원문 전체 보기"}</button>
          )}
          <dl className="vmeta">
            <dt>부서</dt><dd>{r.team}</dd>
            <dt>담당</dt><dd>{personName(r)}{r.assignee_email && <small className="muted"> {r.assignee_email}</small>}</dd>
            <dt>기한</dt><dd>{mdLabel(r.due_on)}{r.ext_count > 0 && <small className="muted"> 처음 {mdLabel(r.first_due)} · 연장 {r.ext_count}회</small>}</dd>
            {r.criteria && (<><dt>완료 기준</dt><dd>{r.criteria}</dd></>)}
            {r.nudge_count > 0 && (<><dt>독려</dt><dd>{r.nudge_count}회 · 마지막 {fmt(r.last_nudged_at)}</dd></>)}
            {(r.dm_count ?? 0) > 0 && (<><dt>센스톡 알림</dt><dd>{r.dm_count}회 · 마지막 {fmt(r.last_dm_at ?? null)}</dd></>)}
            {rules.confirm_required && (<><dt>완료 확인</dt><dd>{confirmer}</dd></>)}
            {r.reported_at && (<><dt>완료 보고</dt><dd>{fmt(r.reported_at)}{r.confirmed_by && <small className="muted"> · 확인 {r.confirmed_by.split("@")[0]}</small>}</dd></>)}
            {r.report_url && (<><dt>산출물</dt><dd><a className="lnk" href={r.report_url} target="_blank" rel="noreferrer">{r.report_url}</a></dd></>)}
            {r.report_note && (<><dt>결과</dt><dd>{r.report_note}</dd></>)}
          </dl>
          {r.reject_note && <div className="wnote warn">보완 요청: {r.reject_note}</div>}
          {r.blocked && <div className="wnote warn">막힘: {r.blocked}</div>}
          {r.ext_due && <div className="wnote">연장 요청: {mdLabel(r.ext_due)}까지 · {r.ext_reason}</div>}

          {(mine || lead) && open && (
            <div className="acts">
              <button className={"btn sm" + (act === "report" ? "" : " ghost")} onClick={() => onAct(act === "report" ? "" : "report")}>완료 보고</button>
              <button className={"btn sm" + (act === "extend" ? "" : " ghost")} onClick={() => onAct(act === "extend" ? "" : "extend")}>연장 요청</button>
              <button className={"btn sm" + (act === "block" ? "" : " ghost")} onClick={() => onAct(act === "block" ? "" : "block")}>{r.blocked ? "막힘 수정" : "막힘 알리기"}</button>
              {lead && (
                <button className="btn ghost sm" disabled={busy || nudgedToday(r, today)} onClick={() => go("dir_nudge", { p_id: r.id }, `${personName(r)} 님을 독려했습니다.`)}>
                  {nudgedToday(r, today) ? "오늘 독려함" : "독려"}
                </button>
              )}
            </div>
          )}

          {act === "report" && (
            <form className="actf" onSubmit={(e) => { e.preventDefault(); go("dir_report", { p_id: r.id, p_url: url, p_note: note }, rules.confirm_required ? "완료 보고를 올렸습니다. 책임자가 확인하면 완료로 바뀝니다." : "완료로 처리했습니다."); }}>
              <label className="fld"><span>산출물 링크</span><input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https:// (문서·사이트·센스톡 글)" maxLength={2000} /></label>
              <label className="fld"><span>결과 한 줄</span><input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="무엇을 했는지 한 줄로" /></label>
              <div className="frow"><button className="btn sm" disabled={busy}>보고하기</button><span className="muted sm">링크나 결과 중 하나는 적어 주세요.</span></div>
            </form>
          )}
          {act === "extend" && (
            <form className="actf" onSubmit={(e) => { e.preventDefault(); go("dir_extend", { p_id: r.id, p_due: due, p_reason: reason }, "연장을 요청했습니다. 독려판에서 승인하면 기한이 바뀝니다."); }}>
              <label className="fld"><span>새 기한</span><input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} required /></label>
              <label className="fld"><span>사유 *</span><input type="text" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required /></label>
              <div className="frow"><button className="btn sm" disabled={busy}>연장 요청</button></div>
            </form>
          )}
          {act === "block" && (
            <form className="actf" onSubmit={(e) => { e.preventDefault(); go("dir_block", { p_id: r.id, p_reason: block }, block.trim() ? "막힘을 알렸습니다." : "막힘을 풀었습니다."); }}>
              <label className="fld"><span>무엇이 막혔나요 (비우고 저장하면 풀림)</span><input type="text" value={block} onChange={(e) => setBlock(e.target.value)} maxLength={500} placeholder="예: 구매물류부 단가 회신 대기" /></label>
              <div className="frow"><button className="btn sm" disabled={busy}>저장</button></div>
            </form>
          )}

          {lead && r.status === "reported" && (
            <div className="actf">
              <b>완료 보고 확인</b>
              <div className="frow">
                <button className="btn sm" disabled={busy} onClick={() => go("dir_confirm", { p_id: r.id, p_ok: true, p_note: null }, "완료로 확인했습니다.")}>완료 확인</button>
                <button className="btn ghost sm" onClick={() => onAct(act === "reject" ? "" : "reject")}>보완 요청</button>
              </div>
              {act === "reject" && (
                <form className="frow" onSubmit={(e) => { e.preventDefault(); go("dir_confirm", { p_id: r.id, p_ok: false, p_note: reject }, "보완을 요청했습니다."); }}>
                  <input type="text" value={reject} onChange={(e) => setReject(e.target.value)} placeholder="무엇을 보완해야 하나요" maxLength={500} />
                  <button className="btn sm" disabled={busy}>보내기</button>
                </form>
              )}
            </div>
          )}
          {lead && r.ext_due && (
            <div className="frow">
              <button className="btn sm" disabled={busy} onClick={() => go("dir_extend_decide", { p_id: r.id, p_ok: true }, "연장을 승인했습니다.")}>연장 승인</button>
              <button className="btn ghost sm" disabled={busy} onClick={() => go("dir_extend_decide", { p_id: r.id, p_ok: false }, "연장 요청을 거절했습니다.")}>거절</button>
            </div>
          )}
          {lead && r.status === "done" && (
            <div className="frow"><button className="btn ghost sm" disabled={busy} onClick={() => go("dir_reopen", { p_id: r.id }, "다시 진행 중으로 돌렸습니다.")}>완료 되돌리기</button></div>
          )}

          <div className="frow sp-edit">
            {canEdit(d) && <button className="btn ghost sm" onClick={() => { onClose(); openForm({ directive: d }); }}>지시 수정·담당 배정</button>}
            {isAdmin && (
              <button className="kdel" disabled={busy} onClick={() => {
                if (confirm("이 지시와 모든 담당을 지울까요? 되돌릴 수 없습니다.")) go("dir_delete", { p_id: d.id }, "지시를 지웠습니다.").then(onClose);
              }}>지시 지우기</button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
