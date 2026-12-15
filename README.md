# 코이노니아 (koinonia)

공동체 통합 앱. 서버 없이 GitHub Pages(정적 화면) + Supabase(DB·로그인)로 돈다.

- 지금 되는 것: 공지, 성경(읽기·검색·읽기표·형광펜), 회원 초대·권한 관리
- 예정: 식조, 회계, 리빙박스 정리, 회원관리, 모임

```
frontend/              Vite + React 19 → GitHub Pages
  public/bible/        성경 본문(66권 JSON)
  src/api/notices.ts   공지
  src/api/auth.ts      로그인·가입·권한 목록(PERMISSIONS)
supabase/migrations/   테이블·RLS·함수
.github/workflows/pages.yml   main 에 push → 빌드 → 배포
```

## 처음 설정(한 번)

1. supabase.com 에서 **새 프로젝트**를 만든다. 은혜성경 프로젝트와 같이 쓰지 않는다(테이블 이름이 겹친다).
2. SQL Editor 에 `supabase/migrations/20261215000000_init.sql` 전체를 붙여 실행한다.
3. Authentication → Sign In / Providers → Email:
   - **Confirm email 끄기**(필수. 실제 메일 주소를 쓰지 않는다)
   - Allow new user signups 는 켜 둔다(초대 코드 없는 가입은 DB 트리거가 막는다)
   - Minimum password length: **10**
4. GitHub 저장소 → Settings → Secrets and variables → Actions → **Variables**:
   - `SUPABASE_URL`: Project URL
   - `SUPABASE_ANON_KEY`: anon public 키. **service_role 키는 절대 넣지 않는다.**
   - `PAGES_BASE`: 자체 도메인일 때만 `/`
5. Settings → Pages → Source: **GitHub Actions**. main 에 push 하면 배포된다.
6. SQL Editor 에서 `select private.bootstrap_admin_invite();` 를 실행하고, 나온 코드로
   `https://<사이트>/signup#<코드>` 를 열어 첫 관리자로 가입한다(1시간 유효).

## 로그인·권한

- 로그인은 **이름 + 비밀번호**. 이름은 겹칠 수 없고 띄어쓰기는 무시한다. 동명이인은 `김철수B` 처럼 가입한다.
- Supabase Auth 는 이메일이 필요해서 이름을 `n<UTF-8 16진수>@users.invalid` 로 바꿔 쓴다.
  화면의 `nameToEmail()` 과 DB 의 `private.name_email()` 은 항상 같은 결과를 내야 한다.
- 가입은 관리자가 만든 초대 링크로만 된다. 비밀번호를 잊으면 관리자가 재설정 링크를 준다.
- 관리자는 모든 기능을 쓴다. 회원은 관리 화면에서 체크된 기능만 쓰고 고칠 수 있다.
- 실제 차단은 DB 의 RLS 가 한다. 새 기능 테이블은 `private.can('기능')` 으로 쓰기 정책을 걸고,
  `PERMISSIONS` 에서 그 기능을 `ready: true` 로 바꾼다.
- 저장소와 Pages 파일은 공개될 수 있다. 회원 명단·회계 자료는 저장소에 넣지 않고 DB 에만 둔다.

## 개발

```bash
npx supabase start          # Docker 필요. 마이그레이션 자동 적용
npx supabase status -o env  # API_URL·ANON_KEY → frontend/.env.local 의 VITE_SUPABASE_URL·VITE_SUPABASE_ANON_KEY
cd frontend && npm install && npm run dev
```

운영 DB 에 적용한 마이그레이션은 고치지 않고 새 파일을 추가한다.
