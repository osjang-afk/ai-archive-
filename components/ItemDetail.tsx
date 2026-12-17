"use client";
// 자세히 보기 — 회장님 오토보드 「내 자동화 소개」·「유튜브 리서치」 자세히 보기와 같은 짜임
//  경로 · [← 목록] 형태 ……… [링크 열기 ↗] · 제목 · 등록자·날짜
//  · 자동화 링크 카드 · (아티팩트면) 회장님 열람
//  · 비주얼 설명서: 머리(제목) · 바로가기 칩(누르면 그 절로 부드럽게 스크롤, 위에 붙어 따라옴) · PART 1, 2 … 절
//    본문은 등록 부서가 Claude 의 youtube-visual-manual 스킬로 쓴 마크다운입니다(## 제목마다 한 절).
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { createClient } from "@/lib/supabase/client";
import type { Item } from "@/lib/types";
import type { ItemData } from "@/lib/load";
import {
  BUCKET, BossBadge, Cover, Gnb, PausedBadge, SITE, SKILL, isArtifact, kindLabel, skillPrompt, usePub, who, ymd,
} from "./shared";

const teamHref = (t: string) => "/depts#t=" + encodeURIComponent(t);
const plain = (s: string) => s.replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();

type Sec = { title: string; body: string };
// 마크다운을 ## 제목 단위로 나눕니다. 맨 앞 # 제목은 머리 제목으로 씁니다.
function split(md: string): { head: string; intro: string; secs: Sec[] } {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  let head = "", fence = false;
  const intro: string[] = [];
  const secs: Sec[] = [];
  for (const l of lines) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (!fence && /^#\s+/.test(l) && !head && !secs.length && !intro.some((x) => x.trim())) { head = plain(l.replace(/^#\s+/, "")); continue; }
    if (!fence && /^##\s+/.test(l)) { secs.push({ title: plain(l.replace(/^##\s+/, "")), body: "" }); continue; }
    if (secs.length) secs[secs.length - 1].body += l + "\n";
    else intro.push(l);
  }
  return { head, intro: intro.join("\n").trim(), secs };
}

function Md({ text }: { text: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]}
      components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}>
      {text}
    </ReactMarkdown>
  );
}

