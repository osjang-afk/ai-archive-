"use client";
// 자세히 보기 화면: 표지, 기본 정보, 회장님 열람 상태, Claude(youtube-visual-manual 스킬)로 쓴 전체 글
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { createClient } from "@/lib/supabase/client";
import type { Item } from "@/lib/types";
import type { ItemData } from "@/lib/load";
import {
  BUCKET, BossBadge, Cover, Gnb, SITE, SKILL, hostLabel, isArtifact, skillPrompt, usePub, who, ymd,
} from "./shared";

const teamHref = (t: string) => "/depts#t=" + encodeURIComponent(t);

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
  const prompt = skillPrompt(item.title, item.url ?? "");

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
        <div className="crumb">
          <Link href="/">{SITE}</Link><span aria-hidden="true">›</span>
          <Link href="/depts">부서별 자동화</Link><span aria-hidden="true">›</span>
          <Link href={teamHref(item.team)}>{item.team}</Link><span aria-hidden="true">›</span>
          <span>자세히 보기</span>
        </div>
        {loadError && <div className="wnote warn">{loadError}</div>}

        <header className="dt-head">
          <div className="frow">
            <Link className="pill pillBtn" href={teamHref(item.team)}>{item.team}</Link>
            {item.tools?.map((t) => <span key={t} className="tool lg">{t}</span>)}
          </div>
          <h1>{item.title}</h1>
          <div className="dt-meta">
            <span>{who(item)}{item.author_email ? ` · ${item.author_email}` : ""}</span>
            <span className="mono">{ymd(item.created_at)} 등록</span>
          </div>
          <div className="dt-acts">
            {link && <a className="btn" href={link} target="_blank" rel="noopener noreferrer">{isArtifact(link) ? "아티팩트 열기" : "링크 열기"} ↗</a>}
            {item.file_path && <button className="btn ghost" onClick={openFile}>첨부 파일 열기</button>}
            <Link className="btn ghost" href={teamHref(item.team)}>← {item.team} 목록</Link>
          </div>
        </header>

        <div className="dt">
          <div className="stack">
            {item.detail?.trim() ? (
              <article className="article">
                <ReactMarkdown remarkPlugins={[remarkGfm]}
                  components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}>
                  {item.detail}
                </ReactMarkdown>
              </article>
            ) : (
              <section className="panel dt-empty">
                <h2>아직 자세히 보기 글이 없습니다</h2>
                <p className="muted" style={{ margin: 0 }}>
                  등록한 부서가 Claude에서 <b className="mono">{SKILL}</b> 스킬로 글을 써서, 이 자동화의 “수정” 화면 “자세히 보기 글”에 붙여 넣으면 여기에 보입니다.
                  아래 요청문을 Claude에 그대로 보내면 됩니다.
                </p>
                <pre>{prompt}</pre>
                <button className="btn ghost sm" onClick={copy}>요청문 복사</button>
              </section>
            )}
          </div>

          <aside className="dt-side">
            <div className="dt-cover"><Cover i={item} pub={pub} /></div>
            {isArtifact(item.url) && (
              <section className="panel">
                <div className="ph"><h3>회장님 열람</h3></div>
                <BossBadge i={item} full />
              </section>
            )}
            <section className="panel">
              <div className="ph"><h3>요약</h3></div>
              {item.description ? <p className="desc">{item.description}</p> : <p className="muted sm">요약이 없습니다.</p>}
              {item.tags.length > 0 && <div className="chips" style={{ marginTop: 10 }}>{item.tags.map((t) => <span key={t} className="chip">#{t}</span>)}</div>}
            </section>
            <section className="panel">
              <div className="ph"><h3>바로가기</h3></div>
              <div className="links">
                {link ? (
                  <a className="jbl" href={link} target="_blank" rel="noopener noreferrer"><b>{hostLabel(link) || "링크"}</b><span>{link}</span></a>
                ) : <p className="muted sm">등록된 링크가 없습니다.</p>}
                {item.file_path && <button className="jbl" onClick={openFile}><b>첨부 파일</b><span>{item.file_name || "첨부 파일"}</span></button>}
              </div>
            </section>
          </aside>
        </div>
        {msg && <div className="toast" role="status">{msg}</div>}
      </main>
    </div>
  );
}
