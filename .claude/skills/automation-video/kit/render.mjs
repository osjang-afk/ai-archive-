// 화면을 1초에 30장씩 찍어 영상으로 합친다.
//   node kit/render.mjs <프로젝트>              전체 영상 → out/video.mp4, out/thumb.png
//   node kit/render.mjs <프로젝트> --stills     장면마다 한 장씩 → out/stills/ (고치기 전 확인용)
//   node kit/render.mjs <프로젝트> --at 72.5    그 순간 한 장
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const kit = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const proj = resolve(args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--at") ?? ".");
const out = join(proj, "out");
const script = JSON.parse(readFileSync(join(proj, "script.json"), "utf8"));
const timing = JSON.parse(readFileSync(join(out, "timing.json"), "utf8"));
if (timing.scenes.length !== script.scenes.length) throw new Error("대본이 바뀌었습니다. voice.py 를 먼저 실행하세요.");
const FPS = timing.fps, N = Math.floor(timing.total * FPS);

const browser = await chromium.launch({ args: ["--allow-file-access-from-files", "--force-color-profile=srgb"] });
async function open() {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => { console.error("화면 오류:", e.message); process.exit(1); });
  page.on("requestfailed", (r) => { console.error("파일을 찾지 못함:", r.url()); process.exitCode = 1; });
  await page.goto(pathToFileURL(join(kit, "stage.html")).href);
  await page.evaluate(([s, t, base]) => window.boot(s, t, base), [script, timing, pathToFileURL(proj + "/").href]);
  return page;
}
const shot = async (page, t, o) => { await page.evaluate((x) => window.seek(x), t); return page.screenshot(o); };

if (args.includes("--stills") || args.includes("--at")) {
  const page = await open(), dir = join(out, "stills"); mkdirSync(dir, { recursive: true });
  const list = args.includes("--at") ? [Number(args[args.indexOf("--at") + 1])] : timing.scenes.map((s) => s.lines.at(-1).end - 0.05);
  for (const [i, t] of list.entries()) {
    await shot(page, t, { path: join(dir, `${String(i + 1).padStart(2, "0")}_${t.toFixed(1)}s.png`) });
    const over = await page.evaluate(() => window.overflow());
    if (over.length) console.log(`⚠ ${t.toFixed(1)}초: 화면 밖으로 나간 글 → ${over.join(" / ")}`);
  }
  console.log(`확인용 그림 ${list.length}장 → ${dir}`);
} else {
  const W = Math.max(1, Math.min(4, cpus().length)), size = Math.ceil(N / W), t0 = Date.now(); let done = 0;
  const parts = await Promise.all([...Array(W)].map(async (_, w) => {
    const page = await open(), file = join(out, `part${w}.mp4`);
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", `${FPS}`, "-i", "-",
      "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", file], { stdio: ["pipe", "inherit", "inherit"] });
    const end = new Promise((ok, no) => ff.on("close", (c) => (c ? no(new Error("ffmpeg 오류")) : ok())));
    for (let f = w * size; f < Math.min(N, (w + 1) * size); f++) {
      const b = await shot(page, f / FPS, { type: "jpeg", quality: 95 });
      if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once("drain", r));
      if (++done % 300 === 0) console.log(`${done}/${N}장 (${Math.round((Date.now() - t0) / 1000)}초)`);
    }
    ff.stdin.end(); await end; return file;
  }));
  const list = join(out, "parts.txt"); writeFileSync(list, parts.map((p) => `file '${p.replaceAll("\\", "/")}'`).join("\n"));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-i", join(out, "mix.wav"),
    "-c:v", "copy", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", join(out, "video.mp4")]);
  for (const p of [...parts, list]) rmSync(p);
  await shot(await open(), script.thumbAt ?? timing.scenes[0].lines.at(-1).end, { path: join(out, "thumb.png") });
  console.log(`완성: ${join(out, "video.mp4")} (${Math.round((Date.now() - t0) / 1000)}초 걸림)`);
}
await browser.close();
