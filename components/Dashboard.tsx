"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Item } from "@/lib/types";
import type { ArchiveData } from "@/lib/load";
import TrendChart from "./TrendChart";
import ThemeToggle from "./ThemeToggle";
import CoverArt, { artKind } from "./CoverArt";

const BUCKET = "attachments";
const THUMBS = "thumbs"; // 썸네일 이미지(공개 버킷)
const MAX_THUMB = 5 * 1024 * 1024;
const MAX_FILE = 50 * 1024 * 1024;
const SITE = "부서별 AI 자동화 모음";
// 첫 화면은 전체 대시보드, 부서별 화면은 /depts
const PAGES = { dashboard: { href: "/", label: "전체 대시보드" }, depts: { href: "/depts", label: "부서별 자동화" } } as const;
type Page = keyof typeof PAGES;
// 등록 화면에서 눌러서 고르는 자주 쓰는 자동화 도구 (목록에 없으면 직접 입력)
const TOOL_PRESETS = [
  "ChatGPT", "Claude", "Gemini", "Copilot", "Perplexity",
  "엑셀 매크로", "Power Automate", "Apps Script", "파이썬", "Zapier", "Make", "n8n",
];
const MAX_TOOLS = 10;
type Sort = "new" | "old" | "title";
type ViewMode = "card" | "list";
type Pub = (path: string) => string;
type Me = { id: string; email: string };

// me: 회사 계정으로 로그인한 구성원(없으면 로그인 없이 이용 중).
// teamList: 부서 목록(DB teams 표의 순서).
type Props = ArchiveData & { page: Page };

// 고른 부서는 주소 끝 #t=부서명 으로 기억합니다(뒤로 가기·링크 공유 가능).
const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  window.addEventListener("popstate", cb);
  return () => { window.removeEventListener("hashchange", cb); window.removeEventListener("popstate", cb); };
};
const hashTeam = () => {
  const h = window.location.hash;
  if (!h.startsWith("#t=")) return "";
  try { return decodeURIComponent(h.slice(3)); } catch { return ""; }
};
const teamHref = (t: string) => "/depts" + (t ? "#t=" + encodeURIComponent(t) : "");
// 로그인 없이 등록한 자동화의 수정 열쇠를 이 브라우저에 보관합니다. { 자동화id: 열쇠 }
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
// 유튜브 링크면 영상 썸네일을 씁니다.
const ytId = (u: string | null) =>
  u?.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/)?.[1] ?? null;
// 이미지가 없을 때 만드는 표지: 도구별 색
const TOOL_COLORS: Record<string, string> = {
  claude: "#B8572F", chatgpt: "#0F8A6A", gemini: "#3F5BD6", copilot: "#2563A8", perplexity: "#1F7A8C",
  "웹앱": "#2F4FA8", "사내 ai 서버": "#0E6E66", "엑셀 매크로": "#1D6F42", "power automate": "#2052C8",
  "apps script": "#2E7D32", "파이썬": "#35659A", zapier: "#C2410C", make: "#6D28D9", n8n: "#B4235A",
};
const PALETTE = ["#2F4FA8", "#0E6E66", "#8A4B9E", "#B8572F", "#1F7A8C", "#5B6B2E", "#A8324E", "#3E5C76"];
const coverColor = (i: Item) => {
  const t = (i.tools?.[0] ?? "").toLowerCase();
  if (TOOL_COLORS[t]) return TOOL_COLORS[t];
  let h = 0;
  for (const c of i.team + i.title) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};
