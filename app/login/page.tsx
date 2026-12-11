// 로그인 세션(쿠키)을 매 요청마다 읽는 페이지라 미리 렌더링하지 않습니다.
export const instant = false;

import Link from "next/link";
import LoginForm from "@/components/LoginForm";
import ThemeToggle from "@/components/ThemeToggle";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  return (
    <div className="login">
      <header className="gnb"><Link className="home" href="/">아이센스</Link><span style={{ marginLeft: "auto" }}><ThemeToggle /></span></header>
      <main className="loginWrap">
        <div className="loginCard">
          <h1>부서별 AI 자동화 모음</h1>
          <p className="muted" style={{ margin: 0 }}>관리자는 회사 이메일로 로그인 링크를 받아 들어옵니다. 비밀번호는 필요 없습니다. 보기와 등록은 로그인 없이도 됩니다.</p>
          <LoginForm initialError={error === "link" ? "로그인 링크가 만료되었거나 잘못되었습니다. 다시 받아 주세요." : ""} />
          <Link className="lnk" href="/">← 로그인 없이 둘러보기</Link>
        </div>
      </main>
    </div>
  );
}
