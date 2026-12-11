"use client";
// 관리 — 수집 후보 승인 · 운영 규칙 · 부서 책임자 · 수집 열쇠
import { useState } from "react";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { DEFAULT_RULES, KIND_LABEL, SOURCE_LABEL, mdLabel, type Intake, type Rules } from "@/lib/dir";
import { Empty, useDir } from "./ctx";

export function Admin({ intake }: { intake: Intake[] }) {
  const { isAdmin } = useDir();
  return (
    <>
      <IntakeList list={intake} />
      <AdminKey />
      {isAdmin && <LeadsAdmin />}
      {isAdmin && <RulesAdmin />}
      {isAdmin && <TokenAdmin />}
    </>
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

function IntakeList({ list }: { list: Intake[] }) {
  const { openForm, run } = useDir();
  return (
    <section className="panel">
      <div className="ph">
        <h2>수집 후보 <small className="cnt">{list.length}</small></h2>
        <span className="muted sm">센스톡 과업·회장님 메시지·회의록에서 자동으로 모은 지시 후보입니다. 승인하면 지시 대장에 올라갑니다.</span>
      </div>
      {list.length === 0 ? <Empty>확인할 후보가 없습니다.</Empty> : (
        <ul className="rls">
          {list.map((i) => (
            <li key={i.id} className="rl intake">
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
              </div>
              <span className="rl-x">
                <button className="btn sm" onClick={() => openForm({ intake: i })}>승인·배정</button>
                <button className="btn ghost sm" onClick={() => run("dir_intake_reject", { p_id: i.id }, "후보를 거절했습니다.")}>거절</button>
              </span>
            </li>
          ))}
        </ul>
      )}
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
    </section>
  );
}