const hostLabel = (u: string | null) => {
  if (!u) return "";
  if (/^https:\/\/claude\.ai\/artifact\//i.test(u)) return "Claude 아티팩트";
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
};

export default function Dashboard({ page, items, teamList, me, signedIn, isAdmin, loadError }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [, startTransition] = useTransition();
  const refresh = useCallback(() => startTransition(() => router.refresh()), [router]);

  const hashed = useSyncExternalStore(subscribeHash, hashTeam, () => "");
  const myId = me?.id ?? "";
  const keysRaw = useSyncExternalStore(subscribeKeys, keysSnapshot, () => "{}");
  const myKeys = useMemo(() => parseKeys(keysRaw), [keysRaw]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("new");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Item | null | undefined>(undefined);
  const [toast, setToast] = useState("");
  const [lnbOpen, setLnbOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("card");
  const pub = useCallback<Pub>((path) => supabase.storage.from(THUMBS).getPublicUrl(path).data.publicUrl, [supabase]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const teamRows = useMemo(() => {
    const by: Record<string, { n: number }> = {};
    for (const it of items) (by[it.team] ??= { n: 0 }).n++;
    return Object.entries(by).sort((a, b) => b[1].n - a[1].n || ko(a[0], b[0]));
  }, [items]);
  const counts = useMemo(() => Object.fromEntries(teamRows.map(([t, r]) => [t, r.n])), [teamRows]);
  // 정해 둔 부서 순서 + (혹시 있으면) 목록에 없는 옛 부서
  const teamsAZ = useMemo(
    () => [...teamList, ...teamRows.map(([t]) => t).filter((t) => !teamList.includes(t)).sort(ko)],
    [teamList, teamRows],
  );
  // 부서별 화면에서만 부서를 고릅니다. 없는 부서 이름이면 전체로.
  const team = page === "depts" && teamsAZ.includes(hashed) ? hashed : "";

  // 부서 고르기: 부서별 화면에서는 주소만 바꾸고, 대시보드에서는 부서별 화면으로 이동
  const pickTeam = (t: string) => {
    setLnbOpen(false);
    if (page !== "depts") return router.push(teamHref(t));
    const next = t ? "#t=" + encodeURIComponent(t) : window.location.pathname;
    if (t === team && (t || !window.location.hash)) return;
    window.history.pushState(null, "", next);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const thisMonth = items.filter((i) => new Date(i.created_at).getTime() >= monthStart).length;

  const scoped = useMemo(() => (team ? items.filter((i) => i.team === team) : items), [items, team]);
  const scopedMonth = scoped.filter((i) => new Date(i.created_at).getTime() >= monthStart).length;
  const scopedLast = scoped.reduce((m, i) => (i.created_at > m ? i.created_at : m), "");

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const v = scoped.filter(
      (i) => !s || [i.title, i.description, i.team, who(i), ...i.tags, ...(i.tools ?? [])].join(" ").toLowerCase().includes(s),
    );
    const cmp: Record<Sort, (a: Item, b: Item) => number> = {
      new: (a, b) => b.created_at.localeCompare(a.created_at),
      old: (a, b) => a.created_at.localeCompare(b.created_at),
      title: (a, b) => ko(a.title, b.title),
    };
    return v.sort(cmp[sort]);
  }, [scoped, q, sort]);

  const open = items.find((i) => i.id === openId) ?? null;
  // 로그인 권한(작성자·관리자)으로 바로 고칠 수 있는지. 아니면 브라우저의 열쇠로 고칩니다.
  const direct = (i: Item) => Boolean(me) && (isAdmin || i.author_id === myId);
  const canEdit = (i: Item) => direct(i) || Boolean(myKeys[i.id]);
  const startAdd = () => setEditing(null);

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
  const scopeName = team || "전체";
  // 제목 아래 부서 버튼 줄(대시보드에서는 누르면 부서별 화면으로 이동)
  const onDepts = page === "depts";
  const tabs = (
    <nav className="dtabs" aria-label="부서 선택">
      <button className={"dtab" + (onDepts && !team ? " on" : "")} aria-pressed={onDepts && !team} onClick={() => pickTeam("")}>
        전체<span className="dn">{items.length}</span>
      </button>
      {teamsAZ.map((t) => (
        <button key={t} className={"dtab" + (team === t ? " on" : "") + (counts[t] ? "" : " zero")} aria-pressed={team === t} onClick={() => pickTeam(t)}>
          {t}<span className="dn">{counts[t] ?? 0}</span>
        </button>
      ))}
    </nav>
  );

  return (
    <div className={lnbOpen ? "drawerOpen" : ""}>
      <header className="gnb">
        <button className="burger" onClick={() => setLnbOpen((v) => !v)} aria-label="왼쪽 메뉴 열기">☰ 메뉴</button>
        <Link className="home" href="/" onClick={() => setLnbOpen(false)} aria-label="첫 화면(전체 대시보드)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></svg>
          <span className="hl">아이센스</span>
        </Link>
        <nav className="gmenu" aria-label="주 메뉴">
          {(Object.keys(PAGES) as Page[]).map((p) => (
            <Link key={p} href={PAGES[p].href} className={page === p ? "on" : ""} aria-current={page === p ? "page" : undefined}
              onClick={(e) => { if (p === "depts" && page === "depts") { e.preventDefault(); pickTeam(""); } setLnbOpen(false); }}>
              {PAGES[p].label}
            </Link>
          ))}
        </nav>
        <div className="gright">
          <button className="gadd" onClick={startAdd}>+ <span className="gl">자동화 </span>등록</button>
          <ThemeToggle />
          {me && <span className="me"><b>{me.email.split("@")[0]}</b>{isAdmin ? " · 관리자" : ""}</span>}
          {signedIn ? (
            <form action="/auth/signout" method="post"><button className="gbtn">로그아웃</button></form>
          ) : (
            <a className="gbtn" href="/login">로그인</a>
          )}
        </div>
      </header>

      <div className="shell">
        <aside className="lnb" aria-label="메뉴">
          <div className="lnb-h"><b>{SITE}</b><span className="cnt">{items.length}</span></div>
          {page === "depts" && (
            <input
              className="search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="제목·도구·설명·태그·등록자 검색"
              aria-label="검색"
            />
          )}
          <div className="sblk">
            {(Object.keys(PAGES) as Page[]).map((p) => (
              <Link key={p} href={PAGES[p].href} className={"sitem" + (page === p ? " on" : "")}
                onClick={(e) => { if (p === "depts" && page === "depts") { e.preventDefault(); pickTeam(""); } setLnbOpen(false); }}>
                <span className="sl">{PAGES[p].label}</span>{p === "depts" && <span className="cnt">{items.length}</span>}
              </Link>
            ))}
          </div>
        </aside>
        <button className="scrim" aria-label="메뉴 닫기" onClick={() => setLnbOpen(false)} />

        <main>
          <div className="crumb">
            <Link href="/">아이센스</Link><span aria-hidden="true">›</span>
            <Link href="/">{SITE}</Link><span aria-hidden="true">›</span>
            <span>{PAGES[page].label}</span>
            {team && (<><span aria-hidden="true">›</span><span>{team}</span></>)}
          </div>
          <div className="ptitle">
            <h1>{page === "dashboard" ? SITE : PAGES[page].label}</h1>
            <span className="muted">
              {page === "dashboard"
                ? "각 부서가 AI로 자동화한 업무를 한곳에 모아 봅니다. 부서를 누르면 그 부서 자동화로 이동합니다."
                : "부서를 눌러 그 부서의 자동화를 봅니다."}
            </span>
          </div>
          {loadError && <div className="wnote warn">{loadError}</div>}

          {page === "depts" ? (
            <div className="stack">
              {tabs}
              <div className="tiles">
                <Tile n={scoped.length} unit="건" l={`${scopeName} 자동화`} s={team ? `전체 ${items.length}건 중` : `부서 ${teamsAZ.length}곳`} />
                <Tile n={scopedMonth} unit="건" l={`${now.getMonth() + 1}월 등록`} s="이번 달 1일부터" />
                <Tile n={scopedLast ? ymd(scopedLast) : "–"} l="최근 등록일" s={scopedLast ? `${scopeName} 기준` : "아직 등록 없음"} />
              </div>
              <Board
                title={`${scopeName} 자동화`}
                items={filtered}
                total={scoped.length}
                onOpen={setOpenId}
                view={viewMode}
                pub={pub}
                right={
                  <>
                    {q && <button className="lnk" onClick={() => setQ("")}>검색 지우기</button>}
                    <div className="seg" role="group" aria-label="보기 방식">
                      <button className={viewMode === "card" ? "on" : ""} aria-pressed={viewMode === "card"} onClick={() => setViewMode("card")}>썸네일</button>
                      <button className={viewMode === "list" ? "on" : ""} aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>목록</button>
                    </div>
                    <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="정렬">
                      <option value="new">최신순</option><option value="old">오래된 순</option><option value="title">제목순</option>
                    </select>
                    <button className="btn sm" onClick={startAdd}>+ 등록</button>
                  </>
                }
                emptyText={
                  q
                    ? "검색어에 맞는 자동화가 없습니다."
                    : team
                      ? `${team}에 아직 등록된 자동화가 없습니다. “+ 등록”으로 첫 자동화를 올려 주세요.`
                      : "아직 등록된 자동화가 없습니다. 오른쪽 위 “+ 자동화 등록”으로 첫 자동화를 올려 주세요."
                }
              />
            </div>
          ) : (
            <div className="stack">
              {tabs}
              <div className="tiles">
                <Tile n={items.length} unit="건" l="전체 자동화" s={`부서 ${teamsAZ.length}곳`} />
                <Tile n={thisMonth} unit="건" l={`${now.getMonth() + 1}월 등록`} s="이번 달 1일부터" />
                <Tile n={teamRows.length} unit="곳" l="등록한 부서" s={teamRows[0] ? `최다 ${teamRows[0][0]}` : "아직 없음"} />
              </div>
              <DeptTable teams={teamsAZ} items={items} monthStart={monthStart} onTeam={pickTeam} />
              <section className="panel">
                <div className="ph"><h2>최근 12주 등록 추이</h2><span className="muted sm">주 단위 · 월요일 시작</span></div>
                <TrendChart dates={items.map((i) => i.created_at)} />
              </section>
              <Board
                title="최근 등록"
                items={items.slice(0, 8)}
                total={items.length}
                onOpen={setOpenId}
                view="card"
                pub={pub}
                right={<Link className="btn ghost sm" href="/depts">전체 보기</Link>}
              />
            </div>
          )}
          <p className="muted sm foot">로그인 없이 누구나 보고 등록할 수 있습니다. 로그인 없이 올린 자동화는 등록한 브라우저에서만 수정·삭제할 수 있고, 다른 기기에서 고쳐야 하면 관리자에게 요청하세요.</p>
        </main>
      </div>

      {open && (
        <DetailDrawer
          key={open.id}
          item={open}
          pub={pub}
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
          pub={pub}
          teams={teamList}
          defaultTeam={team}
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

// 전체 대시보드 전용: 부서별 현황표. 부서 이름이나 숫자를 누르면 부서별 화면의 그 부서로 이동합니다.
function DeptTable({
  teams, items, monthStart, onTeam,
}: {
  teams: string[]; items: Item[]; monthStart: number; onTeam: (t: string) => void;
}) {
  const st: Record<string, { n: number; month: number; last: string }> = {};
  for (const i of items) {
    const r = (st[i.team] ??= { n: 0, month: 0, last: "" });
    r.n++;
    if (new Date(i.created_at).getTime() >= monthStart) r.month++;
    if (i.created_at > r.last) r.last = i.created_at;
  }
  const max = Math.max(1, ...teams.map((t) => st[t]?.n || 0));
  const monthTotal = teams.reduce((s, t) => s + (st[t]?.month || 0), 0);
  return (
    <section className="panel">
      <div className="ph"><h2>부서별 현황</h2><span className="muted sm">부서나 숫자를 누르면 그 부서 자동화로</span></div>
      <div className="dtw">
        <table className="dt">
          <thead>
            <tr>
              <th scope="col">부서</th>
              <th scope="col">등록</th>
              <th scope="col">이번 달</th>
              <th scope="col">최근 등록</th>
              <th scope="col" className="dbar-h">비중</th>
            </tr>
          </thead>
          <tbody>
            {teams.map((t) => {
              const r = st[t];
              return (
                <tr key={t} className={r ? "" : "zero"}>
                  <th scope="row"><button className="dth" onClick={() => onTeam(t)}>{t}</button></th>
                  <td className="num">
                    {r ? <button className="dcell" onClick={() => onTeam(t)} aria-label={`${t} ${r.n}건`}>{r.n}</button> : <span className="dz">0</span>}
                  </td>
                  <td className="num">{r?.month ? r.month : <span className="dz">–</span>}</td>
                  <td className="num">{r ? ymd(r.last) : <span className="dz">–</span>}</td>
                  <td className="dbar">
                    {r && <span className="hbt" style={{ width: `${(r.n / max) * 100}%` }}><i style={{ width: "100%", background: "var(--accent)" }} /></span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">합계</th>
              <td className="num tot">{items.length}</td>
              <td className="num">{monthTotal}</td>
              <td />
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function Tile({ n, unit, l, s }: { n: React.ReactNode; unit?: string; l: string; s: string }) {
  return (
    <div className="tile">
      <div className="l">{l}</div>
      <div className="n">{n}{unit && <small> {unit}</small>}</div>
      <div className="s">{s}</div>
    </div>
  );
}

// 썸네일: 올린 이미지 → 유튜브 썸네일 → 자동 표지(종류별 화면 그림) 순서
function Cover({ i, pub }: { i: Item; pub: Pub }) {
  const [broken, setBroken] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const yt = ytId(i.url);
  const src = i.thumb_path ? pub(i.thumb_path) : yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : null;
  // 화면이 준비되기 전에 이미 실패한 이미지도 자동 표지로 바꿉니다.
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth === 0) setBroken(true);
  }, [src]);
  if (src && !broken)
    return (
      <div className="cover img">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
        {yt && !i.thumb_path && <span className="play" aria-hidden="true">▶</span>}
      </div>
    );
  const tool = i.tools?.[0];
  const host = hostLabel(i.url);
  return (
    <div className="cover gen" style={{ "--c": coverColor(i) } as React.CSSProperties} aria-hidden="true">
      <CoverArt kind={artKind(i)} />
      {tool && <span className="cv-tool">{tool}</span>}
      <span className="cv-title">{i.title}</span>
      <span className="cv-foot"><span>{i.team}</span>{host && <span>{host}</span>}</span>
    </div>
  );
}

function Card({ i, pub, onOpen }: { i: Item; pub: Pub; onOpen: (id: string) => void }) {
  return (
    <button className="card" onClick={() => onOpen(i.id)}>
      <Cover i={i} pub={pub} />
      <span className="cd-b">
        <span className="cd-t">
          {i.title}
          {isToday(i.created_at) && <span className="nb" title="오늘 등록">N</span>}
        </span>
        <span className="cd-d">{i.description || "설명이 아직 없습니다."}</span>
        <span className="cd-m">
          <span>{i.team}</span><span>{who(i)}</span><span className="mono">{md(i.created_at)}</span>
        </span>
      </span>
    </button>
  );
}

function Row({ i, onOpen }: { i: Item; onOpen: (id: string) => void }) {
  return (
    <div className="brow">
      <button className="tl" onClick={() => onOpen(i.id)}>
        <span className="tt2">{i.title}</span>
        {(i.tools ?? []).slice(0, 2).map((t) => <span key={t} className="tool">{t}</span>)}
        {(i.tools?.length ?? 0) > 2 && <span className="tool more">+{i.tools.length - 2}</span>}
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

function Board({
  title, items, total, onOpen, right, emptyText, view = "list", pub,
}: {
  title: string; items: Item[]; total: number;
  onOpen: (id: string) => void; right?: React.ReactNode; emptyText?: string;
  view?: ViewMode; pub?: Pub;
}) {
  if (view === "card" && pub)
    return (
      <section className="board">
        <div className="bh">
          <h2>{title} <small className="muted">{items.length}{items.length !== total ? ` / ${total}` : ""}건</small></h2>
          <div className="bh-r tools">{right}</div>
        </div>
        {items.length === 0 ? (
          <div className="bempty">{emptyText ?? "아직 등록된 자동화가 없습니다."}</div>
        ) : (
          <div className="cards">{items.map((i) => <Card key={i.id} i={i} pub={pub} onOpen={onOpen} />)}</div>
        )}
      </section>
    );
  return (
    <section className="board">
      <div className="bh">
        <h2>{title} <small className="muted">{items.length}{items.length !== total ? ` / ${total}` : ""}건</small></h2>
        <div className="bh-r tools">{right}</div>
      </div>
      <div className="brow bhead" aria-hidden="true">
        <span>제목</span><span>부서</span><span>등록자</span><span>등록일</span>
      </div>
      {items.length === 0 ? (
        <div className="bempty">{emptyText ?? "아직 등록된 자동화가 없습니다."}</div>
      ) : (
        items.map((i) => <Row key={i.id} i={i} onOpen={onOpen} />)
      )}
    </section>
  );
}

function DetailDrawer({
  item, pub, canEdit, onClose, onEdit, onDelete, onFile, onTeam,
}: {
  item: Item; pub: Pub; canEdit: boolean;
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
            <button className="pill pillBtn" onClick={onTeam} title="이 부서 목록 보기">{item.team}</button>
            <button className="dw-x" onClick={onClose} aria-label="닫기">✕</button>
          </div>
          <h2>{item.title}</h2>
          <div className="dw-meta">
            <span>{who(item)}{item.author_email ? ` · ${item.author_email}` : ""}</span>
            <span className="mono">{ymd(item.created_at)} 등록</span>
          </div>
        </div>
        <div className="dw-b">
          <div className="dw-cover"><Cover i={item} pub={pub} /></div>
          <section className="panel">
            <div className="ph"><h3>자동화 도구</h3></div>
            {item.tools?.length ? (
              <div className="chips">{item.tools.map((t) => <span key={t} className="tool lg">{t}</span>)}</div>
            ) : <p className="muted sm">등록된 도구가 없습니다.</p>}
          </section>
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
  item, pub, teams, defaultTeam, me, direct, editKey, onClose, onSaved,
}: {
  item: Item | null; pub: Pub; teams: string[]; defaultTeam: string; me: Me | null;
  direct: boolean; editKey?: string;
  onClose: () => void; onSaved: (msg: string) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const read = (k: string) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
  const [title, setTitle] = useState(item?.title ?? "");
  const [team, setTeam] = useState(() => {
    if (item) return item.team;
    if (teams.includes(defaultTeam)) return defaultTeam;
    const last = read("aiArchive.team");
    return teams.includes(last) ? last : "";
  });
  const [url, setUrl] = useState(item?.url ?? "");
  const [desc, setDesc] = useState(item?.description ?? "");
  const [tags, setTags] = useState(item?.tags.join(", ") ?? "");
  const [tools, setTools] = useState<string[]>(item?.tools ?? []);
  const [toolText, setToolText] = useState("");
  const toggleTool = (t: string) =>
    setTools((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : cur.length >= MAX_TOOLS ? cur : [...cur, t]));
  // 직접 입력: 쉼표로 여러 개 가능
  const addTyped = () => {
    const add = toolText.split(",").map((x) => x.trim().slice(0, 40)).filter(Boolean);
    if (!add.length) return;
    setTools((cur) => [...cur, ...add.filter((x) => !cur.some((c) => c.toLowerCase() === x.toLowerCase()))].slice(0, MAX_TOOLS));
    setToolText("");
  };
  const [author, setAuthor] = useState(item?.author_name ?? read("aiArchive.name"));
  const [file, setFile] = useState<File | null>(null);
  const [dropFile, setDropFile] = useState(false);
  const [thumb, setThumb] = useState<File | null>(null);
  const [dropThumb, setDropThumb] = useState(false);
  // 고른 이미지 미리보기
  const thumbPreview = useMemo(() => (thumb ? URL.createObjectURL(thumb) : null), [thumb]);
  useEffect(() => () => { if (thumbPreview) URL.revokeObjectURL(thumbPreview); }, [thumbPreview]);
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
    if (u && !/^https:\/\/\S+$/i.test(u)) return setErr("링크는 https:// 로 시작해야 합니다.");
    if (!direct && !author.trim()) return setErr("등록자 이름을 입력해 주세요.");
    if (file && file.size > MAX_FILE) return setErr("파일이 50MB를 넘습니다.");
    if (thumb && !/^image\/(png|jpeg|webp|gif)$/.test(thumb.type)) return setErr("썸네일은 PNG·JPG·WEBP·GIF 이미지만 올릴 수 있습니다.");
    if (thumb && thumb.size > MAX_THUMB) return setErr("썸네일 이미지가 5MB를 넘습니다.");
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
    let thumb_path = item && !dropThumb ? item.thumb_path : null;
    const oldThumb = direct && item?.thumb_path && (dropThumb || thumb) ? item.thumb_path : null;
    if (thumb) {
      const ext = thumb.type.split("/")[1].replace("jpeg", "jpg");
      const path = `${direct && me ? me.id : "anon"}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from(THUMBS).upload(path, thumb, { contentType: thumb.type });
      if (up.error) { setBusy(false); return setErr("썸네일을 올리지 못했습니다: " + up.error.message); }
      thumb_path = path;
    }
    const row = {
      title: t, team: tm, url: u || null, description: desc.trim() || null,
      tags: tags.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10),
      // 입력칸에 적고 '추가'를 안 눌렀어도 함께 저장
      tools: [...tools, ...toolText.split(",").map((x) => x.trim().slice(0, 40)).filter((x) => x && !tools.includes(x))].slice(0, MAX_TOOLS),
      author_name: author.trim().slice(0, 40) || null, file_path, file_name, thumb_path,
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
    if (oldThumb) await supabase.storage.from(THUMBS).remove([oldThumb]);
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
          <div><h2 id="mdl-t">{item ? "자동화 수정" : "자동화 등록"}</h2><div className="mdl-sub">* 표시는 필수 항목입니다.</div></div>
          <button type="button" className="dw-x" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className="mdl-b">
          <div className="fgrid">
            <label className="fld"><span>제목 *</span><input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus placeholder="예: 주간 매출 보고서 자동 작성" /></label>
            <label className="fld"><span>부서 *</span>
              <select value={team} onChange={(e) => setTeam(e.target.value)}>
                <option value="">부서를 고르세요</option>
                {teams.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
          </div>

          <div className="fld">
            <span>자동화 도구 <small className="muted">여러 개 고를 수 있습니다</small></span>
            <div className="toolPick" role="group" aria-label="자동화 도구">
              {[...TOOL_PRESETS, ...tools.filter((t) => !TOOL_PRESETS.includes(t))].map((t) => (
                <button type="button" key={t} className={"tpk" + (tools.includes(t) ? " on" : "")} aria-pressed={tools.includes(t)} onClick={() => toggleTool(t)}>
                  {tools.includes(t) ? "✓ " : ""}{t}
                </button>
              ))}
            </div>
            <div className="toolAdd">
              <input type="text" value={toolText} onChange={(e) => setToolText(e.target.value)} maxLength={120}
                placeholder="목록에 없는 도구 직접 입력 (예: 사내 챗봇)"
                aria-label="자동화 도구 직접 입력"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } }} />
              <button type="button" className="btn ghost sm" onClick={addTyped}>추가</button>
            </div>
          </div>
          <label className="fld"><span>링크</span><input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" maxLength={2000} /></label>
          <label className="fld"><span>설명</span><textarea rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={2000} placeholder="어떤 업무를 어떻게 자동화했고, 얼마나 시간이 줄었는지" /></label>
          <div className="fgrid">
            <label className="fld"><span>태그 (쉼표로 구분)</span><input type="text" value={tags} onChange={(e) => setTags(e.target.value)} maxLength={300} placeholder="보고서, 엑셀" /></label>
            <label className="fld"><span>등록자 이름{direct ? "" : " *"}</span><input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={40} placeholder={me ? me.email.split("@")[0] : "예: 홍길동"} /></label>
          </div>
          <div className="fld">
            <span>썸네일 이미지 <small className="muted">선택 · 목록 카드에 보입니다 (5MB까지). 없으면 표지를 자동으로 만듭니다.</small></span>
            <div className="thumbPick">
              <div className="thumbPrev">
                {thumbPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbPreview} alt="고른 썸네일 미리보기" />
                ) : item?.thumb_path && !dropThumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pub(item.thumb_path)} alt="현재 썸네일" />
                ) : (
                  <span className="muted sm">자동 표지</span>
                )}
              </div>
              <div className="thumbAct">
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="썸네일 이미지"
                  onChange={(e) => { setThumb(e.target.files?.[0] ?? null); setDropThumb(false); }} />
                {(thumb || (item?.thumb_path && !dropThumb)) && (
                  <button type="button" className="lnk" onClick={() => { setThumb(null); setDropThumb(true); }}>썸네일 빼기</button>
                )}
              </div>
            </div>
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
