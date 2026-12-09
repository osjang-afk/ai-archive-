"use client";
import { useEffect, useMemo, useRef, useState } from "react";

export default function TrendChart({ dates }: { dates: string[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const weeks = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const ts = dates.map((s) => new Date(s).getTime());
    const out: { s: Date; n: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const s = new Date(d);
      s.setDate(d.getDate() - i * 7);
      const e = new Date(s);
      e.setDate(s.getDate() + 7);
      out.push({ s, n: ts.filter((t) => t >= s.getTime() && t < e.getTime()).length });
    }
    return out;
  }, [dates]);

  const { w: W, h: H } = size;
  const max = Math.max(1, ...weeks.map((x) => x.n));
  const small = W < 520;
  const pl = small ? 6 : 30, pr = 6, pt = 20, pb = 26;
  const ih = Math.max(0, H - pt - pb), bw = (W - pl - pr) / weeks.length;
  const ticks = [...new Set([0, Math.round(max / 2), max])];

  return (
    <div className="fig" ref={box}>
      {W > 0 && (
        <svg role="img" aria-label="최근 12주 주별 등록 건수" viewBox={`0 0 ${W} ${H}`}>
          {ticks.map((t) => {
            const y = pt + ih * (1 - t / max);
            return (
              <g key={t}>
                <line className="gl" x1={pl} x2={W - pr} y1={y} y2={y} />
                {!small && <text x={pl - 8} y={y + 4} textAnchor="end">{t}</text>}
              </g>
            );
          })}
          {weeks.map((wk, i) => {
            const h = (ih * wk.n) / max, x = pl + i * bw + bw * 0.18, bwi = bw * 0.64, y = pt + ih - h;
            const now = i === weeks.length - 1;
            const showX = i % (small ? 3 : 2) === (small ? 2 : 1) || (now && !small);
            return (
              <g key={i}>
                {wk.n > 0 && <rect className={"b" + (now ? " now" : "")} x={x} y={y} width={bwi} height={h} rx={3} />}
                {wk.n > 0 && (!small || now || wk.n === max) && (
                  <text className="v" x={x + bwi / 2} y={y - 6} textAnchor="middle">{wk.n}</text>
                )}
                {showX && (
                  <text x={x + bwi / 2} y={H - 6} textAnchor="middle">
                    {now ? "이번 주" : `${wk.s.getMonth() + 1}/${wk.s.getDate()}`}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
