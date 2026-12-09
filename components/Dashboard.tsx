"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Category, Item } from "@/lib/types";
import TrendChart from "./TrendChart";

const PAL = ["#2f8fd0", "#ff7a1a", "#1aa39a", "#d6457a", "#e0a400", "#5b6b8c", "#7a9e3b", "#b0632e"];
const BUCKET = "attachments";
const MAX_FILE = 50 * 1024 * 1024;

type Props = {
  items: Item[];
  categories: Category[];
  me: { id: string; email: string };
  isAdmin: boolean;
  loadError: string;
};
type Sort = "new" | "old" | "title" | "team";

const fmtDate = (s: string) => {
  const d = new Date(s);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};
const who = (i: Item) => i.author_name || (i.author_email ? i.author_email.split("@")[0] : "구성원");
const ko = (a: string, b: string) => a.localeCompare(b, "ko");

export default function Dashboard({ items, categories, me, isAdmin, loadError }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [, startTransition] = useTransition();
  const refresh = () => startTransition(() => router.refresh());

  const [q, setQ] = useState("");
  const [team, setTeam] = useState("");
  const [cat, setCat] = useState("");
  const [sort, setSort] = useState<Sort>("new");
  const [editing, setEditing] = useState<Item | null | undefined>(undefined); // undefined = 닫힘, null = 새 등록
  const [toast, setToast] = useState("");
  const [armed, setArmed] = useState("");
  const [newCat, setNewCat] = useState("");

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const allCats = useMemo(() => {
    const s = categories.map((c) => c.name);
    for (const it of items) if (!s.includes(it.category)) s.push(it.category);
    return s;
  }, [categories, items]);
  const color = (c: string) => {
    const i = allCats.indexOf(c);
    return i < 0 ? "#8899aa" : PAL[i % PAL.length];
  };

  const teams = useMemo(() => [...new Set(items.map((i) => i.team))].sort(ko), [items]);
  const catCount = useMemo(() => {
    const m: Record<string, number> = {};
    for (const i of items) m[i.category] = (m[i.category] || 0) + 1;
    return m;
  }, [items]);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const thisMonth = items.filter((i) => new Date(i.created_at).getTime() >= monthStart).length;

  const teamRows = useMemo(() => {
    const by: Record<string, { n: number; c: Record<string, number> }> = {};
    for (const it of items) {
      const t = (by[it.team] ??= { n: 0, c: {} });
      t.n++;
      t.c[it.category] = (t.c[it.category] || 0) + 1;
    }
    return Object.entries(by).sort((a, b) => b[1].n - a[1].n || ko(a[0], b[0]));
  }, [items]);
  const teamMax = teamRows[0]?.[1].n || 1;

  const view = useMemo(() => {
    const s = q.trim().toLowerCase();
    const v = items.filter(
      (i) =>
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
  }, [items, q, team, cat, sort]);

  async function openFile(it: Item) {
    if (!it.file_path) return;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(it.file_path, 60);
    if (error || !data) return setToast("파일을 열지 못했습니다.");
    window.open(data.signedUrl, "_blank", "noopener");
  }

  async function remove(it: Item) {
    if (armed !== it.id) {
      setArmed(it.id);
      setTimeout(() => setArmed((a) => (a === it.id ? "" : a)), 3000);
      return;
    }
    setArmed("");
    const { error } = await supabase.from("items").delete().eq("id", it.id);
    if (error) return setToast("삭제하지 못했습니다: " + error.message);
    if (it.file_path) await supabase.storage.from(BUCKET).remove([it.file_path]);
    setToast(`“${it.title}”을(를) 삭제했습니다.`);
    refresh();
  }

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCat.trim().slice(0, 20);
    if (!name) return;
    if (allCats.includes(name)) return setToast("이미 있는 카테고리입니다.");
    const { error } = await supabase.from("categories").insert({ name });
    if (error) return setToast("카테고리를 추가하지 못했습니다: " + error.message);
    setNewCat("");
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

  return (
    <>
      <header className="band top">
        <div className="wrap hero">
          <div>
            <h1>팀별 AI 산출물 보관함</h1>
            <p className="lede">각 팀이 AI로 만든 결과물과 아티팩트를 한곳에 등록하고, 팀·카테고리·검색어로 찾아봅니다.</p>
          </div>
          <div className="heroActs">
            <button className="pri" onClick={() => setEditing(null)}>+ 산출물 등록</button>
            <form action="/auth/signout" method="post" className="who">
              <span>{me.email}</span>
              <button className="link">로그아웃</button>
            </form>
          </div>
        </div>
        <div className="wrap kpis">
          <Kpi n={items.length} label="전체 산출물" />
          <Kpi n={thisMonth} label={`${now.getMonth() + 1}월 등록`} />
          <Kpi n={teams.length} label="등록한 팀" />
          <Kpi n={allCats.length} label="카테고리" />
        </div>
      </header>

      <section className="band">
        <div className="wrap grid2">
          <div className="panel">
            <h2>팀별 등록 현황</h2>
            <p className="note">막대를 누르면 아래 목록이 그 팀 것만 보여 줍니다.</p>
            {teamRows.length === 0 ? (
              <p className="empty">아직 등록된 산출물이 없습니다.</p>
            ) : (
              teamRows.map(([t, v]) => (
                <button key={t} className={"tr" + (team === t ? " on" : "")} title={t} onClick={() => setTeam(team === t ? "" : t)}>
                  <span>{t}</span>
                  <span className="bar" style={{ width: `${(v.n / teamMax) * 100}%` }}>
                    {allCats.filter((c) => v.c[c]).map((c) => (
                      <i key={c} title={`${c} ${v.c[c]}건`} style={{ width: `${(v.c[c] / v.n) * 100}%`, background: color(c) }} />
                    ))}
                  </span>
                  <b>{v.n}</b>
                </button>
              ))
            )}
            <div className="legend">
              {allCats.map((c) => (
                <span key={c}><i className="dot" style={{ background: color(c) }} />{c}</span>
              ))}
            </div>
          </div>
          <div className="panel">
            <h2>최근 12주 등록 추이</h2>
            <p className="note">주 단위(월요일 시작) 등록 건수, 주황색이 이번 주</p>
            <TrendChart dates={items.map((i) => i.created_at)} />
          </div>
        </div>
      </section>

      <section className="band" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="listHead">
            <h2>보관함</h2>
            <span>{view.length}건{view.length !== items.length ? ` / 전체 ${items.length}건` : ""}</span>
          </div>
          {loadError && <p className="err">{loadError}</p>}
          <div className="filters">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목, 설명, 태그, 팀, 등록자 검색" aria-label="검색" />
            <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="팀">
              <option value="">모든 팀</option>
              {teams.map((t) => <option key={t}>{t}</option>)}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="정렬">
              <option value="new">최신 등록순</option>
              <option value="old">오래된 순</option>
              <option value="title">제목순</option>
              <option value="team">팀 이름순</option>
            </select>
          </div>
          <div className="chips">
            <button className={"chip" + (cat === "" ? " on" : "")} onClick={() => setCat("")}>전체 {items.length}</button>
            {allCats.map((c) => (
              <span key={c} className={"chip" + (cat === c ? " on" : "")}>
                <button className="chipBtn" onClick={() => setCat(c)}>
                  <i className="dot" style={{ background: color(c) }} />{c} {catCount[c] || 0}
                </button>
                {isAdmin && !catCount[c] && (
                  <button className="x" aria-label={`${c} 카테고리 삭제`} title="카테고리 삭제" onClick={() => removeCategory(c)}>×</button>
                )}
              </span>
            ))}
            <form className="addCat" onSubmit={addCategory}>
              <input value={newCat} onChange={(e) => setNewCat(e.target.value)} maxLength={20} placeholder="새 카테고리" aria-label="새 카테고리 이름" />
              <button className="ghost">추가</button>
            </form>
          </div>

          {view.length === 0 ? (
            <p className="empty">
              {items.length ? "조건에 맞는 산출물이 없습니다. 필터를 바꿔 보세요." : "아직 등록된 산출물이 없습니다. 위의 “+ 산출물 등록”으로 첫 산출물을 올려 주세요."}
            </p>
          ) : (
            <table className="stack">
              <thead>
                <tr><th>제목</th><th>팀</th><th>카테고리</th><th>등록자</th><th>등록일</th><th>첨부</th><th></th></tr>
              </thead>
              <tbody>
                {view.map((i) => {
                  const mine = isAdmin || i.author_id === me.id;
                  return (
                    <tr key={i.id}>
                      <td data-l="제목" className="t">
                        {i.url && /^https:\/\//i.test(i.url) ? (
                          <a href={i.url} target="_blank" rel="noopener noreferrer">{i.title}</a>
                        ) : (
                          <strong>{i.title}</strong>
                        )}
                        {i.description && <div className="desc">{i.description}</div>}
                        {i.tags.length > 0 && <div className="tags">{i.tags.map((t) => <span key={t}>#{t}</span>)}</div>}
                      </td>
                      <td data-l="팀">{i.team}</td>
                      <td data-l="카테고리" className="cat"><i className="dot" style={{ background: color(i.category) }} />{i.category}</td>
                      <td data-l="등록자">{who(i)}</td>
                      <td data-l="등록일" className="nw">{fmtDate(i.created_at)}</td>
                      <td data-l="첨부">{i.file_path && <button className="link file" title={i.file_name ?? ""} onClick={() => openFile(i)}>파일 열기</button>}</td>
                      <td data-l="">
                        {mine && (
                          <div className="acts">
                            <button className="ghost" onClick={() => setEditing(i)}>수정</button>
                            <button className={"ghost del" + (armed === i.id ? " arm" : "")} onClick={() => remove(i)}>
                              {armed === i.id ? "삭제 확인" : "삭제"}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="small">등록한 사람과 시각이 함께 저장되며, 회사 계정으로 로그인한 구성원은 모두 목록을 볼 수 있습니다.</p>
        </div>
      </section>

      {editing !== undefined && (
        <ItemDialog
          item={editing}
          categories={allCats}
          teams={teams}
          defaultCat={cat}
          me={me}
          onClose={() => setEditing(undefined)}
          onSaved={(msg) => {
            setEditing(undefined);
            setToast(msg);
            refresh();
          }}
        />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function Kpi({ n, label }: { n: number; label: string }) {
  return (
    <div className="kpi">
      <div className="num">{n}</div>
      <div>{label}</div>
    </div>
  );
}

function ItemDialog({
  item,
  categories,
  teams,
  defaultCat,
  me,
  onClose,
  onSaved,
}: {
  item: Item | null;
  categories: string[];
  teams: string[];
  defaultCat: string;
  me: { id: string; email: string };
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const ref = useRef<HTMLDialogElement>(null);
  const read = (k: string) => {
    try {
      return localStorage.getItem(k) || "";
    } catch {
      return "";
    }
  };
  const [title, setTitle] = useState(item?.title ?? "");
  const [team, setTeam] = useState(item?.team ?? read("aiArchive.team"));
  const [category, setCategory] = useState(item?.category ?? (defaultCat || categories[0] || ""));
  const [url, setUrl] = useState(item?.url ?? "");
  const [desc, setDesc] = useState(item?.description ?? "");
  const [tags, setTags] = useState(item?.tags.join(", ") ?? "");
  const [author, setAuthor] = useState(item?.author_name ?? read("aiArchive.name"));
  const [file, setFile] = useState<File | null>(null);
  const [dropFile, setDropFile] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim(), tm = team.trim(), u = url.trim();
    if (!t) return setErr("제목을 입력해 주세요.");
    if (!tm) return setErr("팀을 입력해 주세요.");
    if (!category) return setErr("카테고리를 고르세요.");
    if (u && !/^https:\/\/\S+$/i.test(u)) return setErr("링크는 https:// 로 시작해야 합니다.");
    if (file && file.size > MAX_FILE) return setErr("파일이 50MB를 넘습니다.");
    setBusy(true);
    setErr("");

    let file_path = item && !dropFile ? item.file_path : null;
    let file_name = item && !dropFile ? item.file_name : null;
    const oldPath = item?.file_path && (dropFile || file) ? item.file_path : null;
    if (file) {
      const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
      const path = `${me.id}/${crypto.randomUUID()}-${safe}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
      if (up.error) {
        setBusy(false);
        return setErr("파일을 올리지 못했습니다: " + up.error.message);
      }
      file_path = path;
      file_name = file.name.slice(0, 200);
    }

    const row = {
      title: t,
      team: tm,
      category,
      url: u || null,
      description: desc.trim() || null,
      tags: tags.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10),
      author_name: author.trim().slice(0, 40) || null,
      file_path,
      file_name,
    };
    const res = item
      ? await supabase.from("items").update(row).eq("id", item.id)
      : await supabase.from("items").insert({ ...row, author_id: me.id });
    setBusy(false);
    if (res.error) return setErr("저장하지 못했습니다: " + res.error.message);
    if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
    try {
      localStorage.setItem("aiArchive.team", tm);
      if (author.trim()) localStorage.setItem("aiArchive.name", author.trim());
    } catch {}
    onSaved(item ? "수정했습니다." : "등록했습니다.");
  }

  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose}>
      <form onSubmit={save} noValidate>
        <h2>{item ? "산출물 수정" : "산출물 등록"}</h2>
        <label><span>제목 <b>*</b></span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus /></label>
        <div className="two">
          <label><span>팀 <b>*</b></span><input value={team} onChange={(e) => setTeam(e.target.value)} list="teamList" maxLength={60} placeholder="예: 품질관리팀" /></label>
          <label><span>카테고리 <b>*</b></span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <datalist id="teamList">{teams.map((t) => <option key={t} value={t} />)}</datalist>
        <label><span>링크</span><input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" maxLength={2000} /></label>
        <label><span>설명</span><textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={2000} placeholder="무엇을 만들었고 어디에 쓰는지" /></label>
        <div className="two">
          <label><span>태그</span><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="쉼표로 구분" maxLength={300} /></label>
          <label><span>등록자 이름</span><input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={40} placeholder={me.email.split("@")[0]} /></label>
        </div>
        <label><span>파일 첨부 (50MB까지)</span><input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        {item?.file_path && !dropFile && !file && (
          <div className="cur">현재 파일: {item.file_name || "첨부 파일"} <button type="button" className="ghost" onClick={() => setDropFile(true)}>첨부 빼기</button></div>
        )}
        {dropFile && !file && <div className="cur">저장하면 첨부 파일이 빠집니다.</div>}
        <p className="err">{err}</p>
        <div className="acts">
          <button type="button" className="ghost" onClick={() => ref.current?.close()}>취소</button>
          <button className="pri" disabled={busy}>{busy ? "저장 중…" : "저장"}</button>
        </div>
      </form>
    </dialog>
  );
}
