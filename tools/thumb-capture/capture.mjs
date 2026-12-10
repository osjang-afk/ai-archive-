// 부서별 AI 자동화 모음 — 썸네일 자동 캡처
// 내 PC의 크롬(또는 엣지)으로 썸네일이 없는 자동화 링크를 하나씩 열어 화면을 찍고,
// 사이트의 썸네일 저장소(thumbs/anon/capture/)에 올립니다.
// 로그인 상태는 이 폴더의 profile/ 에 남아, 두 번째부터는 로그인 없이 바로 찍습니다.
//
//   node capture.mjs            썸네일이 없는 것만
//   node capture.mjs --all      전부 다시 찍기
//   node capture.mjs --wait 15  링크마다 15초 기다린 뒤 찍기(기본 8초)
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const SUPABASE = "https://fvgtfygdrafuirqwhumi.supabase.co";
const KEY = "sb_publishable_Px7t_oA2Hnr61NoFiLqL6g_Z9AUc5Wa"; // 공개용 키(사이트에도 들어 있는 값)
const args = process.argv.slice(2);
const ALL = args.includes("--all");
const WAIT = Number(args[args.indexOf("--wait") + 1]) || 8;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const say = (...m) => console.log(...m);
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`; };

// 1) 찍을 목록
const q = `${SUPABASE}/rest/v1/items?select=id,title,team,url&url=not.is.null${ALL ? "" : "&thumb_path=is.null"}&order=created_at.desc`;
const res = await fetch(q, { headers: H });
if (!res.ok) { say("목록을 불러오지 못했습니다:", res.status, await res.text()); process.exit(1); }
const items = (await res.json()).filter((i) => /^https?:\/\//.test(i.url));
if (!items.length) { say("썸네일이 없는 자동화가 없습니다. 끝!"); process.exit(0); }
say(`찍을 자동화 ${items.length}개`);

// 2) 브라우저(내 PC의 크롬 → 없으면 엣지). 로그인은 profile/ 폴더에 저장됩니다.
const opts = { headless: false, viewport: { width: 1280, height: 800 }, locale: "ko-KR",
  ignoreDefaultArgs: ["--enable-automation"], args: ["--disable-blink-features=AutomationControlled"] };
let ctx;
for (const channel of ["chrome", "msedge"]) {
  try { ctx = await chromium.launchPersistentContext("./profile", { ...opts, channel }); say(`${channel === "chrome" ? "크롬" : "엣지"}으로 엽니다.`); break; }
  catch { /* 다음 브라우저 */ }
}
if (!ctx) { say("크롬이나 엣지를 찾지 못했습니다. 크롬을 설치한 뒤 다시 실행하세요."); process.exit(1); }
const page = ctx.pages()[0] ?? (await ctx.newPage());

// 3) 로그인 확인(Claude 아티팩트가 있을 때만)
if (items.some((i) => i.url.includes("claude.ai/"))) {
  await page.goto("https://claude.ai/", { waitUntil: "domcontentloaded" }).catch(() => {});
  const rl = createInterface({ input: stdin, output: stdout });
  await rl.question("\n열린 크롬 창에서 Claude(claude.ai)에 회사 계정으로 로그인되어 있는지 확인하세요.\n" +
    "  · 로그인이 안 되어 있으면 지금 로그인하세요(구글 로그인이 막히면 이메일로 로그인).\n" +
    "  · 로그인되어 있으면 그대로 두세요.\n준비되면 이 창에서 Enter 를 누르세요… ");
  rl.close();
}

// 4) 하나씩 찍어 올리기
mkdirSync("shots", { recursive: true });
let ok = 0; const fails = [];
for (const [n, it] of items.entries()) {
  const tag = `[${n + 1}/${items.length}] ${it.team} · ${it.title}`;
  try {
    await page.goto(it.url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(WAIT * 1000); // 이 사이에 「허용」 같은 창이 뜨면 눌러 주세요
    let shot;
    if (it.url.includes("claude.ai/")) {
      // 아티팩트: 가장 큰 iframe(본문)만 찍기
      let best = null, area = 0;
      for (const f of await page.$$("iframe")) {
        const b = await f.boundingBox();
        if (b && b.width * b.height > area) { area = b.width * b.height; best = f; }
      }
      shot = best && area > 200000 ? await best.screenshot({ type: "jpeg", quality: 80 }) : await page.screenshot({ type: "jpeg", quality: 80 });
    } else {
      shot = await page.screenshot({ type: "jpeg", quality: 80 });
    }
    writeFileSync(`shots/${it.id}.jpg`, shot);
    const path = `anon/capture/${it.id}-${stamp()}.jpg`;
    const up = await fetch(`${SUPABASE}/storage/v1/object/thumbs/${path}`, {
      method: "POST", headers: { ...H, "Content-Type": "image/jpeg", "x-upsert": "false" }, body: shot });
    if (!up.ok) throw new Error(`올리기 실패 ${up.status} ${await up.text()}`);
    ok++; say("✔", tag);
  } catch (e) {
    fails.push(tag); say("✘", tag, "—", String(e.message || e).split("\n")[0]);
  }
}
await ctx.close();
say(`\n끝났습니다: 성공 ${ok}개, 실패 ${fails.length}개`);
if (fails.length) say("실패한 것:\n  " + fails.join("\n  "));
say("\n찍은 사진은 shots 폴더에도 있습니다.");
say("이제 Claude에게 「캡처 반영해줘」라고 말하면 사이트 카드에 썸네일이 붙습니다.");
