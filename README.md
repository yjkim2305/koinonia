# 코이노니아 (koinonia)

공동체 통합 앱. 서버 없이 GitHub Pages(정적 화면) + Supabase(DB·로그인)로 돈다.

- 지금 되는 것: 공지(일반·주간 포스터), 식조(편성·반찬), 리빙박스(물품·살 것), 회원관리(연락처), 기도제목, 기관회비(회계 장부), 특별회비, 성경(읽기·검색·읽기표·형광펜·기관읽기표·읽기 현황), 회원 등록·권한 관리
- 화면 디자인 기준(색·크기·레이아웃)은 `docs/README.md`

```
frontend/              Vite + React 19 → GitHub Pages
  public/bible/        성경 본문(66권 JSON)
  src/api/notices.ts   공지
  src/api/auth.ts      로그인·권한 목록(PERMISSION_MENUS)
supabase/migrations/   테이블·RLS·함수(기본)
supabase/apply_20261216.sql  리빙박스·회원관리·기도제목·회비. migrations 다음에 실행
supabase/apply_20261221.sql  성경읽기 현황. apply_20261216 다음에 실행
.github/workflows/pages.yml   main 에 push → 빌드 → 배포
```

## 처음 설정(한 번)

1. supabase.com 에서 **새 프로젝트**를 만든다. 은혜성경 프로젝트와 같이 쓰지 않는다(테이블 이름이 겹친다).
2. SQL Editor 에 `supabase/migrations/` 의 파일을 이름 순서대로 하나씩 붙여 실행하고, 그다음 `supabase/apply_20261216.sql`, `supabase/apply_20261221.sql` 을 차례로 실행한다.
3. Authentication → Sign In / Providers → **Allow new user signups 끄기**(권장. 켜져 있어도 DB 트리거가 막는다).
   Email 제공자는 켜 둔다.
4. GitHub 저장소 → Settings → Secrets and variables → Actions → **Variables**:
   - `SUPABASE_URL`: Project URL
   - `SUPABASE_ANON_KEY`: anon public 키. **service_role 키는 절대 넣지 않는다.**
   - `PAGES_BASE`: 자체 도메인일 때만 `/`
5. Settings → Pages → Source: **GitHub Actions**. main 에 push 하면 배포된다.
6. SQL Editor 에서 `select private.create_first_admin('이름', '임시비밀번호8자이상');` 를 실행하고,
   사이트에서 그 이름으로 로그인해 새 비밀번호를 정한다.

## 로그인·권한

- 로그인은 **이름 + 비밀번호**. 이름은 겹칠 수 없고 띄어쓰기는 무시한다. 동명이인은 `김철수B` 처럼 등록한다.
- Supabase Auth 는 이메일이 필요해서 이름을 `n<UTF-8 16진수>@users.invalid` 로 바꿔 쓴다.
  화면의 `nameToEmail()` 과 DB 의 `private.name_email()` 은 항상 같은 결과를 내야 한다.
- 가입 화면은 없다. 관리자가 이름 + 핸드폰 뒷자리 4개로 등록하고, 회원은 첫 로그인 때 비밀번호를 바꾼다.
  바꾸기 전에는 DB 가 모든 데이터를 막는다(`private.is_active()`). 비밀번호를 잊으면 관리자가 다시 초기화한다.
- 뒷자리 4개는 아는 사람이 많다. 등록한 날 바로 로그인해 바꾸도록 안내한다.
- 관리 메뉴는 관리자 계정과 **회장**(임원 직분)만 쓴다. 관리자 계정과 회장 직분은 관리자만 바꾼다(`private.is_root()`).
- 관리자는 모든 기능을 쓴다. 회원은 관리 화면의 권한에서 메뉴별로 체크된 것만 쓴다. 직분만으로 열리는 메뉴는 없다(관리 메뉴의 회장만 예외).
  목록은 `PERMISSION_MENUS`(api/auth.ts)이고 DB check 와 `admin_set_permissions()` 의 목록을 같이 고친다.
  공지는 보기(`NOTICE_VIEW`, 기본 켜짐)와 쓰기(`NOTICE`)가 따로다.
- 직분은 임원(`officer`)과 영혼관리(`care_role`, 부 `care_dept`)를 따로 둔다. 부는 직분이 없는 회원도 속할 수 있다. 권한(체크)과는 따로다. 직분을 바꾸면 권한도 손으로 바꾼다. 목록은 `lib/titles.ts` 와 DB check 를 같이 고친다.
- 실제 차단은 DB 의 RLS 가 한다. 새 기능 테이블은 `private.can('기능')` 으로 쓰기 정책을 걸고,
  `PERMISSION_MENUS` 에 그 기능을 더한다.