export default function ItemDetail({ item, me, isAdmin, signedIn, loadError }: ItemData & { item: Item }) {
  const supabase = useMemo(() => createClient(), []);
  const pub = usePub();
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 3500);
    return () => clearTimeout(t);
  }, [msg]);
  const link = item.url && /^https:\/\//i.test(item.url) ? item.url : null;
  let host = "";
  try { host = link ? new URL(link).host : ""; } catch { host = ""; }
  const prompt = skillPrompt(item.title, item.url ?? "");
  const doc = useMemo(() => split(item.detail?.trim() ?? ""), [item.detail]);
  const hasDoc = Boolean(item.detail?.trim());
  const go = (i: number) => document.getElementById("sec-" + i)?.scrollIntoView({ block: "start", behavior: "smooth" });

  async function openFile() {
    if (!item.file_path) return;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(item.file_path, 60);
    if (error || !data) return setMsg("파일을 열지 못했습니다.");
    window.open(data.signedUrl, "_blank", "noopener");
  }
  async function copy() {
    try { await navigator.clipboard.writeText(prompt); setMsg("요청문을 복사했습니다."); } catch { setMsg("복사하지 못했습니다."); }
  }

  return (
    <div>
      <Gnb page={null} me={me} isAdmin={isAdmin} signedIn={signedIn} />
      <main>
        <div className="yt-detail">
          <div className="crumb">
            <Link href="/">{SITE}</Link><span aria-hidden="true">›</span>
            <Link href={teamHref(item.team)}>{item.team}</Link><span aria-hidden="true">›</span>
            <span>{item.title}</span>
          </div>
          {loadError && <div className="wnote warn">{loadError}</div>}

          <div className="dt-bar">
            <Link className="btn ghost sm" href={teamHref(item.team)}>← 목록</Link>
            <span className="chip2 kind">{kindLabel(item)}</span>
            {item.tools?.map((t) => <span key={t} className="chip2">{t}</span>)}
            <span className="sp-gap" />
            {item.link_state === "paused" && <PausedBadge i={item} />}
            {link && <a className="btn ghost sm" href={link} target="_blank" rel="noopener noreferrer">링크 열기 ↗</a>}
          </div>
          <div>
            <h1 className="dt-h1">{item.title}</h1>
            <span className="muted dt-by">{[who(item), item.team, ymd(item.created_at)].join(" · ")}</span>
          </div>

          {(item.thumb_path || kindLabel(item) === "영상 링크") && (
            link ? <a className="yvcard" href={link} target="_blank" rel="noopener noreferrer" aria-label={item.title + " — 링크 열기"}><Cover i={item} pub={pub} /></a>
              : <div className="yvcard"><Cover i={item} pub={pub} /></div>
          )}
          {(link || item.file_path) && (
            <section className="ypanel">
              <div className="yph"><h2>자동화 링크</h2><span className="sp-gap" /><span className="muted sm">{who(item)} · {ymd(item.created_at)}</span></div>
              {link && (
                <a className={"yaltlink" + (item.link_state === "paused" ? " off" : "")} href={link} target="_blank" rel="noopener noreferrer">
                  <b>{isArtifact(link) ? "Claude 아티팩트" : host || link}</b><span className="muted">{link}</span>
                  <em>{item.link_state === "paused" ? "열기 ↗ (지금은 앱이 정지되어 열리지 않습니다)" : "열기 ↗"}</em>
                </a>
              )}
              <PausedBadge i={item} full />
              {item.file_path && (
                <button className="yaltlink" onClick={openFile}>
                  <b>첨부 파일</b><span className="muted">{item.file_name || "첨부 파일"}</span><em>내려받기 ↓</em>
                </button>
              )}
            </section>
          )}

          {isArtifact(item.url) && (
            <section className="ypanel">
              <div className="yph"><h2>회장님 열람</h2></div>
              <BossBadge i={item} full />
            </section>
          )}

          {hasDoc ? (
            <article className="yvm">
              <header className="vhero">
                <div className="mono veb">자동화 소개 · 비주얼 설명서</div>
                <h1>{doc.head || item.title}</h1>
                <div className="vmeta2">
                  <span>부서 <b>{item.team}</b></span>
                  <span>등록 <b>{who(item)}</b></span>
                  {item.tools?.[0] && <span>도구 <b>{item.tools.join(", ")}</b></span>}
                  {link && <a href={link} target="_blank" rel="noopener noreferrer">원본 열기 ↗</a>}
                </div>
              </header>
              {doc.secs.length > 1 && (
                <nav className="ytoc" aria-label="바로가기">
                  {doc.secs.map((s, i) => <button key={i} className="chip2 tap" onClick={() => go(i)}>{s.title}</button>)}
                </nav>
              )}
              {doc.intro && <section className="vsec"><div className="article"><Md text={doc.intro} /></div></section>}
              {doc.secs.map((s, i) => (
                <section key={i} className="vsec" id={"sec-" + i}>
                  <div className="vsh"><span className="mono vpart">PART {i + 1}</span><h2>{s.title}</h2></div>
                  <div className="article"><Md text={s.body} /></div>
                </section>
              ))}
              <footer className="vfoot">Claude 의 <span className="mono">{SKILL}</span> 스킬로 쓴 글입니다.</footer>
            </article>
          ) : (
            <>
              <section className="ypanel">
                <h2>설명</h2>
                {item.description ? <p className="desc">{item.description}</p> : <p className="muted">설명이 없습니다.</p>}
                {item.tags.length > 0 && <div className="chips2">{item.tags.map((t) => <span key={t} className="chip2">#{t}</span>)}</div>}
              </section>
              <section className="ypanel dt-empty">
                <h2>아직 비주얼 설명서가 없습니다</h2>
                <p className="muted">
                  등록한 부서가 Claude 에서 <b className="mono">{SKILL}</b> 스킬로 글을 써서 이 자동화의 “수정” 화면 “자세히 보기 글”에 붙여 넣으면,
                  유튜브 리서치처럼 바로가기와 PART 절로 나뉘어 여기에 보입니다. 아래 요청문을 Claude 에 그대로 보내면 됩니다.
                </p>
                <pre>{prompt}</pre>
                <button className="btn ghost sm" onClick={copy}>요청문 복사</button>
              </section>
            </>
          )}
        </div>
        {msg && <div className="toast" role="status">{msg}</div>}
      </main>
    </div>
  );
}
