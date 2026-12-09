"use client";
import { useSyncExternalStore } from "react";

// 밝은/어두운 테마 전환. 기본은 밝은 테마이고, 고른 값은 이 브라우저에 기억합니다.
const KEY = "aiArchive.theme";
const EVT = "aiArchive.theme";
type Theme = "light" | "dark";

const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  return () => window.removeEventListener(EVT, cb);
};
const current = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export default function ThemeToggle({ className = "gbtn gtheme" }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, current, () => "light" as Theme);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const flip = () => {
    if (next === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(KEY, next); } catch {}
    window.dispatchEvent(new Event(EVT));
  };
  return (
    <button type="button" className={className} onClick={flip} aria-label={next === "dark" ? "어두운 테마로 바꾸기" : "밝은 테마로 바꾸기"} title={next === "dark" ? "어두운 테마로" : "밝은 테마로"}>
      {theme === "dark" ? "☀" : "☾"}<span className="gl">{theme === "dark" ? " 밝게" : " 어둡게"}</span>
    </button>
  );
}
