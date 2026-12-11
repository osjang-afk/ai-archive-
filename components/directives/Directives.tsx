"use client";
// 회장님 지시 이행 관리 — 로그인 없이 쓰는 독립 화면
// 화면: 현황 · 내 할 일 · 지시 대장 · 독려판 · 주간 보고 · 관리   (주소: #v=화면&t=부서)
// 누가 했는지는 이 브라우저에서 고른 「내 이름」으로 기록합니다. 운영 설정만 관리 열쇠가 필요합니다.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ThemeToggle from "@/components/ThemeToggle";
import type { DirData } from "@/lib/loadDir";
import { signalOf, type Assignment } from "@/lib/dir";
import { DirCtx, VIEWS, type Act, type Ctx, type FormInit, type Row, type View, type Who } from "./ctx";
import { Overview, MyWork, Ledger, NudgeBoard } from "./views";
import { WeeklyReport } from "./report";
import { Admin } from "./admin";
import { DirectiveForm } from "./form";
import { RowDrawer } from "./drawer";

const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  window.addEventListener("popstate", cb);
  return () => { window.removeEventListener("hashchange", cb); window.removeEventListener("popstate", cb); };
};
const hashSnap = () => window.location.hash;
const parseHash = (h: string) => {
  const p = new URLSearchParams(h.replace(/^#/, ""));
  return { v: (p.get("v") ?? "") as View, t: p.get("t") ?? "" };
};

// 이 브라우저에 기억하는 값 (내 이름, 관리 열쇠)
const ME = "dir.me", KEY = "dir.adminKey", EVT = "dir.local";
const readLocal = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const writeLocal = (k: string, v: string) => {
  try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch {}
  window.dispatchEvent(new Event(EVT));
};
const subscribeLocal = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(EVT, cb);
  return () => { window.removeEventListener("storage", cb); window.removeEventListener(EVT, cb); };
};
const parseWho = (raw: string): Who | null => {
  try { const v = JSON.parse(raw); return v && typeof v.name === "string" && v.name ? { name: v.name, team: v.team ?? "" } : null; } catch { return null; }
};

// 이름이 있어야 하는 함수, 관리 열쇠가 있어야 하는 함수
const ACTOR_FNS = new Set(["dir_report", "dir_confirm", "dir_reopen", "dir_extend", "dir_extend_decide", "dir_block", "dir_nudge", "dir_intake_reject"]);
const KEY_FNS = new Set(["dir_delete", "dir_token_new", "dir_token_clear", "dir_set_rules", "dir_lead_set"]);

export default function Directives({ directives, assignments, intake, leads, rules, teamList, loadError, today }: DirData) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [pending, startTransition] = useTransition();
  const refresh = useCallback(() => startTransition(() => router.refresh()), [router]);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const meRaw = useSyncExternalStore(subscribeLocal, () => readLocal(ME), () => "");
  const me = useMemo(() => parseWho(meRaw), [meRaw]);
  const adminKey = useSyncExternalStore(subscribeLocal, () => readLocal(KEY), () => "");
  const [okKey, setOkKey] = useState("");
  const isAdmin = Boolean(adminKey) && okKey === adminKey;
  useEffect(() => {
    if (!adminKey) return;
    let live = true;
    supabase.rpc("dir_admin_check", { p_key: adminKey }).then(({ data }) => {
      if (!live) return;
      if (data === true) setOkKey(adminKey);
      else { writeLocal(KEY, ""); setToast("관리 열쇠가 맞지 않습니다."); }
    });
    return () => { live = false; };
  }, [adminKey, supabase]);
  const [naming, setNaming] = useState(false);

  const hash = useSyncExternalStore(subscribeHash, hashSnap, () => "");
  const { v: hv, t: ht } = parseHash(hash);
  const view: View = VIEWS.some((x) => x.v === hv) ? hv : "overview";
  const team = teamList.includes(ht) ? ht : "";

  const go = useCallback((v: View, t?: string) => {
    const p = new URLSearchParams();
    if (v !== "overview") p.set("v", v);
    const tt = t === undefined ? team : t;
    if (tt) p.set("t", tt);
    const s = p.toString();
    window.history.pushState(null, "", s ? "#" + s : window.location.pathname);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    window.scrollTo({ top: 0 });
  }, [team]);

  const dirMap = useMemo(() => new Map(directives.map((d) => [d.id, d])), [directives]);
  const rows: Row[] = useMemo(
    () =>
      assignments.flatMap((a) => {
        const d = dirMap.get(a.directive_id);
        return d ? [{ ...a, d, sig: signalOf(a, today, rules) }] : [];
      }),
    [assignments, dirMap, today, rules],
  );
  const byDir = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) (m.get(r.directive_id) ?? m.set(r.directive_id, []).get(r.directive_id)!).push(r);
    return m;
  }, [rows]);

  const [openId, setOpenId] = useState<string | null>(null);
  const [openAct, setOpenAct] = useState<Act>("");
  const [form, setForm] = useState<FormInit | null>(null);

  const isMine = useCallback(
    (a: Assignment) => Boolean(me && a.assignee_name && a.assignee_name.trim() === me.name && (!me.team || a.team === me.team)),
    [me],
  );

  const rpc = useCallback(
    async (fn: string, args: Record<string, unknown>) => {
      let a = args;
      if (ACTOR_FNS.has(fn) || fn === "dir_save") {
        if (!me) { setNaming(true); return { data: null, error: "먼저 오른쪽 위에서 내 이름을 정해 주세요." }; }
        a = fn === "dir_save" ? { p: { ...(args.p as object), actor: me.name } } : { ...args, p_actor: me.name };
      }
      if (KEY_FNS.has(fn)) a = { ...a, p_key: adminKey };
      const { data, error } = await supabase.rpc(fn, a);
      return { data, error: error ? error.message || "처리하지 못했습니다." : "" };
    },
    [supabase, me, adminKey],
  );
  const run = useCallback(
    async (fn: string, args: Record<string, unknown>, ok: string) => {
      const { error } = await rpc(fn, args);
      setToast(error || ok);
      if (!error) refresh();
      return !error;
    },
    [rpc, refresh],
  );
  const batch = useCallback(
    async (calls: { fn: string; args: Record<string, unknown> }[], ok: (n: number) => string) => {
      let n = 0, last = "";
      for (const c of calls) {
        const { error } = await rpc(c.fn, c.args);
        if (error) last = error; else n++;
      }
      setToast(ok(n) + (last ? ` (${calls.length - n}건은 처리하지 못함: ${last})` : ""));
      refresh();
      return n;
    },
    [rpc, refresh],
  );

  const ctx: Ctx = {
    today, rules, me, isAdmin, adminKey, teamList, leads, myTeams: teamList,
    isLead: () => true, isMine, canEdit: () => true, rows, byDir, directives, run, batch, rpc, go,
    notify: setToast,
    setAdminKey: (k) => writeLocal(KEY, k.trim()),
    askName: () => setNaming(true),
    openRow: (id, act = "") => { setOpenId(id); setOpenAct(act); },
    openForm: (init) => setForm(init),
  };

  // 부서를 고르면 그 부서 담당만 봅니다 (내 할 일·관리는 부서와 상관없음)
  const scoped = team ? rows.filter((r) => r.team === team) : rows;
  const mine = rows.filter((r) => isMine(r) && r.status !== "done");
  const myLate = mine.filter((r) => r.sig.s === "late").length;
  const waitN = rows.filter((r) => r.status === "reported" || r.ext_due).length;
  const openRow = openId ? rows.find((r) => r.id === openId) ?? null : null;
  const teamTabs = view !== "my" && view !== "admin";

  return (
    <DirCtx.Provider value={ctx}>
      <header className="gnb">
        <button className="home" onClick={() => go("overview", "")}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 11l2 2 4-4" /><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 17h8" /></svg>
          <span>회장님 지시 이행 관리</span>
        </button>
        <div className="gright">
          <button className="gbtn whoBtn" onClick={() => setNaming(true)}>
            {me ? <><b>{me.name}</b>{me.team && <span className="gl"> · {me.team}</span>} <u>바꾸기</u></> : <b>내 이름 정하기</b>}
          </button>
          {isAdmin && <span className="me">관리자</span>}
          <ThemeToggle />
        </div>
      </header>
      <div className="shell">
        <main>
          <div className="ptitle">
            <div className="pt-l">
              <h1>회장님 지시 이행 관리</h1>
              <span className="muted">회장님 지시와 개별 업무를 부서·담당자별로 배정하고, 기한·지연·완료를 자동으로 셉니다. 늦어지는 일은 독려판에 단계별로 올라옵니다.</span>
            </div>
            <button className="btn" onClick={() => setForm({})}>+ 지시 등록</button>
          </div>
          {loadError && <div className="wnote warn">{loadError}</div>}
          {!me && (
            <div className="dalert">
              <button className="dalert-b" onClick={() => setNaming(true)}>
                로그인은 필요 없습니다. <b>내 이름</b>만 정하면 「내 할 일」이 모이고, 보고·독려에 이름이 남습니다. <u>내 이름 정하기</u>
              </button>
            </div>
          )}

          {(myLate > 0 || waitN > 0) && view !== "my" && (
            <div className="dalert">
              {myLate > 0 && (
                <button className="dalert-b bad" onClick={() => go("my")}>
                  내 일 중 <b>{myLate}건</b>이 기한을 넘겼습니다. <u>내 할 일 보기</u>
                </button>
              )}
              {waitN > 0 && (
                <button className="dalert-b" onClick={() => go("nudge")}>
                  확인·연장 승인을 기다리는 일 <b>{waitN}건</b> <u>독려판에서 처리</u>
                </button>
              )}
            </div>
          )}

          <nav className="vtabs" aria-label="화면">
            {VIEWS.map((x) => (
              <button key={x.v} className={"vtab" + (view === x.v ? " on" : "")} aria-current={view === x.v ? "page" : undefined} onClick={() => go(x.v)}>
                {x.label}
                {x.v === "my" && mine.length > 0 && <span className={"vn" + (myLate ? " bad" : "")}>{mine.length}</span>}
                {x.v === "admin" && intake.length > 0 && <span className="vn">{intake.length}</span>}
              </button>
            ))}
            {pending && <span className="muted sm vload">새로 고치는 중…</span>}
          </nav>

          {teamTabs && (
            <nav className="dtabs" aria-label="부서 선택">
              <button className={"dtab" + (!team ? " on" : "")} aria-pressed={!team} onClick={() => go(view, "")}>
                전체<span className="dn">{rows.filter((r) => r.status !== "done").length}</span>
              </button>
              {teamList.map((t) => {
                const n = rows.filter((r) => r.team === t && r.status !== "done").length;
                const late = rows.some((r) => r.team === t && r.sig.s === "late");
                return (
                  <button key={t} className={"dtab" + (team === t ? " on" : "") + (n ? "" : " zero")} aria-pressed={team === t} onClick={() => go(view, t)}>
                    {t}<span className={"dn" + (late ? " late" : "")}>{n}</span>
                  </button>
                );
              })}
            </nav>
          )}

          <div className="stack dview">
            {view === "overview" && <Overview rows={scoped} team={team} />}
            {view === "my" && <MyWork />}
            {view === "list" && <Ledger team={team} />}
            {view === "nudge" && <NudgeBoard rows={scoped} />}
            {view === "report" && <WeeklyReport rows={scoped} team={team} />}
            {view === "admin" && <Admin intake={intake} />}
          </div>
        </main>
      </div>

      {openRow && <RowDrawer r={openRow} act={openAct} onAct={setOpenAct} onClose={() => setOpenId(null)} />}
      {form && <DirectiveForm init={form} onClose={() => setForm(null)} onSaved={(m) => { setForm(null); setToast(m); refresh(); }} />}
      {naming && (
        <NameModal me={me} teamList={teamList} rows={rows} onClose={() => setNaming(false)}
          onSave={(w) => { writeLocal(ME, w ? JSON.stringify(w) : ""); setNaming(false); setToast(w ? `${w.name} 님으로 기록합니다.` : "이름을 지웠습니다."); }} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </DirCtx.Provider>
  );
}

// 내 이름 고르기 — 담당자 이름과 같게 적으면 「내 할 일」에 모입니다
function NameModal({ me, teamList, rows, onClose, onSave }: {
  me: Who | null; teamList: string[]; rows: Row[]; onClose: () => void; onSave: (w: Who | null) => void;
}) {
  const [name, setName] = useState(me?.name ?? "");
  const [team, setTeam] = useState(me?.team ?? "");
  const known = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) if (r.assignee_name) m.set(r.assignee_name.trim(), r.team);
    return m;
  }, [rows]);
  return (
    <>
      <div className="mdl-scrim" onClick={onClose} />
      <form className="mdl" role="dialog" aria-modal="true" aria-labelledby="nm-t"
        onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave({ name: name.trim().slice(0, 40), team }); }}>
        <div className="mdl-h">
          <div><h2 id="nm-t">내 이름 정하기</h2><div className="mdl-sub">로그인 대신 이 브라우저에 기억합니다. 담당자 이름과 똑같이 적어야 「내 할 일」에 모입니다.</div></div>
          <button type="button" className="dw-x" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className="mdl-b">
          <label className="fld"><span>이름 *</span>
            <input type="text" list="nm-known" value={name} maxLength={40} autoFocus placeholder="예: 홍길동"
              onChange={(e) => { const v = e.target.value; setName(v); const t = known.get(v.trim()); if (t && !team) setTeam(t); }} />
            <datalist id="nm-known">{[...known.keys()].map((n) => <option key={n} value={n} />)}</datalist>
          </label>
          <label className="fld"><span>부서</span>
            <select value={team} onChange={(e) => setTeam(e.target.value)}>
              <option value="">부서 선택 (같은 이름이 여러 부서에 있을 때 구분)</option>
              {teamList.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        </div>
        <div className="mdl-f">
          <button className="btn" disabled={!name.trim()}>저장</button>
          <button type="button" className="btn ghost" onClick={onClose}>취소</button>
          {me && <button type="button" className="kdel" onClick={() => onSave(null)}>이름 지우기</button>}
        </div>
      </form>
    </>
  );
}