- 저장소와 Pages 파일은 공개될 수 있다. 회원 명단·회계 자료는 저장소에 넣지 않고 DB 에만 둔다.

## 주간 공지

- 이미지를 올리지 않고 `notices.weekly`(JSON)를 저장해 앱이 포스터를 그린다(`WeeklyPoster.tsx`). "이미지로 저장"은 그 포스터를 PNG 로 바꾼다.
- 식조·리빙박스·빵배부 순번은 날짜가 아니라 **지난 주간 공지의 다음 순서**다(`lib/weekly.ts`).
- 식조장은 명단에서 이름 뒤에 `(식조장)`을 붙인다(`mealTeams[].leader`).
- 식조 편성·순서·생일은 DB 의 `rosters` 에만 있다(화면의 "명단 관리"). 내 정보의 생일·식조도 여기서 이름으로 찾는다(`my_info()`). 실제 명단을 저장소에 넣지 않는다.

## 식조

- 편성은 `rosters.data.mealTeams` 하나뿐이다. 주간 공지의 "명단 관리"와 식조 화면이 같은 값을 고친다.
- 편성·식조 만들기는 우리 조 관리(`MEAL_TEAM`)부터 된다. 명단의 식조장 표시는 이름표일 뿐이다. 반찬은 같은 조 조원이면 누구 것이든 적는다(조원이 아니면 관리자도 못 적는다). 모든 조 관리(`MEAL`)와 관리자는 모든 조.
- 식조 메뉴는 `MEAL_VIEW`(보기), `MEAL_TEAM`(우리 조 관리), `MEAL`(모든 조 관리) 중 하나를 체크한 회원과 관리자에게만 보인다. 조에 새로 넣은 사람도 체크해야 보인다.
- 식조 날짜와 반찬은 같은 조와 식조 관리 권한·관리자만 본다. 편성은 모두 본다.
- 테이블(`meals`, `meal_dishes`)은 닫혀 있고 `meal_*` 함수로만 읽고 쓴다. 사람은 이름으로 연결한다.

## 리빙박스

- 수량은 관리하지 않는다. 물품(`living_items`)은 "지금 있는 것"과 "사야 할 것"(`need_buy`) 중 하나이고, "다 썼어요"·"샀어요"로 오간다.
- 보기와 등록·변경 모두 리빙박스 관리(`LIVING_BOX`) 권한과 관리자만. 권한이 없으면 메뉴도 안 보인다.

## 회원관리·기도제목

- 메뉴는 둘(회원관리: 연락처·주소·생일·메모, 기도제목: 부별 기도제목)이고 테이블은 `members` 하나다. 회원관리는 보기와 쓰기 모두 **관리자와 `MEMBER` 를 체크한 회원만**(`private.can_members()`).
- 기도제목은 모든 회원이 전부 보고 자기 것만 고친다. 관리자와 `PRAYER` 를 체크한 회원은 전부 고친다(`private.can_edit_prayers()`, 화면은 `prayer_list()` 의 `can_edit`).
- 기도제목은 한 사람에 여러 개를 적고 `members.prayer` 에 한 줄에 하나씩 저장한다. 번호는 화면이 붙인다.
- 기도제목(`members.prayer`)은 테이블에서 직접 못 읽고 `prayer_list()`·`prayer_save()` 로만 쓴다. `members` 를 `select('*')` 하면 권한 오류가 난다.
- 계정을 등록하면 명단에 자동으로 들어온다. 계정이 있는 회원의 이름·직분은 관리 화면(`profiles`)이 원본이고 트리거가 명단에 반영한다. 부는 양쪽에서 바꿀 수 있고 서로 반영된다. 부장·차장의 부는 권한과 이어져 있어 관리 화면에서만 바꾼다.
- 계정이 없는 회원도 화면에서 추가할 수 있다. 계정을 지워도 명단에는 남으며, 그때부터 명단에서 지울 수 있다.
- 주간 공지의 생일자는 여기 생일과 `rosters` 의 생일을 합쳐 채운다(겹치면 여기 것). 공지 쓰기 권한자에게는 `member_birthdays()` 가 이름과 월/일만 준다. 내 정보의 생일은 `rosters` 만 본다.

## 회비

