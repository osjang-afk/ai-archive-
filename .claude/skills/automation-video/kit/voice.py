"""대본(script.json) → 목소리·배경음·시각표.

    python kit/voice.py <프로젝트 폴더>

만드는 것: out/mix.wav(목소리+배경음), out/voice.wav(목소리만), out/timing.json(문장 시작·끝, 소리 크기), out/subs.srt
한 번 만든 문장은 out/cache 에 두고, 글·목소리·빠르기가 같으면 다시 만들지 않는다.
"""
import hashlib, json, os, sys
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
import numpy as np
import sherpa_onnx as so
import soundfile as sf

KIT = Path(__file__).resolve().parent
MODEL = "csukuangfj2/sherpa-onnx-supertonic-3-tts-int8-2026-05-11"  # Supertonic 3
FPS = 30


def load_tts():
    d = Path(os.environ.get("TTS_MODEL_DIR", KIT / "models" / "supertonic-3"))
    if not (d / "vocoder.int8.onnx").exists():
        from huggingface_hub import snapshot_download
        print("목소리 모델을 받습니다(약 145MB, 처음 한 번)")
        snapshot_download(MODEL, local_dir=str(d))
    p = lambda n: str(d / n)
    return so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(
        supertonic=so.OfflineTtsSupertonicModelConfig(
            p("duration_predictor.int8.onnx"), p("text_encoder.int8.onnx"), p("vector_estimator.int8.onnx"),
            p("vocoder.int8.onnx"), p("tts.json"), p("unicode_indexer.bin"), p("voice.bin")),
        num_threads=min(4, os.cpu_count() or 2))))


def trim(x, sr):
    """앞뒤 무음을 잘라야 문장 시작 시각이 정확하다."""
    on = np.flatnonzero(np.abs(x) > 0.01)
    if not len(on):
        return x
    x = x[max(0, on[0] - int(.02 * sr)): on[-1] + int(.08 * sr)].copy()
    f = int(.012 * sr)
    x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
    return x


def music(n, sr):
    """저작권 걱정 없는 배경음: 느린 화음 네 개 + 여린 물방울 소리를 직접 합성."""
    chords = [(57, 64, 69, 73), (54, 61, 69, 73), (50, 62, 66, 69), (52, 64, 68, 71)]
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    out, bar = np.zeros(n), int(4 * sr)
    for b in range(n // bar + 1):
        L = int(5.2 * sr); t = np.arange(L) / sr
        env = np.minimum(1, t / 1.2) * np.minimum(1, (L / sr - t) / 1.2)
        ch = chords[b % 4]
        seg = sum(np.sin(2 * np.pi * hz(m) * t + i) + .25 * np.sin(4 * np.pi * hz(m) * t) for i, m in enumerate(ch)) * env * .05
        for k in range(8):
            s = int(k * .5 * sr); u = np.arange(int(.45 * sr)) / sr
            e = min(L, s + len(u))
            seg[s:e] += (np.sin(2 * np.pi * hz(ch[(k * 3) % 4] + 12) * u) * np.exp(-u * 9) * .06)[:e - s]
        a = b * bar; e = min(n, a + L)
        if e > a:
            out[a:e] += seg[:e - a]
    return out


def main(proj):
    proj = Path(proj); out = proj / "out"; (out / "cache").mkdir(parents=True, exist_ok=True)
    S = json.loads((proj / "script.json").read_text(encoding="utf-8"))
    v = S.get("voice", {}); sid, speed = v.get("sid", 0), v.get("speed", 1.05)
    gap, scene_gap = v.get("gap", .32), v.get("sceneGap", .75)
    tts, sr = None, 44100
    parts, scenes, t = [], [], .6
    for sc in S["scenes"]:
        start = 0 if not scenes else t - .35          # 화면은 말보다 조금 먼저 바뀐다
        lines = []
        for ln in sc["lines"]:
            say = ln.get("say") or ln["sub"]          # say = 소리용, sub = 자막용
            f = out / "cache" / (hashlib.sha1(f"{say}|{sid}|{speed}".encode()).hexdigest()[:16] + ".wav")
            if not f.exists():
                tts = tts or load_tts()
                g = so.GenerationConfig(); g.sid = sid; g.speed = speed; g.num_steps = 12; g.extra = {"lang": "ko"}
                a = tts.generate(say, g)
                if not len(a.samples):
                    sys.exit(f"목소리를 만들지 못했습니다: {say}")
                sf.write(f, np.asarray(a.samples), a.sample_rate)
            x, sr = sf.read(f); x = trim(x, sr); d = len(x) / sr
            parts.append((t, x)); lines.append({"sub": ln["sub"], "start": round(t, 3), "end": round(t + d, 3)})
            t += d + ln.get("pause", gap)
        t += scene_gap - gap + sc.get("hold", 0)
        scenes.append({"start": round(start, 3), "lines": lines})
    total = t + .8
    for a, b in zip(scenes, scenes[1:] + [{"start": total}]):
        a["end"] = b["start"]

    n = int(total * sr); voice = np.zeros(n)
    for s, x in parts:
        i = int(s * sr); voice[i:i + len(x)] += x
    voice *= .8 / np.abs(voice).max()
    bg = music(n, sr) * S.get("music", {}).get("level", 1.0)
    w = int(.25 * sr); lv = np.convolve(np.abs(voice), np.ones(w) / w, "same")
    bg *= 1 - .55 * np.clip(lv / .05, 0, 1)            # 말할 때 배경음을 낮춘다
    f = int(1.5 * sr); bg[:f] *= np.linspace(0, 1, f); bg[-f:] *= np.linspace(1, 0, f)
    sf.write(out / "voice.wav", voice, sr); sf.write(out / "mix.wav", np.clip(voice + bg * .5, -1, 1), sr)

    hop = sr // FPS
    env = [float(np.sqrt(np.mean(voice[i:i + hop] ** 2))) for i in range(0, n, hop)]
    top = np.percentile([e for e in env if e > .01], 95)
    env = [round(min(1, e / top), 3) for e in env]
    (out / "timing.json").write_text(json.dumps({"fps": FPS, "total": round(total, 3), "scenes": scenes, "env": env}, ensure_ascii=False), encoding="utf-8")
    ts = lambda s: "%02d:%02d:%02d,%03d" % (s // 3600, s % 3600 // 60, s % 60, round(s % 1 * 1000) % 1000)
    subs = [l for s in scenes for l in s["lines"]]
    (out / "subs.srt").write_text("\n".join(f"{i}\n{ts(l['start'])} --> {ts(l['end'])}\n{l['sub']}\n" for i, l in enumerate(subs, 1)), encoding="utf-8")
    print(f"길이 {int(total // 60)}분 {total % 60:.0f}초 · 장면 {len(scenes)}개 · 문장 {len(subs)}개")
    for i, s in enumerate(scenes, 1):
        print(f"  {i:>2}. {int(s['start'] // 60)}:{s['start'] % 60:04.1f}  {S['scenes'][i - 1]['type']:<7} {s['lines'][0]['sub'][:34]}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
