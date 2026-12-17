import { cacheLife } from "next/cache";

// 링크 앱 상태 점검: Vercel 에 올린 웹앱이 정지되면 검은 화면에
// "This deployment is temporarily paused" 만 뜹니다. 서버가 10분마다 앱 첫 화면을 열어 보고,
// Vercel 이 정지 표시(x-vercel-error 헤더)를 돌려주는 앱만 「앱 일시정지됨」으로 표시합니다.
// 등록자가 앱을 다시 켜면 다음 점검 때 표시가 저절로 사라집니다.

// paused: 앱 주인이 일시정지했거나 Vercel 이 배포를 막아 둔 상태 → 누가 열어도 안 열림
export type LinkState = "paused";

const PAUSED = new Set(["DEPLOYMENT_PAUSED", "DEPLOYMENT_DISABLED", "DEPLOYMENT_BLOCKED", "DEPLOYMENT_DELETED", "DEPLOYMENT_NOT_FOUND"]);

// 점검 대상: Vercel 기본 주소(*.vercel.app)로 올린 웹앱. Claude 아티팩트·유튜브 등은 점검하지 않습니다.
export function checkHost(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /^[a-z0-9-]+\.vercel\.app$/i.test(u.hostname) ? u.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

async function probe(host: string): Promise<LinkState | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });
  try {
    const res = await fetch(`https://${host}/`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(2500) });
    const code = res.headers.get("x-vercel-error") ?? "";
    return PAUSED.has(code) ? "paused" : null;
  } catch {
    // 응답이 늦거나 끊기면 표시하지 않습니다(잘못 「정지」로 보이는 것을 막음).
    return null;
  }
}

// { 호스트: 상태 } — 문제가 없는 호스트는 빠집니다.
export async function linkStates(urls: (string | null)[]): Promise<Record<string, LinkState>> {
  const hosts = [...new Set(urls.map(checkHost).filter((h): h is string => Boolean(h)))];
  const states = await Promise.all(hosts.map((h) => probe(h)));
  const out: Record<string, LinkState> = {};
  hosts.forEach((h, n) => { const s = states[n]; if (s) out[h] = s; });
  return out;
}
