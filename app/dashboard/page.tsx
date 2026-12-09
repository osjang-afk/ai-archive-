import { redirect } from "next/navigation";

// 전체 대시보드는 첫 화면(/)으로 옮겼습니다. 예전 주소로 들어오면 첫 화면으로 보냅니다.
export default function OldDashboard() {
  redirect("/");
}
