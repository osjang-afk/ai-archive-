// 썸네일 이미지가 없을 때 표지에 그리는 화면 그림.
// 제목·설명·태그를 보고 자동화 종류를 고른 뒤, 그 종류의 화면처럼 보이는 그림을 그립니다.
import type { Item } from "@/lib/types";

export type ArtKind =
  | "slides" | "video" | "chat" | "agent" | "floor" | "table" | "calendar" | "doc" | "dashboard" | "web";

const RULES: [ArtKind, RegExp][] = [
  ["video", /릴스|영상|유튜브|쇼츠|동영상/],
  ["chat", /챗봇|상담|Q&A|응대|카톡|문의|비서|질문|대화|소통/i],
  ["agent", /에이전트|AI 직원|오토파일럿|판단기|사무실|자동 처리/i],
  ["floor", /좌석|도면|배치도|입면도|평면/],
  ["calendar", /스케줄|일정|예약|캘린더/],
  ["table", /장부|시트|ERP|코드 등록|발주|대장|이력|목록|집계|정산/i],
  ["doc", /보고서|매뉴얼|메뉴얼|가이드|문서|안내문|공지|품의|위키|세컨드브레인|녹취|회의록|글쓰기|작성/],
  ["dashboard", /대시보드|현황|모니터|계기판|감시|가동률|통계|분석|매출|리포트|트렌드|평가|점검|보드/],
];

export function artKind(i: Item): ArtKind {
  if (i.tags?.includes("자동화 자랑 발표")) return "slides";
  const text = [i.title, i.description ?? "", ...(i.tags ?? [])].join(" ");
  for (const [k, re] of RULES) if (re.test(text)) return k;
  return "web";
}

// 그림 속 색: 진한 색(currentColor = 표지 색), 옅은 회색
const G = "#E4E8EF";
const G2 = "#F1F3F7";

