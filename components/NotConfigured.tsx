export default function NotConfigured() {
  return (
    <main className="notice">
      <h1>설정이 필요합니다</h1>
      <p>NEXT_PUBLIC_SUPABASE_URL 과 NEXT_PUBLIC_SUPABASE_ANON_KEY 환경 변수를 설정한 뒤 다시 배포해 주세요. 자세한 방법은 README.md 에 있습니다.</p>
    </main>
  );
}
