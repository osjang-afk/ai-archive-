"use client";
// 대시보드·부서별 화면·자세히 보기 화면이 함께 쓰는 것들
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Item } from "@/lib/types";
import ThemeToggle from "./ThemeToggle";
import CoverArt, { artKind } from "./CoverArt";

export const BUCKET = "attachments";
export const THUMBS = "thumbs"; // 썸네일 이미지(공개 버킷)
export const SITE = "부서별 AI 자동화 모음";
export const BOSS_EMAIL = "boss@isens.camp";
export const SKILL = "youtube-visual-manual";
// 첫 화면은 전체 대시보드, 부서별 화면은 /depts
// 지시 이행(/directives)은 회장님 지시가 부서·사람별로 어떻게 이행되는지 관리합니다(로그인 필요).
export const PAGES = {
  dashboard: { href: "/", label: "전체 대시보드" },
  depts: { href: "/depts", label: "부서별 자동화" },
  directives: { href: "/directives", label: "지시 이행" },
} as const;
export type Page = keyof typeof PAGES;
export type Pub = (path: string) => string;
export type Me = { id: string; email: string };

export const ko = (a: string, b: string) => a.localeCompare(b, "ko");
export const who = (i: Item) => i.author_name || (i.author_email ? i.author_email.split("@")[0] : "구성원");
export const ymd = (s: string) => {
  const d = new Date(s);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};
export const md = (s: string) => {
  const d = new Date(s);
  return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};
export const isToday = (s: string) => new Date(s).toDateString() === new Date().toDateString();
export const itemHref = (id: string) => `/item/${id}`;
export const isArtifact = (u: string | null) => Boolean(u && /^https:\/\/claude\.ai\/artifact\//i.test(u));

// 등록할 때 Claude 에 그대로 붙여 넣는 요청문(자세히 보기 글 작성용)
export const skillPrompt = (title: string, url: string) =>
  `${SKILL} 스킬을 사용해서 아래 자동화의 "자세히 보기" 글을 마크다운으로 작성해 줘. ` +
  `무엇을 자동화했는지, 쓰는 방법(단계별), 화면 설명, 효과(줄어든 시간), 주의할 점을 넣어 줘.\n` +
  `- 자동화: ${title || "(제목)"}\n- 링크: ${url || "(링크)"}`;

// 썸네일 이미지 공개 주소
export function usePub(): Pub {
  const supabase = useMemo(() => createClient(), []);
  return useCallback<Pub>((path) => supabase.storage.from(THUMBS).getPublicUrl(path).data.publicUrl, [supabase]);
}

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
// 카드·미리 보기에 붙는 형태 표시 (회장님 오토보드의 「형태」 칩과 같은 자리)
export const kindLabel = (i: Item) =>
  isArtifact(i.url) ? "Claude 아티팩트" : ytId(i.url) ? "영상 링크" : i.url ? "링크" : i.file_path ? "첨부 파일" : "설명";
export const hostLabel = (u: string | null) => {
  if (!u) return "";
  if (isArtifact(u)) return "Claude 아티팩트";
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
};

// 썸네일: 올린 이미지 → 유튜브 썸네일 → 자동 표지(종류별 화면 그림) 순서
export function Cover({ i, pub }: { i: Item; pub: Pub }) {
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

// 회장님 열람 상태. Claude 아티팩트 링크에만 표시합니다.
//  ok: AI 점검 결과 회장님이 가입 없이 열 수 있음
//  users / blocked: AI 점검에서 공유가 확인되지 않음
//  점검 전: 등록자가 공유했다고 확인했는지만 표시
export function bossState(i: Item): { tone: "ok" | "warn" | "bad" | "wait"; label: string; help: string } | null {
  if (!isArtifact(i.url)) return null;
  if (i.boss_check === "ok") return { tone: "ok", label: "회장님 열람 가능", help: "AI 점검: 회사 구성원 누구나 열 수 있게 공유되어 있습니다." };
  if (i.boss_check === "users")
    return { tone: "warn", label: "회장님 공유 확인 필요", help: `AI 점검: 특정 사람에게만 공유되어 있습니다. ${BOSS_EMAIL} 가 포함됐는지 등록 부서가 확인해 주세요.` };
  if (i.boss_check === "blocked")
    return { tone: "bad", label: "회장님 열람 불가", help: `AI 점검: 아티팩트가 공유되지 않았거나 지워졌습니다. 등록 부서가 ${BOSS_EMAIL} 에게 공유해 주세요.` };
  if (i.boss_shared) return { tone: "wait", label: "공유 확인됨 · AI 점검 전", help: "등록자가 회장님께 공유했다고 확인했습니다. AI 점검을 기다리는 중입니다." };
  return { tone: "bad", label: "회장님 공유 미확인", help: `등록자가 아직 ${BOSS_EMAIL} 공유를 확인하지 않았습니다.` };
}

export function BossBadge({ i, full = false }: { i: Item; full?: boolean }) {
  const s = bossState(i);
  if (!s) return null;
  return (
    <span className={"boss " + s.tone} title={s.help}>
      {s.tone === "ok" ? "✓ " : s.tone === "wait" ? "· " : "! "}
      {s.label}
      {full && <small>{s.help}</small>}
    </span>
  );
}

// 상단 메뉴(왼쪽 메뉴 없이 이 줄 하나로 이동합니다)
export function Gnb({
  page, me, isAdmin, signedIn, onAdd, onNav,
}: {
  page: Page | null; me: Me | null; isAdmin: boolean; signedIn: boolean;
  onAdd?: () => void; onNav?: (p: Page, e: React.MouseEvent) => void;
}) {
  return (
    <header className="gnb">
      <Link className="home" href="/" aria-label="첫 화면(전체 대시보드)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></svg>
        <span className="hl">아이센스</span>
      </Link>
      <nav className="gmenu" aria-label="주 메뉴">
        {(Object.keys(PAGES) as Page[]).map((p) => (
          <Link key={p} href={PAGES[p].href} className={page === p ? "on" : ""} aria-current={page === p ? "page" : undefined}
            onClick={(e) => onNav?.(p, e)}>
            {p === "dashboard" && (
              <svg className="gi" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>
            )}
            {p === "depts" && (
              <svg className="gi" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
            )}
            {p === "directives" && (
              <svg className="gi" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 11l2 2 4-4" /><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 17h8" /></svg>
            )}
            {PAGES[p].label}
          </Link>
        ))}
      </nav>
      <div className="gright">
        {onAdd && <button className="gadd" onClick={onAdd}>+ <span className="gl">자동화 </span>등록</button>}
        <ThemeToggle />
        {me && <span className="me"><b>{me.email.split("@")[0]}</b>{isAdmin ? " · 관리자" : ""}</span>}
        {signedIn ? (
          <form action="/auth/signout" method="post"><button className="gbtn">로그아웃</button></form>
        ) : (
          <a className="gbtn" href={page === "directives" ? "/login?next=/directives" : "/login"}>로그인</a>
        )}
      </div>
    </header>
  );
}
