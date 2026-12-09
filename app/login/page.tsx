// 로그인 세션(쿠키)을 매 요청마다 읽는 페이지라 미리 렌더링하지 않습니다.
export const instant = false;

import LoginForm from "@/components/LoginForm";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  return (
    <main className="login">
      <div className="loginCard">
        <h1>팀별 AI 산출물 보관함</h1>
        <p className="lede2">회사 이메일로 로그인 링크를 받아 들어옵니다. 비밀번호는 필요 없습니다.</p>
        <LoginForm initialError={error === "link" ? "로그인 링크가 만료되었거나 잘못되었습니다. 다시 받아 주세요." : ""} />
      </div>
    </main>
  );
}
