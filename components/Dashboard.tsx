"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Category, Item } from "@/lib/types";
import TrendChart from "./TrendChart";

const PAL = ["#0E6E66", "#C2410C", "#1D5FD6", "#6B4FA0", "#8C5900", "#B42318", "#1F7A3E", "#5E6A7B"];
const BUCKET = "attachments";
const MAX_FILE = 50 * 1024 * 1024;
const VIEWS = { home: "대시보드", list: "전체 보관함", mine: "내 산출물" } as const;
type View = keyof typeof VIEWS;
type Sort = "new" | "old" | "title" | "team";
type Me = { id: string; email: string };

// me: 등록·수정할 수 있는 로그인 구성원. 없으면 둘러보기(읽기 전용) 모드입니다.
// teamList: 부서 목록(DB teams 표의 순서). 카테고리 안을 이 순서로 나눕니다.
type Props = { items: Item[]; categories: Category[]; teamList: string[]; me: Me | null; signedIn: boolean; isAdmin: boolean; loadError: string };

const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const hashView = (): View => {
  const h = window.location.hash.slice(1);
  return h in VIEWS ? (h as View) : "home";
};
// 로그인 없이 등록한 산출물의 수정 열쇠를 이 브라우저에 보관합니다. { 산출물id: 열쇠 }
const KEYS = "aiArchive.keys";
const keysSnapshot = () => {
  try { return localStorage.getItem(KEYS) || "{}"; } catch { return "{}"; }
};
const parseKeys = (raw: string): Record<string, string> => {
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : {}; } catch { return {}; }
};
const writeKey = (id: string, key: string | null) => {
  const k = parseKeys(keysSnapshot());
  if (key) k[id] = key; else delete k[id];
  try { localStorage.setItem(KEYS, JSON.stringify(k)); } catch {}
  window.dispatchEvent(new Event(KEYS));
};
const subscribeKeys = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(KEYS, cb);
  return () => { window.removeEventListener("storage", cb); window.removeEventListener(KEYS, cb); };
};
const ko = (a: string, b: string) => a.localeCompare(b, "ko");
const who = (i: Item) => i.author_name || (i.author_email ? i.author_email.split("@")[0] : "구성원");
const ymd = (s: string) => {
  const d = new Date(s);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};
const md = (s: string) => {
  const d = new Date(s);
  return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};
const isToday = (s: string) => new Date(s).toDateString() === new Date().toDateString();

