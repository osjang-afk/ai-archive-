"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ALLOWED_DOMAINS, isConfigured } from "@/lib/supabase/env";

export default function LoginForm({ initialError, next = "" }: { initialError: string; next?: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState(initialError);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return setErr("이메일 주소를 확인해 주세요.");
    const domain = v.split("@")[1];
    if (ALLOWED_DOMAINS.length && !ALLOWED_DOMAINS.includes(domain))
      return setErr(`회사 이메일(${ALLOWED_DOMAINS.map((d) => "@" + d).join(", ")})로만 로그인할 수 있습니다.`);
    if (!isConfigured) return setErr("서버에 Supabase 연결 정보가 아직 설정되지 않았습니다. 관리자에게 알려 주세요.");
    setErr("");
    setState("sending");
    const { error } = await createClient().auth.signInWithOtp({
      email: v,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback${next ? "?next=" + encodeURIComponent(next) : ""}` },
    });
    if (error) {
      setState("idle");
      setErr(/rate/i.test(error.message) ? "요청이 많습니다. 잠시 후 다시 시도해 주세요." : "로그인 링크를 보내지 못했습니다: " + error.message);
      return;
    }
    setState("sent");
  }

  if (state === "sent")
    return (
      <div className="sent">
        <strong>{email}</strong> 로 로그인 링크를 보냈습니다. 메일함에서 링크를 눌러 주세요.
        <button className="btn ghost" onClick={() => setState("idle")}>다른 주소로 받기</button>
      </div>
    );

  return (
    <form onSubmit={submit} className="loginForm" noValidate>
      <label>
        <span>회사 이메일</span>
        <input type="text" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
      </label>
      {err && <p className="err">{err}</p>}
      <button className="btn" disabled={state === "sending"}>{state === "sending" ? "보내는 중…" : "로그인 링크 받기"}</button>
    </form>
  );
}
