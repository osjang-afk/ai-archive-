"use client";
// 지시 이행 — 회장님 지시가 부서·사람별로 어떻게 이행되는지 자동으로 관리합니다.
// 화면: 현황 · 내 할 일 · 지시 대장 · 독려판 · 주간 보고 · 관리   (주소: #v=화면&t=부서)
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Gnb, PAGES, SITE } from "@/components/shared";
import type { DirData } from "@/lib/loadDir";
import { signalOf, type Assignment, type Directive } from "@/lib/dir";
import { DirCtx, VIEWS, type Act, type Ctx, type FormInit, type Row, type View } from "./ctx";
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

export default function Directives(props: DirData) {
  const { me, signedIn, isAdmin, teamList, loadError } = props;
  return (
    <div>
      <Gnb page="directives" me={me} isAdmin={isAdmin} signedIn={signedIn} />
      <div className="shell">
        <main>
          <div className="crumb">
            <Link href="/">아이센스</Link><span aria-hidden="true">›</span>
            <Link href="/">{SITE}</Link><span aria-hidden="true">›</span>
            <span>{PAGES.directives.label}</span>
          </div>
          {!me ? (
            <section className="panel dgate">
              <h1>지시 이행</h1>
              {signedIn ? (
                <p>회사 계정(허용된 도메인)으로 로그인한 구성원만 볼 수 있습니다. 회사 메일 주소로 다시 로그인해 주세요.</p>
              ) : (
                <>
                  <p>회장님 지시와 부서별 이행 현황은 회사 구성원만 볼 수 있습니다. 회사 메일로 로그인해 주세요.</p>
                  <p><a className="btn" href="/login?next=/directives">회사 메일로 로그인</a></p>
                </>
              )}
            </section>
          ) : (
            <Board {...props} me={me} teamList={teamList} loadError={loadError} />
          )}
        </main>
      </div>
    </div>
  );
}

function Board({ directives, assignments, intake, leads, rules, teamList, me, isAdmin, loadError, today }: DirData & { me: NonNullable<DirData["me"]> }) {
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

  const hash = useSyncExternalStore(subscribeHash, hashSnap, () => "");
  const { v: hv, t: ht } = parseHash(hash);

  const myTeams = useMemo(
    () => (isAdmin ? teamList : [...new Set(leads.filter((l) => l.email === me.email).map((l) => l.team))]),
    [isAdmin, teamList, leads, me.email],
  );
  const leadSet = useMemo(() => new Set(myTeams), [myTeams]);
  const showAdmin = isAdmin || myTeams.length > 0;
  const view: View = VIEWS.some((x) => x.v === hv) && (hv !== "admin" || showAdmin) ? hv : "overview";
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

  const isMine = useCallback((a: Assignment) => Boolean(a.assignee_email && a.assignee_email.toLowerCase() === me.email), [me.email]);
  const isLead = useCallback((t: string) => leadSet.has(t), [leadSet]);
  const canEdit = useCallback(
    (d: Directive) =>
      isAdmin || (d.created_email ?? "").toLowerCase() === me.email || (byDir.get(d.id) ?? []).some((r) => leadSet.has(r.team)),
    [isAdmin, me.email, byDir, leadSet],
  );

  const rpc = useCallback(
    async (fn: string, args: Record<string, unknown>) => {
      const { data, error } = await supabase.rpc(fn, args);
      return { data, error: error ? error.message || "처리하지 못했습니다." : "" };
    },
    [supabase],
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
    today, rules, me, isAdmin, teamList, leads, myTeams, isLead, isMine, canEdit, rows, byDir, directives, run, batch, rpc, go,
    notify: setToast,
    openRow: (id, act = "") => { setOpenId(id); setOpenAct(act); },
    openForm: (init) => setForm(init),
  };

  // 부서를 고르면 그 부서 담당만 봅니다 (내 할 일·관리는 부서와 상관없음)
  const scoped = team ? rows.filter((r) => r.team === team) : rows;
  const mine = rows.filter((r) => isMine(r) && r.status !== "done");
  const myLate = mine.filter((r) => r.sig.s === "late").length;
  const needMe = rows.filter((r) => isLead(r.team) && (r.status === "reported" || r.ext_due)).length;
  const openRow = openId ? rows.find((r) => r.id === openId) ?? null : null;
  const teamTabs = view !== "my" && view !== "admin";

  return (
    <DirCtx.Provider value={ctx}>
      <div className="ptitle">
        <div className="pt-l">
          <h1>지시 이행</h1>
          <span className="muted">회장님 지시와 개별 업무를 부서·담당자별로 배정하고, 기한·지연·완료를 자동으로 셉니다. 늦어지는 일은 독려판에 단계별로 올라옵니다.</span>
        </div>
        <button className="btn" onClick={() => setForm({ self: myTeams.length === 0 })}>+ 지시 등록</button>
      </div>
      {loadError && <div className="wnote warn">{loadError}</div>}

      {(myLate > 0 || needMe > 0) && view !== "my" && (
        <div className="dalert">
          {myLate > 0 && (
            <button className="dalert-b bad" onClick={() => go("my")}>
              내 일 중 <b>{myLate}건</b>이 기한을 넘겼습니다. <u>내 할 일 보기</u>
            </button>
          )}
          {needMe > 0 && (
            <button className="dalert-b" onClick={() => go("nudge")}>
              확인·승인을 기다리는 일 <b>{needMe}건</b> <u>독려판에서 처리</u>
            </button>
          )}
        </div>
      )}

      <nav className="vtabs" aria-label="지시 이행 화면">
        {VIEWS.filter((x) => x.v !== "admin" || showAdmin).map((x) => (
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
        {view === "admin" && showAdmin && <Admin intake={intake} />}
      </div>

      {openRow && <RowDrawer r={openRow} act={openAct} onAct={setOpenAct} onClose={() => setOpenId(null)} />}
      {form && <DirectiveForm init={form} onClose={() => setForm(null)} onSaved={(m) => { setForm(null); setToast(m); refresh(); }} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </DirCtx.Provider>
  );
}
