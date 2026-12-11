import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // 로그인 뒤 돌아갈 화면. 이 사이트 안의 주소(/로 시작, //는 안 됨)만 받습니다.
  const nx = searchParams.get("next") ?? "/";
  const next = /^\/(?!\/)[\w\-/]*$/.test(nx) ? nx : "/";
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  return NextResponse.redirect(`${origin}/login?error=link`);
}
