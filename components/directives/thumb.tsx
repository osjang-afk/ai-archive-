"use client";
// 지시 카드 맨 위의 요약 그림: 왼쪽은 주제 아이콘, 오른쪽은 담당 부서 가지(색 = 상태)
import type { Directive } from "@/lib/dir";
import type { Row } from "./ctx";

type Topic = { k: string; label: string; hue: number; re: RegExp; icon: React.ReactNode };

// 위에서부터 먼저 맞는 주제를 씁니다
const TOPICS: Topic[] = [
  { k: "video", label: "영상", hue: 330, re: /영상/, icon: <><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10.5 21 7.5v9l-5-3" /></> },
  { k: "voice", label: "녹음·정리", hue: 280, re: /녹음/, icon: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></> },
  { k: "board", label: "현황판", hue: 210, re: /현황판|오토보드|사이트|대시/, icon: <><rect x="3" y="4" width="18" height="15" rx="2" /><path d="M3 8.5h18M7.5 16v-3.5M11.5 16v-5M15.5 16v-2" /></> },
  { k: "team", label: "업무 분담", hue: 190, re: /분담|담당 선정/, icon: <><circle cx="9" cy="8" r="3" /><path d="M3 19c.8-3.2 3.2-5 6-5s5.2 1.8 6 5" /><circle cx="17" cy="9" r="2.4" /><path d="M15.8 14c2.3 0 4.3 1.5 5.2 4" /></> },
  { k: "meet", label: "회의·발표", hue: 250, re: /회의|발표/, icon: <><rect x="3" y="4" width="18" height="11" rx="1.5" /><path d="M12 15v3M8 21l4-3 4 3M7 11.5l3-3 2 2 4-4" /></> },
  { k: "money", label: "비용·투자", hue: 40, re: /투자|예산|비용/, icon: <><circle cx="12" cy="12" r="8.5" /><path d="M14.6 9.4c-.6-.9-1.5-1.3-2.6-1.3-1.5 0-2.6.8-2.6 1.9 0 2.6 5.3 1.4 5.3 4 0 1.1-1.2 1.9-2.7 1.9-1.1 0-2.1-.5-2.7-1.3M12 6.4v1.7M12 15.9v1.7" /></> },
  { k: "device", label: "장비·설치", hue: 200, re: /노트북|패드|창 분할|설치/, icon: <><rect x="4.5" y="5" width="15" height="10.5" rx="1.5" /><path d="M2.5 19h19" /></> },
  { k: "id", label: "계정·프로필", hue: 170, re: /계정|실명|프로필|GPT/, icon: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="11" r="2.4" /><path d="M5.6 16.5c.6-1.5 1.9-2.4 3.4-2.4s2.8.9 3.4 2.4M15 10h3.5M15 13.5h3.5" /></> },
  { k: "goal", label: "목표", hue: 0, re: /목표 등록|목표 합의|사업계획/, icon: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.8" /><circle cx="12" cy="12" r="1.3" /></> },
  { k: "gift", label: "브랜딩·선물", hue: 345, re: /선물|이모티콘|브랜딩|콘텐츠/, icon: <><rect x="4" y="10" width="16" height="10" rx="1.2" /><path d="M3 7.5h18v2.5H3ZM12 7.5V20M12 7.5c-1.4-3-5-3.2-5-1.2 0 1.5 3 1.2 5 1.2 2 0 5 .3 5-1.2 0-2-3.6-1.8-5 1.2" /></> },
  { k: "store", label: "점포·가맹", hue: 25, re: /점포|점주|가맹|인테리어|설계/, icon: <><path d="M4 9 5.5 5h13L20 9M4.5 9.5V19h15V9.5M10 19v-4.5h4V19" /><path d="M4 9c0 1.4 1.1 2.5 2.7 2.5S9.3 10.4 9.3 9c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.1 2.5 2.6 2.5S20 10.4 20 9" /></> },
  { k: "ai", label: "AI 자동화", hue: 150, re: /자동화|앱|클로드|코딩|ERP|AI|세컨드브레인|위키|도구/, icon: <><path d="M12 3l1.8 4.9L19 9.7l-5.2 1.8L12 16.5l-1.8-5L5 9.7l5.2-1.8Z" /><path d="M18 15l.8 2.2 2.2.8-2.2.8L18 21l-.8-2.2-2.2-.8 2.2-.8Z" /></> },
  { k: "report", label: "보고", hue: 230, re: /보고|정리|회신/, icon: <><path d="M7 3h7l5 5v13H7Z" /><path d="M14 3v5h5M9.5 12h7M9.5 15h7M9.5 18h4" /></> },
];
const DEFAULT: Topic = { k: "etc", label: "지시", hue: 160, re: /$^/, icon: <path d="M6 21V4M6 4h11l-2 4 2 4H6" /> };

// 제목으로 먼저 고르고, 제목에 단서가 없을 때만 본문을 봅니다
export const topicOf = (d: Directive) =>
  TOPICS.find((t) => t.re.test(d.title)) ?? TOPICS.find((t) => t.re.test(d.body ?? "")) ?? DEFAULT;

type Sig = Row["sig"]["s"];
const ORDER: Sig[] = ["late", "soon", "unassigned", "reported", "ok", "done"];

export function DirThumb({ d, rows, teamOrder }: { d: Directive; rows: Row[]; teamOrder: string[] }) {
  const t = topicOf(d);
  // 부서별 상태 (가장 급한 것)
  const m = new Map<string, Sig>();
  for (const r of rows) {
    const s: Sig = r.status === "done" ? "done" : r.sig.s;
    const cur = m.get(r.team);
    if (!cur || ORDER.indexOf(s) < ORDER.indexOf(cur)) m.set(r.team, s);
  }
  const pos = (x: string) => { const i = teamOrder.indexOf(x); return i < 0 ? 99 : i; };
  const teams = [...m.entries()].sort((a, b) => pos(a[0]) - pos(b[0]));
  const n = teams.length;
  const cols = n > 5 ? 2 : 1;
  const rowsN = Math.max(1, Math.ceil(n / cols));
  const sp = Math.min(34, 150 / rowsN);
  const cy = 90;
  const y0 = cy - ((rowsN - 1) * sp) / 2;
  const chipH = Math.min(28, sp - 4);
  const chipW = cols === 1 ? 148 : 76;
  const tx = 152; // 줄기 x
  const fs = cols === 1 ? 14 : 12;

  return (
    <svg className={`dthumb tp-${t.k}`} viewBox="0 0 320 180" role="img" aria-label={`${t.label} · 담당 ${n ? `${n}개 부서` : "미정"}`}
      style={{ "--h": t.hue } as React.CSSProperties}>
      <defs>
        <linearGradient id={`g-${d.id}`} x1="0" y1="0" x2="1" y2="1">
          <stop className="th-b1" offset="0" />
          <stop className="th-b2" offset="1" />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill={`url(#g-${d.id})`} />
      <circle className="th-deco" cx="300" cy="-10" r="70" />
      <circle className="th-deco" cx="-6" cy="186" r="52" />
      <circle className="th-deco sm" cx="138" cy="22" r="10" />
      {/* 주제 아이콘 */}
      <g className="th-badge-g">
        <circle className="th-ring" cx="76" cy="78" r="56" />
        <circle className="th-badge" cx="76" cy="78" r="48" />
        <g className="th-ic" transform="translate(40 42) scale(3)">{t.icon}</g>
      </g>
      <rect className="th-pill" x={76 - (t.label.length * 8 + 22) / 2} y="142" width={t.label.length * 8 + 22} height="26" rx="13" />
      <text className="th-lbl" x="76" y="160" textAnchor="middle">{t.label}</text>
      {/* 가지 */}
      {n === 0 ? (
        <>
          <path className="th-line" d={`M124 78 C${tx - 10} 78 ${tx - 10} ${cy} ${tx + 6} ${cy}`} />
          <rect className="th-chip none" x={tx + 6} y={cy - 15} width={150} height={30} rx={15} />
          <text className="th-t" x={tx + 81} y={cy + 5} textAnchor="middle" style={{ fontSize: 13 }}>담당 부서 미정</text>
        </>
      ) : (
        <>
          <path className="th-line" d={`M124 78 C${tx - 14} 78 ${tx - 12} ${cy} ${tx} ${cy}`} />
          {rowsN > 1 && <path className="th-line" d={`M${tx} ${y0} V${y0 + (rowsN - 1) * sp}`} />}
          {teams.map(([name, s], i) => {
            const r = Math.floor(i / cols), c = i % cols;
            const y = y0 + r * sp;
            const x = tx + 8 + c * (chipW + 6);
            return (
              <g key={name}>
                {c === 0 && <path className="th-line" d={`M${tx} ${y} H${x}`} />}
                <rect className={`th-chip st-${s}`} x={x} y={y - chipH / 2} width={chipW} height={chipH} rx={chipH / 2} />
                <circle className={`th-dot st-${s}`} cx={x + chipH / 2} cy={y} r={Math.min(5.5, chipH / 4)} />
                <text className="th-t" x={x + chipH / 2 + 8} y={y + fs * 0.36} style={{ fontSize: fs }}>{name}</text>
              </g>
            );
          })}
        </>
      )}
    </svg>
  );
}