- 기관회비(연합 남전도회 납부)다. 회원별 월 작정액(`dues_pledges`), 입금(`dues_deposits`), 연합회 송금(`dues_transfers`), 입금 통장(`dues_account`).
- `dues_board(회기)` 로 본다. 일반 회원에게는 본인 작정과 입금만 나가고(홈의 내 기관회비) 메뉴도 안 보인다. 전체 보기는 `DUES_VIEW`, 쓰기와 계좌번호 전체 보기는 `DUES` 를 체크한 회원만(`private.can_view_dues()`, `private.can_dues()`). 특별회비는 `SPECIAL_VIEW`·`SPECIAL` 로 따로 둔다.
- 회기는 12월부터 다음 해 11월까지(`lib/dues.ts` 와 `dues_board()` 를 같이 고친다). 예산은 작정액 × 12, 작정은 회기마다 새로 적는다.
- 입금은 종류(`kind`)가 있다: 회비, 상반기 감사예물, 하반기 감사예물. 예산·월별 납부 현황은 회비만 센다.
- 월별 납부는 입금한 달 몫으로 먼저 치고, 남으면 앞에 빈 달, 그다음 달 순으로 채운다(`memberMonths()`).
- 회계 장부(`dues_ledger`)는 달마다 수입·지출을 적는 별도 기록이다. 입금 내역과 이어지지 않는다. 전년이월은 지난 회기에서 이어 오고, 직접 적으면(`dues_ledger_openings`) 그 금액부터 다시 센다.
- 특별회비(`special_*`)는 월 작정액, 입금, 기관별 사용 내역을 적는다. 입금은 특별회비(`SPECIAL`)와 다른 용도(`OTHER`)로 나누고, 납부 현황은 특별회비만 센다. 회원이 아닌 사람은 이름만 적는다. 권한은 `SPECIAL_VIEW`·`SPECIAL` 이고, 일반 회원에게는 본인 것만 나간다. 통장(`special_account`)도 같은 방식으로 닫고, 기록은 `private.dues_account_log` 에 `fund = 'SPECIAL'` 로 남는다.
- 회비 작정(`/pledge`)은 로그인 없이 쓴다. `pledge_submit()` 이 이름이 같은 회원의 월 작정액을 두 회비에 새로 넣는다. 이미 있는 금액은 바꾸지 않고, 바꾸는 것은 회비 관리 권한이 있는 사람만 한다. 이름 찾기(`pledge_names()`)는 명단이 통째로 나가지 않게 두 글자부터 이름만 6명까지 준다. 작정은 10분에 60번까지 받고, 기록은 `select * from private.pledge_log order by id desc;` 로 본다.
- 계좌번호와 실명은 저장소에 넣지 않는다. 화면에서 적는다.
- 입금 통장(`dues_account`)은 닫혀 있다. `dues_board()` 는 뒤 4자리만 주고, 전체 번호는 `dues_account_number()`(조회 기록), 변경은 `dues_account_save()`(비밀번호 재확인, 15분에 5번 틀리면 잠금)로만 한다.
- 통장 조회·변경 기록은 SQL Editor 에서 `select * from private.dues_account_log order by id desc;` 로 본다.

## 성경읽기 현황

- `/bible/status`. 계정이 있는 회원(관리자 계정 제외)을 회장, 1부·2부·3부(미배정)로 묶어 통독 %, 최근 읽은 장, 기관읽기표를 첫날부터 빠짐없이 어디까지 읽었는지, 오늘까지 밀린 장 수, 고른 주(일~토)와 그 달 분량을 다 읽었는지 보여 준다.
- 읽은 기록은 회원이 성경·기관읽기표에서 읽음 표시한 `reading_marks` 다. 남의 기록은 RLS 로 막혀 있어 `reading_status()` 로만 나가고, 읽은 장을 `권 번호 × 1000 + 장` 으로 준다. 기관읽기표 계산은 화면(`lib/groupReading.ts`, `lib/readingStatus.ts`)이 한다.
- 권한은 `READING_VIEW`(관리 화면의 "성경읽기 현황 보기"). 없으면 메뉴도 안 보이고 함수는 빈 목록을 준다. `apply_20261221.sql` 을 처음 실행할 때만 회장·부장·차장에게 켜 준다.

## 개발

```bash
npx supabase start          # Docker 필요. 마이그레이션 자동 적용
npx supabase status -o env  # API_URL·ANON_KEY → frontend/.env.local 의 VITE_SUPABASE_URL·VITE_SUPABASE_ANON_KEY
cd frontend && npm install && npm run dev
```

운영 DB 에 적용한 마이그레이션은 고치지 않고 새 파일을 추가한다.
