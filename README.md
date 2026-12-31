# 부서별 AI 자동화 모음

각 부서가 AI로 자동화한 업무를 등록하고, 부서·검색어로 찾아보는 사내 웹사이트입니다.

- **화면**: 전사현황판과 같은 틀(상단 메뉴 · 왼쪽 메뉴 · 본문 · 오른쪽 상세 창). 대시보드(지표 3개, 부서별 현황표, 12주 추이, 최근 등록)와 전체 목록. 밝은 테마가 기본이고 상단 버튼으로 어두운 테마로 바꿀 수 있습니다.
- **부서**: 영업부, 재경부, 인사총무부, 인테리어부, PC가맹부, 벌툰, 디자인부, 마케팅부, 알앤디, 구매물류부. DB의 `teams` 표에 순서대로 들어 있고, 등록할 때 이 목록에서 고릅니다.
- **등록 항목**: 제목·부서(필수), 자동화 도구(자주 쓰는 도구는 눌러서 고르고 나머지는 직접 입력, 10개까지)·링크·설명·태그·등록자 이름·파일 첨부(50MB까지)
- **로그인 없이 보기·등록**: 누구나 목록과 첨부 파일을 보고 자동화를 등록할 수 있습니다(등록자 이메일은 숨김).
- **수정·삭제**: 로그인 없이 올린 자동화는 등록한 브라우저에 보관된 열쇠로만 고칠 수 있습니다. 브라우저 기록을 지우거나 다른 PC에서는 고칠 수 없으니 관리자에게 요청합니다.
- **로그인(선택)**: 회사 이메일로 받은 링크로 들어오면 내 계정으로 올린 것을 어느 기기에서나 고칠 수 있고, 관리자는 모든 자동화를 고칠 수 있습니다.
- **권한**: 수정·삭제는 등록한 본인 또는 관리자만 할 수 있습니다.
- **회장님 지시 이행 관리(/directives)**: 자동화 모음과 따로 쓰는 독립 화면입니다. 로그인 없이 주소만으로 열리고, 오른쪽 위에서 고른 「내 이름」으로 보고·독려를 기록합니다.
  - 현황 · 내 할 일 · 지시 대장 · 독려판(지연 단계별 자동 분류) · 주간 보고(글 복사·인쇄) · 관리(수집 후보 승인)
  - 운영 규칙·부서 책임자·수집 열쇠·지시 지우기는 관리 열쇠가 있어야 합니다.

기술 구성: Next.js 16(App Router), Supabase(Postgres·Auth·Storage), Vercel 배포.

---

## 1. Supabase 준비 (약 10분)

1. https://supabase.com 에서 새 프로젝트를 만듭니다. 지역은 **Northeast Asia (Seoul)** 을 권장합니다.
2. **SQL Editor** 에서 `supabase/schema.sql` 내용을 통째로 붙여 넣고 실행합니다.
3. 같은 곳에서 회사 도메인과 관리자를 등록합니다. 값은 실제 값으로 바꾸세요.
   ```sql
   insert into public.allowed_domains (domain) values ('회사도메인.com');
   insert into public.admins (email) values ('관리자@회사도메인.com');
   ```
4. **Authentication → URL Configuration**
   - Site URL: 배포된 주소 (예: `https://ai-archive.vercel.app`)
   - Redirect URLs: `https://배포주소/auth/callback`, `http://localhost:3000/auth/callback`
5. **Authentication → Emails → SMTP Settings**: 회사 메일 서버(SMTP)를 연결하세요.
   Supabase 기본 메일 발송은 시간당 몇 통으로 제한되어 여러 명이 쓰기 어렵습니다.
6. 지시 이행 화면을 쓰려면 `supabase/directives.sql`, `supabase/directives_open.sql`, `supabase/directives_auto.sql` 을 차례로 실행합니다(schema.sql 다음).
   관리 열쇠는 SQL Editor 에서 만듭니다: `insert into public.dir_admin_keys (key_hash) values (public.key_hash('긴-비밀-문자열'));`
