"use client";
// 보는 사람이 편안하도록 — 날씨·나무·인사말 같은 작은 그림과 문구
import { useEffect, useState } from "react";
import type { Row } from "./ctx";

// ── 날씨: 지연이 없으면 맑음, 많을수록 흐려집니다 ─────────────────────
export type Sky = "sun" | "partly" | "cloud" | "rain";
export const SKY_LABEL: Record<Sky, string> = { sun: "맑음", partly: "구름 조금", cloud: "흐림", rain: "비" };
export function skyOf(rows: Row[]): Sky {
  const live = rows.filter((r) => r.status !== "done");
  if (!live.length) return "sun";
  const late = live.filter((r) => r.sig.s === "late").length / live.length;
  const soon = live.filter((r) => r.sig.s === "soon").length / live.length;
  if (late === 0) return soon > 0.3 ? "partly" : "sun";
  if (late < 0.2) return "partly";
  if (late < 0.45) return "cloud";
  return "rain";
}
export const SKY_LINE: Record<Sky, string> = {
  sun: "지연 없이 맑은 날이에요. 이대로만 가요!",
  partly: "구름이 조금 꼈어요. 임박한 일부터 살펴봐요.",
  cloud: "조금 흐려요. 지연된 일을 함께 정리해 봐요.",
  rain: "비가 오네요. 독려판에서 하나씩 걷어 내요.",
};

export function Weather({ sky, size = 64 }: { sky: Sky; size?: number }) {
  return (
    <svg className={"wx wx-" + sky} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      {(sky === "sun" || sky === "partly") && (
        <g className="wx-sun">
          <g className="wx-rays">
            {Array.from({ length: 8 }, (_, i) => (
              <rect key={i} x="31" y={sky === "sun" ? 4 : 2} width="2.6" height="8" rx="1.3" transform={`rotate(${i * 45} 32 ${sky === "sun" ? 32 : 26})`} />
            ))}
          </g>
          <circle cx="32" cy={sky === "sun" ? 32 : 26} r={sky === "sun" ? 13 : 11} />
        </g>
      )}
      {sky !== "sun" && (
        <g className="wx-cloud">
          <path d="M18 48a10 10 0 0 1 1.6-19.9A13 13 0 0 1 44.5 25 9.5 9.5 0 1 1 46 48Z" />
        </g>
      )}
      {sky === "rain" && (
        <g className="wx-drops">
          <path d="M22 52l-2 6" /><path d="M32 52l-2 6" /><path d="M42 52l-2 6" />
        </g>
      )}
    </svg>
  );
}

// ── 나무: 완료가 쌓일수록 잎이 늘고 꽃이 핍니다 ───────────────────────
// 잎 자리 (가지 끝 둘레)
const LEAF_SPOTS: [number, number, number][] = [
  [60, 30, -20], [74, 34, 15], [46, 38, -40], [86, 46, 35], [34, 52, -55], [62, 44, 0], [76, 52, 20], [48, 54, -25],
  [92, 62, 45], [28, 66, -60], [66, 58, 10], [54, 64, -10], [82, 70, 30], [40, 72, -35], [96, 78, 50], [22, 80, -70],
  [70, 26, 5], [52, 26, -5], [88, 34, 25], [38, 30, -30],
];
export function Tree({ pct, done }: { pct: number; done: number }) {
  const n = Math.max(2, Math.round(LEAF_SPOTS.length * Math.min(1, pct)));
  const flowers = Math.min(6, Math.floor(done / 3));
  return (
    <svg className="tree" viewBox="0 0 120 130" role="img" aria-label={`완료 ${done}건, 진행률 ${Math.round(pct * 100)}%`}>
      <ellipse className="tr-ground" cx="60" cy="122" rx="46" ry="6" />
      <ellipse className="tr-crown" cx="60" cy="52" rx={26 + 22 * Math.min(1, pct)} ry={22 + 16 * Math.min(1, pct)} />
      <path className="tr-trunk" d="M60 122c0-22-1-44-4-66M59 100c6-12 14-20 26-28M58 88c-8-10-17-14-28-14M57 70c4-10 10-18 18-26M57 66c-5-8-11-14-19-18" />
      {LEAF_SPOTS.slice(0, n).map(([x, y, rot], i) => (
        <g key={i} transform={`translate(${x - 10} ${y}) rotate(${rot} 10 0)`}>
          <path className={"tr-leaf" + (i % 3 === 2 ? " l2" : "")} style={{ animationDelay: `${i * 70}ms` }} d="M0 0c6-8 16-8 20 0-6 8-16 8-20 0Z" />
        </g>
      ))}
      {Array.from({ length: flowers }, (_, i) => {
        const [x, y] = LEAF_SPOTS[(i * 3 + 1) % n];
        return (
          <g key={"f" + i} className="tr-flower" transform={`translate(${x} ${y})`}>
            {[0, 72, 144, 216, 288].map((a) => <circle key={a} r="2.6" cx="0" cy="-3" transform={`rotate(${a})`} />)}
            <circle className="tr-core" r="1.8" />
          </g>
        );
      })}
    </svg>
  );
}

// ── 인사말 · 오늘의 한마디 ─────────────────────────────────────────
const LINES = [
  "천천히 가도 멈추지 않으면 됩니다.",
  "오늘 한 걸음이 내일의 큰 길이 됩니다.",
  "작은 완료가 모여 큰 변화를 만듭니다.",
  "잠깐 숨 고르고, 하나씩 해 봐요.",
  "함께하면 더 멀리 갑니다.",
  "어제보다 한 뼘 자란 오늘이에요.",
  "완벽보다 완료가 먼저예요.",
  "끝낸 일 하나가 마음을 가볍게 해 줘요.",
  "서로 챙겨 주는 팀이 가장 빨라요.",
  "좋은 하루는 작은 체크 하나에서 시작돼요.",
];
export const lineOf = (today: string) => LINES[Math.floor(Date.parse(today) / 864e5) % LINES.length];

// 시간대 인사 (화면이 뜬 뒤에 정해 서버와 어긋나지 않게)
export function useGreeting() {
  const [g, setG] = useState("안녕하세요");
  useEffect(() => {
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", hour: "numeric", hourCycle: "h23" }).format(new Date()));
    const t = setTimeout(() => setG(h < 5 ? "늦은 시간까지 고생 많아요" : h < 11 ? "좋은 아침이에요" : h < 14 ? "점심은 맛있게 드셨나요" : h < 18 ? "오후도 힘내요" : "오늘 하루 수고 많았어요"), 0);
    return () => clearTimeout(t);
  }, []);
  return g;
}

// ── 완료 축하: 잎과 꽃잎이 살랑 떨어집니다 ─────────────────────────────
export function Celebrate({ k }: { k: number }) {
  if (!k) return null;
  return (
    <div className="petals" key={k} aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 6) * 110}ms`, animationDuration: `${1600 + (i % 5) * 220}ms` }}
          className={i % 3 === 0 ? "pf" : i % 3 === 1 ? "pl" : "ps"} />
      ))}
    </div>
  );
}

// 빈 화면용 작은 새싹
export function Sprout({ size = 56 }: { size?: number }) {
  return (
    <svg className="sprout" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <ellipse cx="32" cy="56" rx="18" ry="4" className="sp-soil" />
      <path d="M32 56V34" className="sp-stem" />
      <path d="M32 40c-2-10-10-14-18-12 2 9 9 13 18 12Z" className="sp-leaf" />
      <path d="M32 34c2-12 11-17 20-14-2 10-10 15-20 14Z" className="sp-leaf sp-l2" />
    </svg>
  );
}
