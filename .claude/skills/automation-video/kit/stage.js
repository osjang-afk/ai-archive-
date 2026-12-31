// 시각 t(초)를 받으면 그 순간의 화면을 그린다. 같은 t 는 언제나 같은 그림이라 한 장씩 찍어도 끊기지 않는다.
// (setTimeout·CSS animation·Math.random 은 쓰지 않는다)
const $ = (h) => { const d = document.createElement("div"); d.innerHTML = h.trim(); return d.firstElementChild; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/\n/g, "<br>");
const cl = (x) => Math.max(0, Math.min(1, x));
const out3 = (x) => 1 - (1 - cl(x)) ** 3;
const io = (x) => { x = cl(x); return x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };
let S, T, L = [], base = "", scenesEl;

// at: 몇 번째 문장에서 나올지. 1 = 두 번째 문장 시작, 1.5 = 두 번째 문장 절반쯤, 없으면 순서대로
const when = (tm, at) => { const i = Math.min(Math.floor(at), tm.lines.length - 1), l = tm.lines[i]; return l.start + (at - i) * (l.end - l.start) - .08; };
const rise = (el, t, t0, y = 46) => { const p = out3((t - t0) / .55); el.style.opacity = p; el.style.transform = `translateY(${(1 - p) * y}px)`; };
const head = (d) => `<h2>${d.no ? `<span class="no">${esc(d.no)}</span>` : ""}<span>${esc(d.title)}</span></h2>`;

