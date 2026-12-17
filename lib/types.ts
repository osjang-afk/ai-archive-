export type Item = {
  id: string;
  title: string;
  team: string;
  url: string | null;
  description: string | null;
  tags: string[];
  tools: string[];
  file_path: string | null;
  file_name: string | null;
  thumb_path: string | null;
  // 자세히 보기 본문(마크다운). 목록에서는 내려받지 않고 자세히 보기 화면에서만 읽습니다.
  detail?: string | null;
  // 등록자가 회장님(boss@isens.camp)께 공유했다고 확인했는지
  boss_shared: boolean;
  // AI 가 아티팩트 공유 상태를 점검한 결과
  boss_check: "ok" | "users" | "blocked" | null;
  author_id: string | null;
  author_name: string | null;
  author_email: string | null;
  created_at: string;
  // 서버가 링크 앱 상태를 점검한 결과(lib/linkHealth.ts). paused: 앱이 정지되어 열리지 않음
  link_state?: "paused" | null;
};