export default function Dashboard({ items, categories, teamList, me, signedIn, isAdmin, loadError }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [, startTransition] = useTransition();
  const refresh = useCallback(() => startTransition(() => router.refresh()), [router]);

  // 주소 #home / #list / #mine 으로 화면을 기억
  const view = useSyncExternalStore(subscribeHash, hashView, () => "home" as View);
  const myId = me?.id ?? "";
  const keysRaw = useSyncExternalStore(subscribeKeys, keysSnapshot, () => "{}");
  const myKeys = useMemo(() => parseKeys(keysRaw), [keysRaw]);
  // 내 산출물: 로그인해서 올린 것 + 이 브라우저에서 로그인 없이 올린 것
  const isMine = useCallback((i: Item) => (myId !== "" && i.author_id === myId) || Boolean(myKeys[i.id]), [myId, myKeys]);
  const [cat, setCat] = useState("");
  const [team, setTeam] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("new");
  const [grouped, setGrouped] = useState(true); // 카테고리 → 팀별로 나눠 보기
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Item | null | undefined>(undefined);
  const [toast, setToast] = useState("");
  const [lnbOpen, setLnbOpen] = useState(false);
  const [catForm, setCatForm] = useState(false);
  const [newCat, setNewCat] = useState("");

  const go = (v: View) => {
    if (window.location.hash !== "#" + v) {
      window.history.pushState(null, "", "#" + v);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
    setLnbOpen(false);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const allCats = useMemo(() => {
    const s = categories.map((c) => c.name);
    for (const it of items) if (!s.includes(it.category)) s.push(it.category);
    return s;
  }, [categories, items]);
  const color = (c: string) => {
    const i = allCats.indexOf(c);
    return i < 0 ? "var(--muted)" : PAL[i % PAL.length];
  };
  const catCount = useMemo(() => {
    const m: Record<string, number> = {};
    for (const i of items) m[i.category] = (m[i.category] || 0) + 1;
    return m;
  }, [items]);
  // 카테고리 안의 부서별 건수 (정해 둔 부서 순서, 0건 포함)
  const catTeams = useMemo(() => {
    const m: Record<string, Record<string, number>> = {};
    for (const it of items) {
      const t = (m[it.category] ??= {});
      t[it.team] = (t[it.team] || 0) + 1;
    }
    const order = [...teamList, ...Object.values(m).flatMap(Object.keys).filter((t) => !teamList.includes(t))];
    const out: Record<string, [string, number][]> = {};
    for (const c of allCats) out[c] = [...new Set(order)].map((t) => [t, m[c]?.[t] || 0] as [string, number]);
    return out;
  }, [items, allCats, teamList]);
  const teamRows = useMemo(() => {
    const by: Record<string, { n: number; c: Record<string, number> }> = {};
    for (const it of items) {
      const t = (by[it.team] ??= { n: 0, c: {} });
      t.n++;
      t.c[it.category] = (t.c[it.category] || 0) + 1;
    }
    return Object.entries(by).sort((a, b) => b[1].n - a[1].n || ko(a[0], b[0]));
  }, [items]);
  // 정해 둔 부서 순서 + (혹시 있으면) 목록에 없는 옛 부서
  const teamsAZ = useMemo(
    () => [...teamList, ...teamRows.map(([t]) => t).filter((t) => !teamList.includes(t)).sort(ko)],
    [teamList, teamRows],
  );

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const thisMonth = items.filter((i) => new Date(i.created_at).getTime() >= monthStart).length;
  const mineCount = items.filter(isMine).length;

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const v = items.filter(
      (i) =>
        (view !== "mine" || isMine(i)) &&
        (!team || i.team === team) &&
        (!cat || i.category === cat) &&
        (!s || [i.title, i.description, i.team, i.category, who(i), ...i.tags].join(" ").toLowerCase().includes(s)),
    );
    const cmp: Record<Sort, (a: Item, b: Item) => number> = {
      new: (a, b) => b.created_at.localeCompare(a.created_at),
      old: (a, b) => a.created_at.localeCompare(b.created_at),
      title: (a, b) => ko(a.title, b.title),
      team: (a, b) => ko(a.team, b.team) || b.created_at.localeCompare(a.created_at),
    };
    return v.sort(cmp[sort]);
  }, [items, view, isMine, team, cat, q, sort]);

  const open = items.find((i) => i.id === openId) ?? null;
  // 로그인 권한(작성자·관리자)으로 바로 고칠 수 있는지. 아니면 브라우저의 열쇠로 고칩니다.
  const direct = (i: Item) => Boolean(me) && (isAdmin || i.author_id === myId);
  const canEdit = (i: Item) => direct(i) || Boolean(myKeys[i.id]);
  const startAdd = () => setEditing(null);
  const pickCat = (c: string) => {
    setCat(c);
    if (view === "home") go("list");
    setLnbOpen(false);
  };
  const pickCatTeam = (c: string, t: string) => {
    setCat(c);
    setTeam(cat === c && team === t ? "" : t);
    if (view === "home") go("list");
    setLnbOpen(false);
  };
  const pickTeam = (t: string) => {
    setTeam(team === t ? "" : t);
    if (view === "home") go("list");
    setLnbOpen(false);
  };

  async function openFile(it: Item) {
    if (!it.file_path) return;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(it.file_path, 60);
    if (error || !data) return setToast("파일을 열지 못했습니다.");
    window.open(data.signedUrl, "_blank", "noopener");
  }
  async function remove(it: Item) {
    if (direct(it)) {
      const { error } = await supabase.from("items").delete().eq("id", it.id);
      if (error) return setToast("삭제하지 못했습니다: " + error.message);
      if (it.file_path) await supabase.storage.from(BUCKET).remove([it.file_path]);
    } else {
      const { error } = await supabase.rpc("delete_item_with_key", { p_id: it.id, p_key: myKeys[it.id] ?? "" });
      if (error) return setToast("삭제하지 못했습니다: " + error.message);
    }
    writeKey(it.id, null);
    setOpenId(null);
    setToast(`“${it.title}”을(를) 삭제했습니다.`);
    refresh();
  }
  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCat.trim().slice(0, 20);
    if (!name) return;
    if (allCats.includes(name)) return setToast("이미 있는 카테고리입니다.");
    const { error } = await supabase.from("categories").insert({ name, sort: 100 + allCats.length });
    if (error) return setToast("카테고리를 추가하지 못했습니다: " + error.message);
    setNewCat("");
    setCatForm(false);
    setToast(`“${name}” 카테고리를 추가했습니다.`);
    refresh();
  }
  async function removeCategory(name: string) {
    const { error } = await supabase.from("categories").delete().eq("name", name);
    if (error) return setToast("카테고리를 지우지 못했습니다: " + error.message);
    if (cat === name) setCat("");
    setToast(`“${name}” 카테고리를 지웠습니다.`);
    refresh();
  }

  const filterLabel = [cat, team].filter(Boolean).join(" · ");

  return (
    <div className={lnbOpen ? "drawerOpen" : ""}>
      <header className="gnb">
        <button className="burger" onClick={() => setLnbOpen((v) => !v)} aria-label="왼쪽 메뉴 열기">☰ 메뉴</button>
        <button className="home" onClick={() => go("home")} aria-label="홈">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></svg>
          <span className="hl">아이센스</span>
        </button>
        <nav className="gmenu" aria-label="주 메뉴">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <a key={v} href={"#" + v} className={view === v ? "on" : ""} onClick={() => setLnbOpen(false)}>{VIEWS[v]}</a>
          ))}
        </nav>
        <div className="gright">
          <button className="gadd" onClick={startAdd}>+ <span className="gl">산출물 </span>등록</button>
          {me && <span className="me"><b>{me.email.split("@")[0]}</b>{isAdmin ? " · 관리자" : ""}</span>}
          {signedIn ? (
            <form action="/auth/signout" method="post"><button className="gbtn">로그아웃</button></form>
          ) : (
            <a className="gbtn" href="/login">로그인</a>
          )}
        </div>
      </header>

      <div className="shell">
        <aside className="lnb" aria-label="카테고리와 팀">
          <div className="lnb-h"><b>AI 산출물 보관함</b><span className="cnt">{items.length}</span></div>
          <input
            className="search"
            type="search"
            value={q}
            onChange={(e) => { setQ(e.target.value); if (view === "home" && e.target.value) go("list"); }}
            placeholder="제목·설명·태그·등록자 검색"
            aria-label="검색"
          />
          <div className="sblk mgblk">
            <div className="mghd">
              <span>카테고리</span>
              <button className="mgplus" title="카테고리 추가" aria-label="카테고리 추가" onClick={() => setCatForm((v) => !v)}>+</button>
            </div>
            {catForm && (
              <form className="mgadd" onSubmit={addCategory}>
                <input type="text" autoFocus value={newCat} onChange={(e) => setNewCat(e.target.value)} maxLength={20} placeholder="새 카테고리 이름" aria-label="새 카테고리 이름" />
                <button className="btn sm">추가</button>
              </form>
            )}
            <button className={"sitem" + (cat === "" ? " on" : "")} onClick={() => pickCat("")}>
              <span className="sl">전체</span><span className="cnt">{items.length}</span>
            </button>
            {allCats.map((c) => (
              <div key={c} className="srow">
                <button className={"sitem" + (cat === c ? " on" : "")} onClick={() => pickCat(c)} aria-expanded={cat === c}>
                  <span className="sl">
                    <span className="car" aria-hidden="true">{catTeams[c]?.length ? (cat === c ? "▾" : "▸") : ""}</span>
                    <i className="dot" style={{ background: color(c) }} />{c}
                  </span>
                  <span className="cnt">{catCount[c] || 0}</span>
                </button>
                {isAdmin && !catCount[c] && (
                  <button className="ptx" title="카테고리 삭제" aria-label={`${c} 카테고리 삭제`} onClick={() => removeCategory(c)}>×</button>
                )}
              </div>
            )).flatMap((row, idx) => {
              // 고른 카테고리는 그 안의 팀을 펼쳐 보여 줍니다.
              const c = allCats[idx];
              const sub = cat === c && catTeams[c]?.length ? (
                <div key={c + ":teams"} className="subt" role="group" aria-label={`${c} 팀`}>
                  {catTeams[c].map(([t, n]) => (
                    <button key={t} className={"sitem sub" + (team === t ? " on" : "") + (n ? "" : " zero")} onClick={() => pickCatTeam(c, t)}>
                      <span className="sl">{t}</span><span className="cnt">{n}</span>
                    </button>
                  ))}
                </div>
              ) : null;
              return sub ? [row, sub] : [row];
            })}
          </div>
          <div className="sblk">
            <div className="sgrp"><span>부서</span><span>{teamsAZ.length}개 부서</span></div>
            {teamsAZ.map((t) => (
              <button key={t} className={"sitem" + (team === t ? " on" : "")} onClick={() => pickTeam(t)}>
                <span className="sl">{t}</span><span className="cnt">{teamRows.find(([n]) => n === t)?.[1].n ?? 0}</span>
              </button>
            ))}
          </div>
        </aside>
        <button className="scrim" aria-label="메뉴 닫기" onClick={() => setLnbOpen(false)} />

        <main>
          <div className="crumb">
            <a href="#home">아이센스</a><span aria-hidden="true">›</span>
            <a href="#home">AI 산출물 보관함</a><span aria-hidden="true">›</span>
            <span>{VIEWS[view]}</span>
            {filterLabel && view !== "home" && (<><span aria-hidden="true">›</span><span>{filterLabel}</span></>)}
          </div>
          <div className="ptitle">
            <h1>{view === "home" ? "AI 산출물 보관함" : VIEWS[view]}</h1>
            <span className="muted">각 부서가 AI로 만든 산출물과 아티팩트를 한곳에 모아 두고 찾아봅니다.</span>
          </div>
          {loadError && <div className="wnote warn">{loadError}</div>}

          {view === "home" ? (
            <div className="stack">
              <div className="tiles">
                <Tile n={items.length} unit="건" l="전체 산출물" s={`카테고리 ${allCats.length}개`} />
                <Tile n={thisMonth} unit="건" l={`${now.getMonth() + 1}월 등록`} s="이번 달 1일부터" />
                <Tile n={teamRows.length} unit="개" l="등록한 부서" s={teamRows[0] ? `최다 ${teamRows[0][0]}` : "아직 없음"} />
                <Tile n={mineCount} unit="건" l="내가 등록" s={me ? "수정·삭제 가능" : "이 브라우저에서 수정·삭제 가능"} />
              </div>
              <div className="g2">
                <section className="panel">
                  <div className="ph"><h2>부서별 등록 현황</h2><span className="muted sm">막대를 누르면 그 부서 목록으로</span></div>
                  {teamRows.length === 0 ? (
                    <Empty text="아직 등록된 산출물이 없습니다." />
                  ) : (
                    <div className="hbars">
                      {teamRows.map(([t, v]) => (
                        <button key={t} className="hbr" title={t} onClick={() => pickTeam(t)}>
                          <span className="hbn">{t}</span>
                          <span className="hbt" style={{ width: `${(v.n / (teamRows[0][1].n || 1)) * 100}%` }}>
                            {allCats.filter((c) => v.c[c]).map((c) => (
                              <i key={c} title={`${c} ${v.c[c]}건`} style={{ width: `${(v.c[c] / v.n) * 100}%`, background: color(c) }} />
                            ))}
                          </span>
                          <b className="mono">{v.n}</b>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="legend" style={{ marginTop: 12 }}>
                    {allCats.map((c) => <span key={c}><i className="dot" style={{ background: color(c) }} />{c} {catCount[c] || 0}</span>)}
                  </div>
                </section>
                <section className="panel">
                  <div className="ph"><h2>최근 12주 등록 추이</h2><span className="muted sm">주 단위 · 월요일 시작</span></div>
                  <TrendChart dates={items.map((i) => i.created_at)} />
                </section>
              </div>
              <Board
                title="최근 등록"
                items={[...items].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8)}
                total={items.length}
                color={color}
                onOpen={setOpenId}
                right={<button className="btn ghost sm" onClick={() => go("list")}>전체 보기</button>}
              />
            </div>
          ) : (
            <Board
              title={VIEWS[view] + (filterLabel ? ` · ${filterLabel}` : "")}
              items={filtered}
              grouped={grouped}
              catOrder={allCats}
              teamOrder={teamsAZ}
              fill={view !== "mine" && !team && !q ? (cat ? [cat] : allCats) : null}
              total={view === "mine" ? mineCount : items.length}
              color={color}
              onOpen={setOpenId}
              right={
                <>
                  {(cat || team || q) && <button className="lnk" onClick={() => { setCat(""); setTeam(""); setQ(""); }}>필터 지우기</button>}
                  <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="부서">
                    <option value="">모든 부서</option>
                    {teamsAZ.map((t) => <option key={t}>{t}</option>)}
                  </select>
                  <select value={grouped ? "g" : "f"} onChange={(e) => setGrouped(e.target.value === "g")} aria-label="보기 방식">
                    <option value="g">부서별로 나눠 보기</option><option value="f">한 줄 목록</option>
                  </select>
                  <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="정렬">
                    <option value="new">최신순</option><option value="old">오래된 순</option>
                    <option value="title">제목순</option><option value="team">부서순</option>
                  </select>
                  <button className="btn sm" onClick={startAdd}>+ 등록</button>
                </>
              }
              emptyText={
                items.length === 0
                  ? "아직 등록된 산출물이 없습니다. 오른쪽 위 “+ 산출물 등록”으로 첫 산출물을 올려 주세요."
                  : view === "mine" && mineCount === 0
                    ? "내가 등록한 산출물이 아직 없습니다."
                    : "조건에 맞는 산출물이 없습니다. 필터를 바꿔 보세요."
              }
            />
          )}
          <p className="muted sm foot">로그인 없이 누구나 보고 등록할 수 있습니다. 로그인 없이 올린 산출물은 등록한 브라우저에서만 수정·삭제할 수 있고, 다른 기기에서 고쳐야 하면 관리자에게 요청하세요.</p>
        </main>
      </div>

      {open && (
        <DetailDrawer
          key={open.id}
          item={open}
          color={color(open.category)}
          canEdit={canEdit(open)}
          onClose={() => setOpenId(null)}
          onEdit={() => setEditing(open)}
          onDelete={() => remove(open)}
          onFile={() => openFile(open)}
          onTeam={() => { setOpenId(null); pickTeam(open.team); }}
        />
      )}
      {editing !== undefined && (
        <ItemModal
          item={editing}
          categories={allCats}
          teams={teamsAZ}
          defaultCat={cat}
          me={me}
          direct={editing ? direct(editing) : Boolean(me)}
          editKey={editing ? myKeys[editing.id] : undefined}
          onClose={() => setEditing(undefined)}
          onSaved={(msg) => { setEditing(undefined); setToast(msg); refresh(); }}
        />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function Tile({ n, unit, l, s }: { n: number; unit: string; l: string; s: string }) {
  return (
    <div className="tile">
      <div className="l">{l}</div>
      <div className="n">{n}<small> {unit}</small></div>
      <div className="s">{s}</div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="empty"><div className="ei" /><p>{text}</p></div>;
}

function Row({ i, color, onOpen, showCat = true }: { i: Item; color: (c: string) => string; onOpen: (id: string) => void; showCat?: boolean }) {
  return (
    <div className="brow">
      <button className="tl" onClick={() => onOpen(i.id)}>
        {showCat && <span className="ctag" style={{ color: color(i.category), borderColor: color(i.category) }}>{i.category}</span>}
        <span className="tt2">{i.title}</span>
        {i.file_path && <span className="clip">첨부</span>}
        {isToday(i.created_at) && <span className="nb" title="오늘 등록">N</span>}
      </button>
      <span className="bm">
        <span>{i.team}</span>
        <span>{who(i)}</span>
        <span className="mono">{md(i.created_at)}</span>
      </span>
    </div>
  );
}

// 카테고리 → 부서 순서로 나눈 묶음. 각 묶음 안의 순서는 받은 items 순서(정렬)를 따릅니다.
// fill 에 카테고리를 주면 그 카테고리마다 모든 부서 칸을 (0건이어도) 보여 줍니다.
function groupItems(items: Item[], catOrder: string[], teamOrder: string[], fill: string[] | null) {
  const byCat = new Map<string, Map<string, Item[]>>();
  for (const i of items) {
    const teams = byCat.get(i.category) ?? byCat.set(i.category, new Map()).get(i.category)!;
    (teams.get(i.team) ?? teams.set(i.team, []).get(i.team)!).push(i);
  }
  const rank = (list: string[], x: string) => { const k = list.indexOf(x); return k < 0 ? 1e9 : k; };
  const cats = [...new Set([...(fill ?? []), ...byCat.keys()])]
    .sort((a, b) => rank(catOrder, a) - rank(catOrder, b) || ko(a, b));
  return cats.map((c) => {
    const m = byCat.get(c) ?? new Map<string, Item[]>();
    const teams = [...new Set([...(fill ? teamOrder : []), ...m.keys()])]
      .sort((a, b) => rank(teamOrder, a) - rank(teamOrder, b) || ko(a, b));
    return { c, teams: teams.map((t) => [t, m.get(t) ?? []] as [string, Item[]]) };
  });
}

function Board({
  title, items, total, color, onOpen, right, emptyText, grouped = false, catOrder = [], teamOrder = [], fill = null,
}: {
  title: string; items: Item[]; total: number; color: (c: string) => string;
  onOpen: (id: string) => void; right?: React.ReactNode; emptyText?: string;
  grouped?: boolean; catOrder?: string[]; teamOrder?: string[]; fill?: string[] | null;
}) {
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const toggle = (k: string) =>
    setClosed((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <section className="board">
      <div className="bh">
        <h2>{title} <small className="muted">{items.length}{items.length !== total ? ` / ${total}` : ""}건</small></h2>
        <div className="bh-r tools">{right}</div>
      </div>
      <div className="brow bhead" aria-hidden="true">
        <span>제목</span><span>부서</span><span>등록자</span><span>등록일</span>
      </div>
      {items.length === 0 && !(grouped && fill) ? (
        <div className="bempty">{emptyText ?? "아직 등록된 산출물이 없습니다."}</div>
      ) : grouped ? (
        groupItems(items, catOrder, teamOrder, fill).map(({ c, teams }) => (
          <div key={c} className="gcat">
            <div className="gcat-h" style={{ borderColor: color(c) }}>
              <i className="dot" style={{ background: color(c) }} />
              <b>{c}</b>
              <span className="muted mono">{teams.reduce((n, [, v]) => n + v.length, 0)}건</span>
            </div>
            {teams.map(([t, list]) => {
              const k = c + "\u0000" + t;
              const open = !closed.has(k) && list.length > 0;
              return (
                <div key={t} className={"gteam" + (list.length ? "" : " zero")}>
                  <button className="gteam-h" onClick={() => toggle(k)} aria-expanded={open} disabled={!list.length}>
                    <span className="car" aria-hidden="true">{list.length ? (open ? "▾" : "▸") : ""}</span>
                    <span className="gt">{t}</span>
                    <span className="cnt">{list.length}</span>
                  </button>
                  {open && list.map((i) => <Row key={i.id} i={i} color={color} onOpen={onOpen} showCat={false} />)}
                </div>
              );
            })}
          </div>
        ))
      ) : (
        items.map((i) => <Row key={i.id} i={i} color={color} onOpen={onOpen} />)
      )}
    </section>
  );
}

function DetailDrawer({
  item, color, canEdit, onClose, onEdit, onDelete, onFile, onTeam,
}: {
  item: Item; color: string; canEdit: boolean;
  onClose: () => void; onEdit: () => void; onDelete: () => void; onFile: () => void; onTeam: () => void;
}) {
  const [armed, setArmed] = useState(false);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    // 등록·수정 창이 위에 떠 있으면 Esc 는 그 창만 닫습니다.
    const k = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".mdl") && closeRef.current();
    window.addEventListener("keydown", k);
    document.body.classList.add("lock");
    return () => { window.removeEventListener("keydown", k); document.body.classList.remove("lock"); };
  }, []);
  const link = item.url && /^https:\/\//i.test(item.url) ? item.url : null;

  return (
    <>
      <div className="dw-scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={item.title}>
        <div className="dw-h">
          <div className="dw-top">
            <span className="pill" style={{ background: "color-mix(in srgb," + color + " 14%, transparent)", color }}>{item.category}</span>
            <button className="chip chipBtn" onClick={onTeam}>{item.team}</button>
            <button className="dw-x" onClick={onClose} aria-label="닫기">✕</button>
          </div>
          <h2>{item.title}</h2>
          <div className="dw-meta">
            <span>{who(item)}{item.author_email ? ` · ${item.author_email}` : ""}</span>
            <span className="mono">{ymd(item.created_at)} 등록</span>
          </div>
        </div>
        <div className="dw-b">
          <section className="panel">
            <div className="ph"><h3>설명</h3></div>
            {item.description ? <p className="desc">{item.description}</p> : <p className="muted">설명이 없습니다.</p>}
            {item.tags.length > 0 && <div className="chips" style={{ marginTop: 10 }}>{item.tags.map((t) => <span key={t} className="chip">#{t}</span>)}</div>}
          </section>
          <section className="panel">
            <div className="ph"><h3>바로가기</h3></div>
            <div className="links">
              {link ? (
                <a className="jbl" href={link} target="_blank" rel="noopener noreferrer"><b>링크 열기</b><span>{link}</span></a>
              ) : <p className="muted sm">등록된 링크가 없습니다.</p>}
              {item.file_path && (
                <button className="jbl" onClick={onFile}><b>첨부 파일 열기</b><span>{item.file_name || "첨부 파일"}</span></button>
              )}
            </div>
          </section>
          {canEdit && (
            <div className="frow">
              <button className="btn" onClick={onEdit}>수정</button>
              {armed ? (
                <>
                  <button className="btn danger" onClick={onDelete}>정말 삭제</button>
                  <button className="btn ghost" onClick={() => setArmed(false)}>취소</button>
                </>
              ) : (
                <button className="kdel" onClick={() => setArmed(true)}>삭제</button>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function ItemModal({
  item, categories, teams, defaultCat, me, direct, editKey, onClose, onSaved,
}: {
  item: Item | null; categories: string[]; teams: string[]; defaultCat: string; me: Me | null;
  direct: boolean; editKey?: string;
  onClose: () => void; onSaved: (msg: string) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const read = (k: string) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
  const [title, setTitle] = useState(item?.title ?? "");
  const [team, setTeam] = useState(() => {
    if (item) return item.team;
    const last = read("aiArchive.team");
    return teams.includes(last) ? last : "";
  });
  const [category, setCategory] = useState(item?.category ?? (defaultCat || categories[0] || ""));
  const [url, setUrl] = useState(item?.url ?? "");
  const [desc, setDesc] = useState(item?.description ?? "");
  const [tags, setTags] = useState(item?.tags.join(", ") ?? "");
  const [author, setAuthor] = useState(item?.author_name ?? read("aiArchive.name"));
  const [file, setFile] = useState<File | null>(null);
  const [dropFile, setDropFile] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const escRef = useRef({ onClose, busy });
  useEffect(() => { escRef.current = { onClose, busy }; });
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && !escRef.current.busy && escRef.current.onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim(), tm = team.trim(), u = url.trim();
    if (!t) return setErr("제목을 입력해 주세요.");
    if (!tm) return setErr("부서를 고르세요.");
    if (!category) return setErr("카테고리를 고르세요.");
    if (u && !/^https:\/\/\S+$/i.test(u)) return setErr("링크는 https:// 로 시작해야 합니다.");
    if (!direct && !author.trim()) return setErr("등록자 이름을 입력해 주세요.");
    if (file && file.size > MAX_FILE) return setErr("파일이 50MB를 넘습니다.");
    setBusy(true);
    setErr("");
    let file_path = item && !dropFile ? item.file_path : null;
    let file_name = item && !dropFile ? item.file_name : null;
    // 바꾸거나 뺀 옛 첨부는 로그인 권한이 있을 때만 저장소에서 지웁니다.
    const oldPath = direct && item?.file_path && (dropFile || file) ? item.file_path : null;
    if (file) {
      const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
      const path = `${direct && me ? me.id : "anon"}/${crypto.randomUUID()}-${safe}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
      if (up.error) { setBusy(false); return setErr("파일을 올리지 못했습니다: " + up.error.message); }
      file_path = path;
      file_name = file.name.slice(0, 200);
    }
    const row = {
      title: t, team: tm, category, url: u || null, description: desc.trim() || null,
      tags: tags.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10),
      author_name: author.trim().slice(0, 40) || null, file_path, file_name,
    };
    let error: { message: string } | null = null;
    if (direct && me) {
      const res = item
        ? await supabase.from("items").update(row).eq("id", item.id)
        : await supabase.from("items").insert({ ...row, author_id: me.id });
      error = res.error;
    } else if (item) {
      const res = await supabase.rpc("edit_item_with_key", { p_id: item.id, p_key: editKey ?? "", p_row: row });
      error = res.error;
    } else {
      // 로그인 없이 등록: 새 열쇠를 만들어 이 브라우저에 보관
      const key = crypto.randomUUID() + crypto.randomUUID();
      const res = await supabase.rpc("add_item_with_key", { p_row: row, p_key: key });
      error = res.error;
      if (!res.error && typeof res.data === "string") writeKey(res.data, key);
    }
    setBusy(false);
    if (error) return setErr("저장하지 못했습니다: " + error.message);
    if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
    try {
      localStorage.setItem("aiArchive.team", tm);
      if (author.trim()) localStorage.setItem("aiArchive.name", author.trim());
    } catch {}
    onSaved(item ? "수정했습니다." : "등록했습니다.");
  }

  return (
    <>
      <div className="mdl-scrim" onClick={() => !busy && onClose()} />
      <form className="mdl" role="dialog" aria-modal="true" aria-labelledby="mdl-t" onSubmit={save} noValidate>
        <div className="mdl-h">
          <div><h2 id="mdl-t">{item ? "산출물 수정" : "산출물 등록"}</h2><div className="mdl-sub">* 표시는 필수 항목입니다.</div></div>
          <button type="button" className="dw-x" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className="mdl-b">
          <label className="fld full"><span>제목 *</span><input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus /></label>
          <div className="fgrid">
            <label className="fld"><span>부서 *</span>
              <select value={team} onChange={(e) => setTeam(e.target.value)}>
                <option value="">부서를 고르세요</option>
                {teams.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label className="fld"><span>카테고리 *</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
          </div>

          <label className="fld"><span>링크</span><input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" maxLength={2000} /></label>
          <label className="fld"><span>설명</span><textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={2000} placeholder="무엇을 만들었고 어디에 쓰는지" /></label>
          <div className="fgrid">
            <label className="fld"><span>태그 (쉼표로 구분)</span><input type="text" value={tags} onChange={(e) => setTags(e.target.value)} maxLength={300} placeholder="보고서, 자동화" /></label>
            <label className="fld"><span>등록자 이름{direct ? "" : " *"}</span><input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={40} placeholder={me ? me.email.split("@")[0] : "예: 홍길동"} /></label>
          </div>
          <label className="fld"><span>파일 첨부 (50MB까지)</span><input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          {item?.file_path && !dropFile && !file && (
            <div className="wnote">현재 파일: {item.file_name || "첨부 파일"} <button type="button" className="lnk" onClick={() => setDropFile(true)}>첨부 빼기</button></div>
          )}
          {dropFile && !file && <div className="wnote warn">저장하면 첨부 파일이 빠집니다.</div>}
          {!direct && !item && <div className="wnote">로그인 없이 등록하면 이 브라우저에서만 수정·삭제할 수 있습니다.</div>}
          {err && <p className="err">{err}</p>}
        </div>
        <div className="mdl-f">
          <button className="btn" disabled={busy}>{busy ? "저장 중…" : "저장"}</button>
          <button type="button" className="btn ghost" onClick={onClose}>취소</button>
        </div>
      </form>
    </>
  );
}