const LAYOUT = {
  title(d, tm) {
    const el = $(`<div><div class="t1"><h1>${d.heads.map((x) => `<div>${esc(x)}</div>`).join("")}</h1>${d.note ? `<p class="note">${esc(d.note)}</p>` : ""}</div></div>`);
    const hs = [...el.querySelectorAll("h1>div")], n = el.querySelector(".note");
    return [el, (t) => { hs.forEach((h, i) => rise(h, t, when(tm, d.at?.[i] ?? 0) + (d.at ? 0 : i * .25), 80)); n && rise(n, t, when(tm, d.noteAt ?? tm.lines.length - 1)); }];
  },
  flow(d, tm) {
    const el = $(`<div>${head(d)}<div class="body"><div class="flow" style="--n:${d.items.length}"><div class="rail"><i></i></div>${d.items.map((x) => `<div><div class="dot"></div><b>${esc(x.h)}</b><p>${esc(x.p)}</p></div>`).join("")}</div></div></div>`);
    const it = [...el.querySelectorAll(".flow>div:not(.rail)")], rail = el.querySelector(".rail i"), at = d.items.map((x, i) => when(tm, x.at ?? i));
    return [el, (t) => { it.forEach((x, i) => rise(x, t, at[i])); rail.style.transform = `scaleX(${at.reduce((s, a) => s + io((t - a) / .7), 0) / it.length})`; }];
  },
  stats(d, tm) {
    const el = $(`<div>${head(d)}<div class="body"><div class="stats">${d.items.map((x) => `<div><div class="num"><span>${x.n}</span><small>${esc(x.unit)}</small></div><p>${esc(x.label)}</p></div>`).join("")}</div>${d.foot ? `<p class="note">${esc(d.foot)}</p>` : ""}</div></div>`);
    const it = [...el.querySelectorAll(".stats>div")], f = el.querySelector(".note");
    return [el, (t) => { it.forEach((x, i) => { const a = when(tm, d.items[i].at ?? i); rise(x, t, a); x.querySelector("span").textContent = Math.round(d.items[i].n * out3((t - a) / 1.1)).toLocaleString("ko-KR"); }); f && rise(f, t, when(tm, d.footAt ?? tm.lines.length - 1)); }];
  },
  script(d, tm) {   // 이 영상의 실제 대본을 그대로 보여 준다
    const rows = L.slice(0, d.rows ?? 6);
    const el = $(`<div>${head(d)}<div class="body"><div class="card script">${rows.map((l) => `<div><span class="num">${stamp(l.start)}</span><span>${esc(l.sub)}</span></div>`).join("")}</div></div></div>`);
    const it = [...el.querySelectorAll(".script>div")], a0 = when(tm, d.at ?? 0);
    return [el, (t) => it.forEach((x, i) => rise(x, t, a0 + i * .16, 24))];
  },
  swap(d, tm) {
    const hi = (x) => esc(x.text).replace(/\[(.+?)\]/g, "<em>$1</em>");
    const el = $(`<div>${head(d)}<div class="body"><div class="swap">${[d.left, d.right].map((x) => `<div class="card"><p>${esc(x.cap)}</p><b>${hi(x)}</b></div>`).join("")}</div></div></div>`);
    const it = [...el.querySelectorAll(".card")];
    return [el, (t) => it.forEach((x, i) => rise(x, t, when(tm, [d.left, d.right][i].at ?? i)))];
  },
  wave(d) {
    const el = $(`<div>${head(d)}<div class="body"><canvas class="bigwave" width="1920" height="480"></canvas></div></div>`), c = el.querySelector("canvas").getContext("2d");
    return [el, (t) => {   // 가운데 선이 '지금', 깃발이 문장 시작
      c.clearRect(0, 0, 1920, 480); const px = 150, col = getComputedStyle(el).color;
      for (let x = 0; x < 1920; x += 12) { const q = Math.round((t + (x - 960) / px) * T.fps), e = T.env[q] ?? 0, h = 6 + e * 250; c.globalAlpha = x < 960 ? 1 : .38; c.fillStyle = col; c.fillRect(x, 290 - h / 2, 7, h); }
      c.globalAlpha = 1; c.font = "44px B"; c.fillStyle = "#ffb08f";
      for (const l of L) { const x = 960 + (l.start - t) * px; if (x < -200 || x > 1920) continue; c.fillRect(x, 60, 5, 380); c.fillText(stamp(l.start, 1), x + 16, 94); }
      c.fillStyle = "#ff5a1f"; c.fillRect(955, 20, 10, 460);
    }];
  },
  frames(d, tm) {   // 공이 튀는 30장 = 1초
    const cell = (i) => { const p = i / 29, x = 14 + p * 132, y = 74 - Math.abs(Math.sin(p * Math.PI * 2)) * 84; return `<svg viewBox="0 -34 160 126"><circle cx="${x}" cy="${y}" r="11" fill="#ff5a1f"/><path d="M0 86H160" stroke="#11181d" stroke-width="3"/></svg>`; };
    const el = $(`<div>${head(d)}<div class="body"><div class="frames">${[...Array(30)].map((_, i) => cell(i)).join("")}</div></div></div>`), it = [...el.querySelectorAll("svg")], a = when(tm, d.at ?? 0);
    return [el, (t) => { const on = (t - a) / 1.6 * 30, hot = Math.floor(((t - a - 1.6) * 30) % 30); it.forEach((x, i) => { x.style.opacity = cl(on - i); x.style.outline = on > 30 && i === hot ? "8px solid var(--ink)" : "none"; }); }];
  },
  edit(d, tm) {
    const el = $(`<div>${head(d)}<div class="body"><div class="edit"><div>${[d.bad, d.good].map((x) => `<div class="card say"><small>${esc(x.cap)}</small>${esc(x.text)}</div>`).join("")}</div><div class="count"><div class="num"></div><p>${esc(d.count.label)}</p></div></div></div></div>`);
    const it = [...el.querySelectorAll(".say")], c = el.querySelector(".count"), n = c.querySelector(".num");
    return [el, (t) => { it.forEach((x, i) => rise(x, t, when(tm, [d.bad, d.good][i].at ?? i))); const a = when(tm, d.count.at); rise(c, t, a); n.textContent = Math.max(1, Math.round(d.count.n * io((t - a) / 1.8))); }];
  },
  check(d, tm) {
    const el = $(`<div>${head(d)}<div class="body check">${d.items.map((x) => `<div><svg viewBox="0 0 84 84"><rect x="5" y="5" width="74" height="74" rx="12" fill="none" stroke="currentColor" stroke-width="7"/><path d="M20 43 L37 60 L66 25" fill="none" stroke="#ff5a1f" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 2"/></svg><span>${esc(x.text)}</span></div>`).join("")}</div></div>`);
    const it = [...el.querySelectorAll(".check>div")];
    return [el, (t) => it.forEach((x, i) => { const a = when(tm, d.items[i].at ?? i); rise(x, t, a); const p = io((t - a - .3) / .4), k = x.querySelector("path"); k.style.strokeDashoffset = 1 - p; k.style.opacity = p > 0 ? 1 : 0; })];
  },
  cta(d, tm) {
    const el = $(`<div><div class="t1" style="top:210px"><h1 style="font-size:104px">${esc(d.title)}</h1><div class="card prompt"><span></span><i></i></div>${d.foot ? `<p class="note">${esc(d.foot)}</p>` : ""}</div></div>`);
    const h = el.querySelector("h1"), p = el.querySelector(".prompt"), s = p.querySelector("span"), f = el.querySelector(".note"), a = when(tm, d.at ?? 1);
    return [el, (t) => { rise(h, t, when(tm, 0)); rise(p, t, a - .3); s.textContent = d.prompt.slice(0, Math.max(0, Math.floor((t - a) * 14))); f && rise(f, t, when(tm, d.footAt ?? tm.lines.length - 1)); }];
  },
  image(d, tm) {    // 실제 업무 화면 캡처. x·y·w·h 는 그림에 대한 %(0~100), 설명은 오른쪽에 나온다
    const mks = d.marks ?? [];
    const el = $(`<div class="imgscene">${head(d)}<div class="shot"><div class="cam"><div class="pic"><img src="${esc(base + d.src)}">${mks.map((m) => `<div class="mark" style="left:${m.x}%;top:${m.y}%;width:${m.w}%;height:${m.h}%"></div>`).join("")}</div></div></div><div class="labels">${mks.map((m) => `<p>${esc(m.label)}</p>`).join("")}</div></div>`);
    const [W, H] = [1150, 647], cam = el.querySelector(".cam"), pic = el.querySelector(".pic"), img = el.querySelector("img"), mk = [...el.querySelectorAll(".mark")], lb = [...el.querySelectorAll(".labels p")], z = [{ at: 0, x: 50, y: 50, s: 1 }, ...(d.zoom ?? [])];
    return [el, (t) => {
      const r = Math.min(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * r, h = img.naturalHeight * r, L0 = (W - w) / 2, T0 = (H - h) / 2;
      pic.style.cssText = `left:${L0}px;top:${T0}px;width:${w}px;height:${h}px`;
      let c = z[0]; for (const k of z.slice(1)) { const p = io((t - when(tm, k.at)) / .9); c = { x: c.x + (k.x - c.x) * p, y: c.y + (k.y - c.y) * p, s: c.s + (k.s - c.s) * p }; }
      const f = (v, o, n, full) => Math.max(full - full * c.s, Math.min(0, full / 2 - (o + v / 100 * n) * c.s));
      cam.style.transform = `translate(${f(c.x, L0, w, W)}px,${f(c.y, T0, h, H)}px) scale(${c.s})`;
      mk.forEach((m, i) => { const a = when(tm, mks[i].at ?? i); m.style.opacity = out3((t - a) / .4); m.style.borderWidth = `${6 / c.s}px`; rise(lb[i], t, a, 24); });
    }];
  },
};
const stamp = (s, d = 0) => `${Math.floor(s / 60)}:${(s % 60).toFixed(d).padStart(d ? 3 + d : 2, "0")}`;

// 안내 캐릭터: 입은 목소리 크기에 맞춰, 눈은 정해진 박자로 깜빡인다. 다른 캐릭터는 script.json 의 host.image 로 바꾼다.
function host() {
  const h = document.getElementById("host");
  if (S.host === false) return () => {};
  if (S.host?.image) { h.innerHTML = `<img src="${esc(base + S.host.image)}" style="width:100%;height:100%;object-fit:contain">`; return () => {}; }
  h.innerHTML = `<svg viewBox="0 0 236 236"><circle cx="118" cy="118" r="114" fill="#ffc9b1"/><clipPath id="c"><circle cx="118" cy="118" r="114"/></clipPath>
  <g clip-path="url(#c)"><path d="M28 250c4-52 40-70 90-70s86 18 90 70z" fill="#11181d"/><path d="M98 180l20 26 20-26z" fill="#fff"/><g id="hd"><rect x="100" y="150" width="36" height="38" rx="14" fill="#eba583"/><rect x="64" y="56" width="108" height="118" rx="50" fill="#f7bd9c"/>
  <path d="M58 104c-6-52 28-70 64-68 40 2 60 26 54 68-8-20-22-30-40-32-26 8-56 6-66 8-6 6-10 14-12 24z" fill="#11181d"/>
  <g id="ey" fill="#11181d"><ellipse cx="96" cy="112" rx="7" ry="9"/><ellipse cx="140" cy="112" rx="7" ry="9"/></g>
  <path id="sm" d="M102 142q16 13 32 0" fill="none" stroke="#8c2a14" stroke-width="5" stroke-linecap="round"/><ellipse id="mo" cx="118" cy="147" rx="15" fill="#8c2a14"/><path d="M52 118c-2-60 28-88 66-88s68 28 66 88" fill="none" stroke="#ff5a1f" stroke-width="10"/><rect x="42" y="100" width="24" height="42" rx="11" fill="#ff5a1f"/><rect x="170" y="100" width="24" height="42" rx="11" fill="#ff5a1f"/><path d="M182 140c0 24-20 32-40 32" fill="none" stroke="#ff5a1f" stroke-width="7"/></g></g></svg>`;
  const mo = h.querySelector("#mo"), ey = h.querySelector("#ey"), hd = h.querySelector("#hd"), sm = h.querySelector("#sm");
  return (t) => {
    const i = Math.round(t * T.fps), e = ((T.env[i - 1] ?? 0) + 2 * (T.env[i] ?? 0) + (T.env[i + 1] ?? 0)) / 4, b = t % 3.4;
    const talk = e > .07; mo.style.display = talk ? "" : "none"; sm.style.display = talk ? "none" : ""; mo.setAttribute("ry", 3 + e * 14); mo.setAttribute("rx", 16 - e * 4);
    ey.setAttribute("transform", b < .14 ? `translate(0 ${112 * .9}) scale(1 .1)` : "");
    hd.setAttribute("transform", `rotate(${Math.sin(t * 1.3) * 2.2} 118 180) translate(0 ${-e * 3})`);
  };
}
function strip(t) {   // 아래 띠: 영상 전체의 실제 목소리 파형과 지금 위치
  const c = document.getElementById("wave").getContext("2d"), w = 1920 / T.total; c.clearRect(0, 0, 1920, 84);
  for (let x = 4; x < 1920; x += 8) { const a = Math.floor(x / w * T.fps), b = Math.max(a + 1, Math.floor((x + 8) / w * T.fps)), e = Math.max(...T.env.slice(a, b), 0), h = 4 + e * 50; c.fillStyle = x / w <= t ? "#ff5a1f" : "#5d6a72"; c.fillRect(x, 42 - h / 2, 4, h); }
  c.fillStyle = "#fff"; c.fillRect(t * w - 2, 6, 4, 72);
}
let draw = [], hostDraw;
window.boot = async (s, tm, b) => {
  S = s; T = tm; base = b; L = T.scenes.flatMap((x) => x.lines); scenesEl = document.getElementById("scenes");
  for (const [k, v] of Object.entries(S.colors ?? {})) document.documentElement.style.setProperty(`--${k}`, v);
  S.scenes.forEach((d, i) => {
    if (!LAYOUT[d.type]) throw new Error(`장면 ${i + 1}: 모르는 종류 "${d.type}"`);
    const [el, up] = LAYOUT[d.type](d, T.scenes[i]); el.className += ` scene ${d.tone ?? ""}`; el.style.zIndex = i; scenesEl.append(el); draw.push([el, up, T.scenes[i]]);
  });
  hostDraw = host();
  await Promise.all(["500 20px P", "700 20px P", "900 20px P", "20px B"].map((f) => document.fonts.load(f, "가A1")));
  await Promise.all([...document.images].map((i) => i.decode()));
};
window.seek = (t) => {
  draw.forEach(([el, up, tm], i) => {
    const on = t >= tm.start && t < tm.end + .6; el.style.display = on ? "" : "none"; if (!on) return;
    up(t); el.style.clipPath = i ? `inset(${(1 - io((t - tm.start) / .55)) * 100}% 0 0 0)` : "";
  });
  const l = L.find((x) => t >= x.start - .05 && t < x.end + .22), sp = document.querySelector("#sub span");
  sp.style.visibility = l ? "" : "hidden"; if (l) sp.textContent = l.sub;
  hostDraw(t); strip(t);
};
window.overflow = () => {   // 글이 화면 밖·자막 자리로 넘쳤는지
  const bad = []; for (const [el] of draw) if (el.style.display !== "none") for (const x of el.querySelectorAll("h1,h2,p,b,.say,.card,.num,.check div")) { const w = document.createTreeWalker(x, NodeFilter.SHOW_TEXT), q = []; while (w.nextNode()) { const g = document.createRange(); g.selectNodeContents(w.currentNode); q.push(...g.getClientRects()); } const r = q.reduce((a, q) => ({ right: Math.max(a.right, q.right), bottom: Math.max(a.bottom, q.bottom), top: Math.min(a.top, q.top) }), { right: 0, bottom: 0, top: 9999 }); if (r.right > 1905 || r.bottom > 880 || (r.right > 1600 && r.top < 300 && x.matches("h1,h2"))) bad.push((x.textContent || "").trim().slice(0, 24)); }
  return bad;
};