function Content({ kind }: { kind: ArtKind }) {
  switch (kind) {
    case "dashboard":
      return (
        <g>
          {[0, 1, 2].map((n) => (
            <g key={n}>
              <rect x={10 + n * 61} y={28} width={55} height={26} rx={4} fill={G2} />
              <rect x={16 + n * 61} y={34} width={22} height={4} rx={2} fill={G} />
              <rect x={16 + n * 61} y={42} width={30 - n * 6} height={7} rx={2} fill="currentColor" opacity={0.85 - n * 0.2} />
            </g>
          ))}
          <rect x={10} y={60} width={116} height={80} rx={4} fill={G2} />
          {[30, 48, 38, 60, 44, 66, 54].map((h, n) => (
            <rect key={n} x={18 + n * 15} y={132 - h} width={9} height={h} rx={2} fill="currentColor" opacity={n === 5 ? 1 : 0.55} />
          ))}
          <rect x={132} y={60} width={58} height={80} rx={4} fill={G2} />
          <circle cx={161} cy={92} r={19} fill="none" stroke={G} strokeWidth={9} />
          <circle cx={161} cy={92} r={19} fill="none" stroke="currentColor" strokeWidth={9} strokeDasharray="80 120" transform="rotate(-90 161 92)" />
          <rect x={142} y={122} width={38} height={4} rx={2} fill={G} />
          <rect x={142} y={130} width={26} height={4} rx={2} fill={G} />
        </g>
      );
    case "chat":
      return (
        <g>
          <rect x={10} y={28} width={96} height={20} rx={9} fill={G} />
          <rect x={94} y={54} width={96} height={20} rx={9} fill="currentColor" />
          <rect x={102} y={61} width={60} height={5} rx={2.5} fill="#fff" opacity={0.85} />
          <rect x={10} y={80} width={120} height={28} rx={9} fill={G} />
          <rect x={18} y={87} width={90} height={5} rx={2.5} fill="#fff" />
          <rect x={18} y={96} width={64} height={5} rx={2.5} fill="#fff" />
          <rect x={10} y={118} width={180} height={22} rx={11} fill={G2} stroke={G} />
          <circle cx={178} cy={129} r={7} fill="currentColor" />
          <path d="M175 129h6m-2.5-2.5 2.5 2.5-2.5 2.5" stroke="#fff" strokeWidth={1.6} fill="none" strokeLinecap="round" />
        </g>
      );
    case "agent":
      return (
        <g>
          <line x1={46} y1={34} x2={46} y2={44} stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
          <circle cx={46} cy={32} r={4} fill="currentColor" />
          <rect x={18} y={44} width={56} height={46} rx={12} fill="currentColor" />
          <circle cx={36} cy={64} r={6} fill="#fff" />
          <circle cx={56} cy={64} r={6} fill="#fff" />
          <rect x={36} y={76} width={20} height={4} rx={2} fill="#fff" opacity={0.8} />
          <rect x={22} y={96} width={48} height={42} rx={8} fill="currentColor" opacity={0.35} />
          {[0, 1, 2, 3].map((n) => (
            <g key={n}>
              <rect x={86} y={32 + n * 27} width={104} height={21} rx={5} fill={G2} />
              <circle cx={97} cy={42.5 + n * 27} r={5} fill={n < 3 ? "currentColor" : G} />
              {n < 3 && <path d={`M94.5 ${42.5 + n * 27}l1.8 1.8 3.4-3.6`} stroke="#fff" strokeWidth={1.5} fill="none" />}
              <rect x={108} y={40 + n * 27} width={68 - n * 9} height={5} rx={2.5} fill={G} />
            </g>
          ))}
        </g>
      );
    case "floor":
      return (
        <g>
          <rect x={10} y={28} width={180} height={112} rx={4} fill={G2} stroke={G} />
          {Array.from({ length: 4 }).map((_, r) =>
            Array.from({ length: 7 }).map((_, c) => {
              const on = (r * 7 + c) % 5 === 1 || (r === 1 && c > 3);
              return (
                <rect key={`${r}-${c}`} x={20 + c * 17} y={38 + r * 18} width={12} height={12} rx={2}
                  fill={on ? "currentColor" : G} opacity={on ? 0.85 : 1} />
              );
            }),
          )}
          <rect x={146} y={38} width={36} height={66} rx={3} fill="currentColor" opacity={0.22} />
          <rect x={20} y={114} width={70} height={18} rx={3} fill="currentColor" opacity={0.22} />
          <rect x={100} y={118} width={82} height={10} rx={3} fill={G} />
        </g>
      );
    case "calendar":
      return (
        <g>
          <rect x={10} y={28} width={180} height={14} rx={3} fill="currentColor" />
          {Array.from({ length: 4 }).map((_, r) =>
            Array.from({ length: 7 }).map((_, c) => {
              const on = [3, 9, 10, 16, 22].includes(r * 7 + c);
              return (
                <rect key={`${r}-${c}`} x={10 + c * 26} y={47 + r * 24} width={22} height={20} rx={3}
                  fill={on ? "currentColor" : G2} opacity={on ? 0.8 : 1} />
              );
            }),
          )}
        </g>
      );
    case "table":
      return (
        <g>
          <rect x={10} y={28} width={180} height={14} rx={3} fill="currentColor" />
          {Array.from({ length: 6 }).map((_, r) => (
            <g key={r}>
              <rect x={10} y={46 + r * 16} width={180} height={13} rx={2} fill={r % 2 ? "#fff" : G2} />
              <rect x={16} y={50 + r * 16} width={34} height={5} rx={2.5} fill={G} />
              <rect x={62} y={50 + r * 16} width={50 - (r % 3) * 10} height={5} rx={2.5} fill={G} />
              <rect x={124} y={50 + r * 16} width={22} height={5} rx={2.5} fill={G} />
              <rect x={160} y={50 + r * 16} width={22} height={5} rx={2.5} fill="currentColor" opacity={r === 2 ? 0.9 : 0.35} />
            </g>
          ))}
        </g>
      );
    case "doc":
      return (
        <g>
          <rect x={30} y={26} width={140} height={120} rx={4} fill="#fff" stroke={G} />
          <rect x={42} y={36} width={78} height={9} rx={3} fill="currentColor" />
          {[0, 1, 2].map((n) => <rect key={n} x={42} y={53 + n * 9} width={116 - n * 14} height={4.5} rx={2} fill={G} />)}
          <rect x={42} y={84} width={116} height={24} rx={4} fill="currentColor" opacity={0.14} />
          <rect x={49} y={91} width={60} height={4.5} rx={2} fill="currentColor" opacity={0.7} />
          <rect x={49} y={99} width={86} height={4.5} rx={2} fill="currentColor" opacity={0.4} />
          {[0, 1, 2].map((n) => <rect key={n} x={42} y={116 + n * 9} width={110 - n * 22} height={4.5} rx={2} fill={G} />)}
        </g>
      );
    case "slides":
      return (
        <g>
          {[0, 1, 2, 3].map((n) => (
            <rect key={n} x={10} y={28 + n * 29} width={36} height={23} rx={3} fill={n === 0 ? "currentColor" : G2}
              opacity={n === 0 ? 0.5 : 1} stroke={n === 0 ? "currentColor" : G} />
          ))}
          <rect x={54} y={28} width={136} height={112} rx={4} fill={G2} />
          <rect x={64} y={40} width={84} height={10} rx={3} fill="currentColor" />
          <rect x={64} y={56} width={52} height={4.5} rx={2} fill={G} />
          <rect x={64} y={72} width={56} height={56} rx={4} fill="currentColor" opacity={0.25} />
          <path d="M70 120l14-18 10 12 7-8 13 14z" fill="currentColor" opacity={0.7} />
          {[0, 1, 2, 3].map((n) => (
            <g key={n}>
              <circle cx={130} cy={78 + n * 13} r={2.5} fill="currentColor" />
              <rect x={137} y={76 + n * 13} width={44 - n * 6} height={4.5} rx={2} fill={G} />
            </g>
          ))}
        </g>
      );
    case "video":
      return (
        <g>
          <rect x={10} y={28} width={180} height={98} rx={4} fill="#1B2230" />
          <circle cx={100} cy={77} r={18} fill="currentColor" />
          <path d="M94 67v20l17-10z" fill="#fff" />
          <rect x={10} y={132} width={180} height={4} rx={2} fill={G} />
          <rect x={10} y={132} width={70} height={4} rx={2} fill="currentColor" />
        </g>
      );
    default:
      return (
        <g>
          <rect x={10} y={28} width={180} height={12} rx={3} fill={G2} />
          <rect x={16} y={32} width={26} height={4.5} rx={2} fill="currentColor" />
          <rect x={10} y={46} width={180} height={44} rx={4} fill="currentColor" opacity={0.85} />
          <rect x={20} y={58} width={80} height={8} rx={3} fill="#fff" />
          <rect x={20} y={72} width={52} height={5} rx={2.5} fill="#fff" opacity={0.7} />
          {[0, 1, 2].map((n) => (
            <g key={n}>
              <rect x={10 + n * 61} y={96} width={55} height={44} rx={4} fill={G2} />
              <rect x={16 + n * 61} y={102} width={18} height={18} rx={4} fill="currentColor" opacity={0.3} />
              <rect x={16 + n * 61} y={126} width={36} height={4.5} rx={2} fill={G} />
            </g>
          ))}
        </g>
      );
  }
}

export default function CoverArt({ kind }: { kind: ArtKind }) {
  return (
    <svg className="cv-art" viewBox="0 0 200 150" aria-hidden="true">
      <rect x={0} y={0} width={200} height={150} rx={10} fill="#fff" />
      <path d="M0 10a10 10 0 0 1 10-10h180a10 10 0 0 1 10 10v8H0z" fill="#EEF1F5" />
      <circle cx={12} cy={9} r={3} fill="#F87171" />
      <circle cx={22} cy={9} r={3} fill="#FBBF24" />
      <circle cx={32} cy={9} r={3} fill="#34D399" />
      <Content kind={kind} />
    </svg>
  );
}
