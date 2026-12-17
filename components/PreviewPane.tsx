"use client";
// 미리 보기 패널 — 회장님 오토보드(유튜브 리서치·내 자동화 소개)의 오른쪽 패널과 같은 모양·동작
//  · 카드를 누르면 오른쪽에서 열리고, 본문은 가려지지 않고 패널 폭만큼 왼쪽으로 밀립니다(넓은 화면).
//  · 위 막대: 뒤로 · 미리 보기 · n / 전체 · 이전 · 다음 · 자세히 보기 · 닫기
//  · 키보드: Esc 닫기, ← → 이전·다음 글
//  · 패널 왼쪽 가장자리를 끌면 폭이 바뀝니다(두 번 누르면 기본 폭).
//  · 좁은 화면(767px 이하)에서는 화면을 덮고, 바깥을 누르면 닫힙니다.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Item } from "@/lib/types";
import { BossBadge, Cover, PausedBadge, isArtifact, itemHref, kindLabel, who, ymd, type Pub } from "./shared";

const DEF_W = 760;
const KEY = "aia-panew";
const clampW = (w: number) => Math.round(Math.min(Math.max(420, w), Math.max(420, window.innerWidth - 80)));
const readW = () => {
  try { const v = Number(localStorage.getItem(KEY)); return v > 0 ? v : DEF_W; } catch { return DEF_W; }
};

export default function PreviewPane({
  item, index, total, pub, canEdit, onClose, onStep, onEdit, onDelete, onFile, onTeam,
}: {
  item: Item; index: number; total: number; pub: Pub; canEdit: boolean;
  onClose: () => void; onStep: (d: number) => void;
  onEdit: () => void; onDelete: () => void; onFile: () => void; onTeam: () => void;
}) {
  const [w, setW] = useState(readW);
  const [armed, setArmed] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // 본문을 패널 폭만큼 민다(--panew). 닫히면 되돌립니다.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("paneopen");
    root.style.setProperty("--panew", `min(${w}px, 94vw)`);
  }, [w]);
  useEffect(() => () => {
    const root = document.documentElement;
    root.classList.remove("paneopen");
    root.style.removeProperty("--panew");
  }, []);
  // 다른 글로 넘어가면 패널 안 스크롤을 맨 위로
  useEffect(() => { scrollRef.current?.scrollTo(0, 0); }, [item.id]);

  const act = useRef({ onClose, onStep });
  useEffect(() => { act.current = { onClose, onStep }; });
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (document.querySelector(".mdl")) return; // 등록·수정 창이 먼저
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === "Escape") act.current.onClose();
      else if (e.key === "ArrowLeft") act.current.onStep(-1);
      else if (e.key === "ArrowRight") act.current.onStep(1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  // 왼쪽 가장자리 끌어서 폭 바꾸기
  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = w;
    const move = (ev: PointerEvent) => setW(clampW(w0 - (ev.clientX - x0)));
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.classList.remove("dragging");
      try { localStorage.setItem(KEY, String(clampW(w0 - (ev.clientX - x0)))); } catch { /* 저장 못 해도 동작에는 지장 없음 */ }
    };
    document.body.classList.add("dragging");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const resetW = () => { setW(DEF_W); try { localStorage.removeItem(KEY); } catch { /* 무시 */ } };

  const link = item.url && /^https:\/\//i.test(item.url) ? item.url : null;
  const summary = item.description?.split("\n").map((x) => x.trim()).find(Boolean) ?? "";

  return (
    <>
      <div className="pane-back" onClick={onClose} />
      <aside className="sidepane" role="dialog" aria-label="미리 보기" style={{ width: `min(${w}px, 94vw)` }}>
        <div className="splitbar" role="separator" aria-orientation="vertical" title="끌어서 폭 조절 (두 번 누르면 기본 폭)"
          onPointerDown={startDrag} onDoubleClick={resetW} />
        <div className="sp-bar">
          <button className="btn ghost sm sp-back" onClick={onClose}><Ico d="M15 18l-6-6 6-6" />뒤로</button>
          <strong className="sp-ttl">미리 보기</strong>
          <span className="sp-gap" />
          <span className="mono sp-n">{index + 1} / {total}</span>
          <button className="ibtn" aria-label="이전 글" title="이전 글 (←)" onClick={() => onStep(-1)}><Ico d="M15 18l-6-6 6-6" /></button>
          <button className="ibtn" aria-label="다음 글" title="다음 글 (→)" onClick={() => onStep(1)}><Ico d="M9 18l6-6-6-6" /></button>
          <Link className="ibtn" href={itemHref(item.id)} aria-label="자세히 보기" title="자세히 보기">
            <Ico d="M12 3 2 8l10 5 10-5-10-5zM2 13l10 5 10-5M2 18l10 5 10-5" />
          </Link>
          <button className="ibtn" aria-label="닫기" title="닫기 (Esc)" onClick={onClose}><Ico d="M18 6 6 18M6 6l12 12" /></button>
        </div>

        <div className="sp-scroll" ref={scrollRef}>
          {link ? (
            <a className="sp-shot" href={link} target="_blank" rel="noopener noreferrer" title="링크 열기"><Cover i={item} pub={pub} /></a>
          ) : (
            <div className="sp-shot"><Cover i={item} pub={pub} /></div>
          )}
          <div className="vinfo">
            <div className="chips2">
              <button className="chip2 tap" onClick={onTeam} title="이 부서 목록 보기">{item.team}</button>
              <span className="chip2 kind">{kindLabel(item)}</span>
              {item.tools?.map((t) => <span key={t} className="chip2">{t}</span>)}
            </div>
            <h2 className="vinfo-t">{item.title}</h2>
            {summary && <p className="vinfo-desc">{summary}</p>}
            <dl className="vmeta">
              <dt>등록</dt><dd>{who(item)}</dd>
              <dt>날짜</dt><dd className="mono">{ymd(item.created_at)}</dd>
              <dt>부서</dt><dd>{item.team}</dd>
              <dt>형태</dt><dd>{kindLabel(item)}</dd>
              {item.tags.length > 0 && <><dt>태그</dt><dd>{item.tags.map((t) => "#" + t).join(" ")}</dd></>}
              {item.file_path && <><dt>첨부</dt><dd><button className="lnk" onClick={onFile}>{item.file_name || "첨부 파일"}</button></dd></>}
            </dl>
            {isArtifact(item.url) && <BossBadge i={item} full />}
            <PausedBadge i={item} full />
            <Link className="btn btn-use" href={itemHref(item.id)}>
              <Ico d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6zM14 3v6h6" />자세히 보기
            </Link>
            {link && <a className="btn ghost btn-open" href={link} target="_blank" rel="noopener noreferrer">{item.link_state === "paused" ? "링크 열기 ↗ (지금은 정지됨)" : "링크 열기 ↗"}</a>}
            {canEdit && (
              <div className="frow sp-edit">
                <button className="btn ghost sm" onClick={onEdit}>수정</button>
                {armed ? (
                  <>
                    <button className="btn danger sm" onClick={onDelete}>정말 삭제</button>
                    <button className="btn ghost sm" onClick={() => setArmed(false)}>취소</button>
                  </>
                ) : (
                  <button className="kdel" onClick={() => setArmed(true)}>삭제</button>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

function Ico({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