7. **Project Settings → API** 에서 `Project URL` 과 `anon`(또는 publishable) 키를 복사해 둡니다.

## 2. Vercel 배포 (약 5분)

1. 이 폴더를 GitHub 저장소에 올립니다.
2. Vercel 에서 **Add New → Project** 로 저장소를 가져옵니다. 이 폴더가 저장소 하위에 있으면 **Root Directory** 를 `web` 으로 지정합니다.
3. **Environment Variables** 에 다음 3개를 넣고 배포합니다.

   | 이름 | 값 |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon(publishable) 키 |
   | `NEXT_PUBLIC_ALLOWED_EMAIL_DOMAINS` | 회사 도메인 (쉼표로 여러 개) |

4. 배포 주소를 1-4 단계의 Site URL·Redirect URLs 에 넣었는지 확인합니다.

## 3. 내 컴퓨터에서 실행

```bash
cp .env.example .env.local   # 값 채우기
npm install
npm run dev                  # http://localhost:3000
```

## 파일 구성

| 경로 | 내용 |
|---|---|
| `app/page.tsx` | 대시보드(서버에서 데이터 조회) |
| `components/Dashboard.tsx` | 지표·차트·목록·등록 창 |
| `components/TrendChart.tsx` | 12주 추이 차트 |
| `app/login`, `components/LoginForm.tsx` | 이메일 링크 로그인 |
| `app/auth/callback`, `app/auth/signout` | 로그인 완료·로그아웃 |
| `proxy.ts` | 로그인 세션 갱신 |
| `supabase/schema.sql` | 표·권한(RLS)·첨부 파일 저장소 설정 |
| `supabase/directives.sql`, `directives_open.sql` | 지시 이행 표·권한·처리 함수(dir_*), 로그인 없이 쓰기 |
| `supabase/directives_auto.sql` | 기획 영상 반영: 정할 세 가지·센스톡 알림 규칙, 같은 지시 묶기, 센스톡 알림 목록(dir_dm_queue·dir_dm_sent) |
| `app/directives`, `lib/loadDir.ts` | 지시 이행 독립 화면 |
| `lib/dir.ts` | 신호등·독려 단계·이행 점수 계산 |
| `components/directives/` | 현황·내 할 일·지시 대장·독려판·주간 보고·관리 |

### 자동화 발표 영상 만들기

클로드 코드에서 이 저장소를 열고 「내 자동화 발표 영상 만들어 줘」라고 말하면 `.claude/skills/automation-video` 지침에 따라
대본 → 목소리 → 화면 → 영상(MP4) 순서로 만듭니다. 이 저장소는 전체 공개이므로 직원의 대본·캡처·영상은 커밋하지 않습니다.

### 지시 자동 수집

센스톡 과업·회장님 메시지·회의록에서 지시를 뽑는 예약 작업은 「관리 → 자동 수집 열쇠」에서 만든 열쇠(관리 열쇠 필요)로
`dir_intake_add` 함수를 부릅니다(사용 예는 관리 화면에 있음). 같은 출처·번호(source_ref)는 한 번만 들어가고,
책임자가 승인해야 지시 대장에 올라갑니다.

## 보안 메모

- 데이터 접근은 DB 권한(RLS)이 막습니다. 보기·등록은 공개이고, 수정·삭제는 열쇠를 가진 브라우저, 작성자 계정, 관리자만 할 수 있습니다. 사이트 주소를 아는 사람은 누구나 보고 올릴 수 있으니 민감한 자료는 올리지 마세요.
- 지시 이행 화면은 로그인이 없어 주소를 아는 사람은 누구나 보고 등록·보고·독려할 수 있습니다. 누가 했는지는 고른 이름으로만 남고 본인 확인은 하지 않습니다. 운영 설정과 지우기만 관리 열쇠로 막습니다.
- 첨부 파일은 비공개 저장소에 두고, 열 때마다 60초짜리 임시 링크를 만듭니다.
- 다른 도메인의 가입 자체를 막으려면 Supabase **Auth Hooks → Before User Created** 에서 도메인 검사를 추가하세요.
