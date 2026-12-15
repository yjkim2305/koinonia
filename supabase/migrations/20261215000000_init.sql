-- 코이노니아 — Supabase 스키마
--
-- 서버(Spring) 없이 GitHub Pages 정적 화면 + Supabase 로 돈다.
--  * 로그인: 이름 + 비밀번호. Supabase Auth 는 이메일이 필요하므로 이름을 private.name_email() 로
--    'n<이름 UTF-8 의 16진수>@users.invalid' 로 바꿔 쓴다(.invalid 는 RFC 2606 예약 도메인 — 메일이 나갈 일이 없다).
--    그래서 이름은 겹칠 수 없다. 동명이인은 '김철수B' 처럼 구분해서 등록한다.
--  * 가입 화면은 없다. 관리자가 이름 + 초기 비밀번호(핸드폰 뒷자리 4개)로 등록한다(admin_create_users).
--    첫 로그인 때 비밀번호를 바꿔야 하며, 그 전에는 private.is_active() 가 모든 데이터를 막는다.
--  * 개인 데이터(읽기표·형광펜·통독 계획): RLS 로 자기 행만.
--  * 공지: 로그인한 회원은 읽기, 관리자와 공지 권한이 있는 회원만 쓰기(RLS).
--  * 권한: 관리자(ADMIN)는 전부. 회원은 profiles.permissions 에 든 기능만. 관리자가 관리 화면에서 켜고 끈다.
--  * 관리 기능: security definer 함수(RPC)로만.
--
-- 에러는 message = 화면에 보여줄 한국어, hint = 에러 코드(WEAK_PASSWORD 등)로 던진다.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ───────────────────────── 테이블 ─────────────────────────

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null check (name ~ '^[가-힣a-zA-Z0-9]{2,20}$' and octet_length(name) <= 30),
  cohort      text,
  role        text not null default 'MEMBER' check (role in ('ADMIN', 'MEMBER')),
  -- 기능별 담당 권한. 화면의 PERMISSIONS(api/auth.ts)와 같은 목록.
  permissions text[] not null default '{}'
              check (permissions <@ array['NOTICE', 'MEAL', 'ACCOUNTING', 'LIVING_BOX', 'MEMBER', 'MEETING']),
  -- 관리자가 정해 준 초기 비밀번호를 아직 쓰는 중. 바꾸기 전에는 아무 데이터도 못 본다.
  must_change_password boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 로그인 키. 영문 대소문자는 구분하지 않는다.
create unique index profiles_name_key on public.profiles (lower(name));

create table public.reading_marks (
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id  smallint not null check (book_id between 1 and 66),
  chapter  smallint not null check (chapter between 1 and 150),
  read_at  timestamptz not null default now(),
  primary key (user_id, book_id, chapter)
);

create table public.highlights (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id     smallint not null check (book_id between 1 and 66),
  chapter     smallint not null check (chapter between 1 and 150),
  verse       smallint not null check (verse between 1 and 176),
  color       text not null check (color in ('YELLOW', 'GREEN', 'BLUE', 'PINK', 'PURPLE')),
  updated_at  timestamptz not null default now(),
  primary key (user_id, book_id, chapter, verse)
);

create table public.reading_plans (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  start_date  date not null,
  days        int not null check (days between 1 and 3650),
  scope       text not null check (scope in ('ALL', 'OLD', 'NEW')),
  updated_at  timestamptz not null default now()
);

create table public.notices (
  id           bigint generated always as identity primary key,
  title        text not null check (char_length(trim(title)) between 1 and 100),
  body         text not null check (char_length(trim(body)) between 1 and 5000),
  pinned       boolean not null default false,
  author_id    uuid references auth.users (id) on delete set null,
  -- 회원은 남의 프로필을 못 읽으므로 작성자 이름을 같이 남긴다(트리거가 채운다).
  author_name  text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index notices_order on public.notices (pinned desc, id desc);

-- ───────────────────────── 내부 함수 ─────────────────────────

-- 초기 비밀번호를 바꾼 회원인가. 모든 RLS 가 이것을(또는 이것을 포함한 함수를) 거친다.
create function private.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and not must_change_password)
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password and role = 'ADMIN')
$$;

-- 관리자이거나 그 기능 권한이 있는가. 새 기능 테이블의 RLS 도 이 함수를 쓴다.
create function private.can(permission text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password
                    and (role = 'ADMIN' or permission = any (permissions)))
$$;

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception '관리자만 할 수 있어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
end $$;

-- 이름 정리: 띄어쓰기 제거 + NFC(맥·아이폰이 자모를 분리해 보내도 같은 이름이 되게).
create function private.clean_name(name text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(normalize(coalesce(name, ''), NFC), '\s', '', 'g')
$$;

-- 화면의 nameToEmail()(lib/supabase.ts)과 반드시 같은 결과여야 한다.
create function private.name_email(name text) returns text
language sql immutable set search_path = '' as $$
  select 'n' || encode(convert_to(lower(private.clean_name(name)), 'UTF8'), 'hex') || '@users.invalid'
$$;

-- 30바이트(한글 10자) 제한은 이메일 앞부분 64자 한도 때문이다.
create function private.check_name(name text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if name is null or name !~ '^[가-힣a-zA-Z0-9]{2,20}$' or octet_length(name) > 30 then
    raise exception '이름은 한글(최대 10자)·영문·숫자로 2자 이상 입력해 주세요.' using hint = 'INVALID_INPUT';
  end if;
end $$;

-- NIST SP 800-63B: 길이 + 흔한 비밀번호 차단. 조합 규칙은 강제하지 않는다.
create function private.check_password(pw text, name text) returns void
language plpgsql immutable set search_path = '' as $$
declare
  lower_pw text := lower(coalesce(pw, ''));
begin
  if pw is null or char_length(pw) < 10 then
    raise exception '비밀번호는 10자 이상이어야 해요.' using hint = 'WEAK_PASSWORD';
  end if;
  if char_length(pw) > 64 or octet_length(pw) > 72 then
    raise exception '비밀번호가 너무 길어요(최대 64자, 한글은 24자).' using hint = 'WEAK_PASSWORD';
  end if;
  if name is not null and name <> '' and position(lower(name) in lower_pw) > 0 then
    raise exception '비밀번호에 이름을 넣을 수 없어요.' using hint = 'WEAK_PASSWORD';
  end if;
  if lower_pw = any (array[
      '1234567890', '0123456789', '12345678910', '1q2w3e4r5t', '1q2w3e4r5t6y', 'qwertyuiop',
      'qwerty1234', 'asdfghjkl;', 'password12', 'password123', 'password1!', 'iloveyou12',
      'abcd123456', 'abc1234567', 'a123456789', 'qwer123456', 'zxcvbnm123', '1qaz2wsx3edc',
      '11111111111', '0000000000', '1111111111', 'aaaaaaaaaa', 'passw0rd12', 'admin12345',
      'admin1234!', 'jesus12345', 'jesuschrist', 'hallelujah', 'gracegrace', 'bible12345'])
     or (select count(distinct c) from regexp_split_to_table(pw, '') as c) < 4 then
    raise exception '너무 흔하거나 단순한 비밀번호예요. 다른 비밀번호를 써 주세요.' using hint = 'WEAK_PASSWORD';
  end if;
end $$;

create function private.set_password(target uuid, pw text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update auth.users
     set encrypted_password = extensions.crypt(pw, extensions.gen_salt('bf', 10)),
         updated_at = now()
   where id = target;
end $$;

-- ───────────────────────── 계정 만들기 ─────────────────────────

-- 계정은 이 함수로만 만든다. Supabase Auth 의 공개 가입 API 는 아래 트리거가 막는다.
create function private.create_user(raw_name text, initial_password text, new_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  nm   text := private.clean_name(raw_name);
  mail text := private.name_email(raw_name);
  uid  uuid := gen_random_uuid();
begin
  perform private.check_name(nm);
  if exists (select 1 from public.profiles p where lower(p.name) = lower(nm)) then
    raise exception '%: 이미 등록된 이름이에요. 동명이인이면 뒤에 글자를 붙여 주세요(예: %B).', nm, nm
      using hint = 'DUPLICATE_NAME';
  end if;

  perform set_config('koinonia.creating_user', '1', true);
  -- 토큰 칸은 빈 문자열이어야 한다(null 이면 Supabase Auth 가 로그인 때 읽다가 실패한다).
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail,
          -- 곧 바꿀 임시 비밀번호라 여러 명을 한 번에 등록해도 시간 초과가 안 나게 약한 비용을 쓴다.
          extensions.crypt(initial_password, extensions.gen_salt('bf', 6)), now(),
          '{"provider":"email","providers":["email"]}', jsonb_build_object('name', nm), now(), now(),
          '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true),
          'email', null, now(), now());
  insert into public.profiles (id, name, role) values (uid, nm, new_role);
  perform set_config('koinonia.creating_user', '', true);
  return uid;
end $$;

create function private.before_auth_user_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('koinonia.creating_user', true), '') <> '1' then
    raise exception '회원 등록은 관리자만 할 수 있어요.' using hint = 'FORBIDDEN';
  end if;
  return new;
end $$;

-- 이메일은 이름에서 만든 로그인 키다. 본인이 Auth API 로 바꾸면 남의 이름을 차지할 수 있어 막는다.
create function private.before_auth_user_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.email is distinct from old.email then
    raise exception '로그인 이름은 바꿀 수 없어요.' using hint = 'FORBIDDEN';
  end if;
  return new;
end $$;

create trigger before_auth_user_insert before insert on auth.users
  for each row execute function private.before_auth_user_insert();
create trigger before_auth_user_update before update on auth.users
  for each row execute function private.before_auth_user_update();

-- 작성자·시각은 화면이 보낸 값을 믿지 않고 여기서 채운다.
create function private.before_notice_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.author_id := auth.uid();
    select p.name into new.author_name from public.profiles p where p.id = auth.uid();
  elsif (new.title, new.body) is distinct from (old.title, old.body) then
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger before_notice_write before insert or update on public.notices
  for each row execute function private.before_notice_write();

-- ───────────────────────── RLS ─────────────────────────

alter table public.profiles      enable row level security;
alter table public.reading_marks enable row level security;
alter table public.highlights    enable row level security;
alter table public.reading_plans enable row level security;
alter table public.notices       enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.is_admin());

create policy reading_marks_own on public.reading_marks for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active()))
  with check (user_id = (select auth.uid()) and (select private.is_active()));
create policy highlights_own on public.highlights for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active()))
  with check (user_id = (select auth.uid()) and (select private.is_active()));
create policy reading_plans_own on public.reading_plans for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active()))
  with check (user_id = (select auth.uid()) and (select private.is_active()));

create policy notices_select on public.notices for select to authenticated using ((select private.is_active()));
create policy notices_insert on public.notices for insert to authenticated with check ((select private.can('NOTICE')));
create policy notices_update on public.notices for update to authenticated
  using ((select private.can('NOTICE'))) with check ((select private.can('NOTICE')));
create policy notices_delete on public.notices for delete to authenticated using ((select private.can('NOTICE')));

revoke all on public.notices from anon, authenticated;
grant select, delete, insert (title, body, pinned), update (title, body, pinned) on public.notices to authenticated;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
revoke all on public.reading_marks, public.highlights, public.reading_plans from anon;
grant select, insert, update, delete on public.reading_marks, public.highlights, public.reading_plans to authenticated;

-- ───────────────────────── 공개 RPC ─────────────────────────

-- 내 비밀번호 바꾸기. 지금 기기는 유지하고 다른 기기는 로그아웃.
-- 초기 비밀번호 상태(첫 로그인)면 방금 로그인한 것이므로 현재 비밀번호를 다시 묻지 않는다.
create function public.change_password(current_password text, new_password text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := auth.uid();
  hash text;
  p    public.profiles;
begin
  select * into p from public.profiles where id = uid;
  if not found then
    raise exception '로그인이 필요해요.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  if p.must_change_password then
    -- 초기화로 끊긴 세션의 남은 액세스 토큰(최대 1시간)으로 먼저 바꾸는 것을 막는다.
    if not exists (select 1 from auth.sessions s
                    where s.user_id = uid and s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid) then
      raise exception '로그인이 만료됐어요. 다시 로그인해 주세요.' using hint = 'UNAUTHORIZED', errcode = '42501';
    end if;
  else
    select u.encrypted_password into hash from auth.users u where u.id = uid;
    if hash is null or extensions.crypt(coalesce(current_password, ''), hash) <> hash then
      raise exception '현재 비밀번호가 올바르지 않아요.' using hint = 'INVALID_CREDENTIALS';
    end if;
  end if;
  perform private.check_password(new_password, p.name);
  perform private.set_password(uid, new_password);
  update public.profiles set must_change_password = false where id = uid;
  delete from auth.sessions
   where user_id = uid
     and id is distinct from nullif(auth.jwt() ->> 'session_id', '')::uuid;
end $$;

-- ───────────────────────── 관리자 RPC ─────────────────────────

create function public.admin_list_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id, 'name', p.name, 'cohort', p.cohort,
             'role', p.role, 'permissions', p.permissions,
             'mustChangePassword', p.must_change_password, 'createdDate', p.created_at,
             'locked', coalesce(u.banned_until > now(), false))
           order by p.created_at)
      from public.profiles p join auth.users u on u.id = p.id), '[]'::jsonb);
end $$;

create function private.check_initial_password(pw text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if pw is null or pw !~ '^[0-9]{4}$' then
    raise exception '초기 비밀번호는 핸드폰 뒷자리 숫자 4개예요.' using hint = 'INVALID_INPUT';
  end if;
end $$;

-- 회원 등록. users = [{"name": "김철수", "password": "1234"}, ...]. 하나라도 잘못되면 아무도 등록되지 않는다.
create function public.admin_create_users(users jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  u jsonb;
  n int := 0;
begin
  perform private.require_admin();
  if jsonb_typeof(users) is distinct from 'array' or jsonb_array_length(users) not between 1 and 100 then
    raise exception '한 번에 1~100명까지 등록할 수 있어요.' using hint = 'INVALID_INPUT';
  end if;
  for u in select * from jsonb_array_elements(users) loop
    perform private.check_initial_password(u ->> 'password');
    perform private.create_user(u ->> 'name', u ->> 'password', 'MEMBER');
    n := n + 1;
  end loop;
  return n;
end $$;

-- 비밀번호를 잊은 회원: 초기 비밀번호로 되돌린다. 모든 기기가 로그아웃되고 다음 로그인 때 다시 바꿔야 한다.
create function public.admin_reset_password(user_id uuid, initial_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform private.check_initial_password(initial_password);
  update public.profiles set must_change_password = true where id = user_id and role = 'MEMBER';
  if not found then
    raise exception '회원을 찾을 수 없거나 관리자 계정이에요.' using hint = 'USER_NOT_FOUND';
  end if;
  perform private.set_password(user_id, initial_password);
  delete from auth.sessions s where s.user_id = admin_reset_password.user_id;
end $$;

-- 회원 삭제. 읽기표·형광펜·통독 계획도 같이 지워진다. 쓴 공지는 남는다.
create function public.admin_delete_user(user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if not exists (select 1 from public.profiles p where p.id = user_id and p.role = 'MEMBER') then
    raise exception '회원을 찾을 수 없거나 관리자 계정이에요.' using hint = 'USER_NOT_FOUND';
  end if;
  delete from auth.users u where u.id = user_id;
end $$;

-- 회원의 기능 권한을 통째로 바꾼다. 관리자 지정·해제는 화면에서 하지 않는다 — 관리자 세션 하나가 털렸을 때
-- 다른 계정을 관리자로 올려 거점을 늘리는 길을 막는다.
create function public.admin_set_permissions(user_id uuid, new_permissions text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if new_permissions is null
     or not new_permissions <@ array['NOTICE', 'MEAL', 'ACCOUNTING', 'LIVING_BOX', 'MEMBER', 'MEETING'] then
    raise exception '알 수 없는 권한이에요.' using hint = 'INVALID_INPUT';
  end if;
  update public.profiles set permissions = new_permissions where id = user_id and role = 'MEMBER';
  if not found then
    raise exception '회원을 찾을 수 없거나 관리자 계정이에요.' using hint = 'USER_NOT_FOUND';
  end if;
end $$;

-- 이 회원의 모든 기기 로그아웃(분실·도용 의심). 남은 액세스 토큰은 만료(최대 1시간)까지 유효하다.
create function public.admin_logout_all(user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from auth.sessions s where s.user_id = admin_logout_all.user_id;
end $$;

-- ───────────────────────── 첫 관리자 ─────────────────────────
-- SQL Editor 에서 한 번:  select private.create_first_admin('이름', '임시비밀번호');
-- 그 이름과 임시 비밀번호로 로그인하면 새 비밀번호를 정하게 된다. 관리자가 이미 있으면 거부.
create function private.create_first_admin(name text, initial_password text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where role = 'ADMIN') then
    raise exception '관리자가 이미 있어요.';
  end if;
  if char_length(coalesce(initial_password, '')) < 8 then
    raise exception '관리자 임시 비밀번호는 8자 이상으로 정해 주세요.';
  end if;
  perform private.create_user(name, initial_password, 'ADMIN');
  return private.clean_name(name) || ' 관리자를 만들었어요. 이제 사이트에서 로그인하세요.';
end $$;

-- ───────────────────────── 실행 권한 ─────────────────────────
-- Supabase 는 public 함수를 기본으로 anon·authenticated 에게 열어둔다 → 전부 닫고 필요한 것만 연다.

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

grant usage on schema private to authenticated;   -- RLS 정책이 private.is_admin() 을 부른다
grant execute on function private.is_active() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.can(text) to authenticated;

grant execute on function public.change_password(text, text) to authenticated;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_create_users(jsonb) to authenticated;
grant execute on function public.admin_reset_password(uuid, text) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
grant execute on function public.admin_set_permissions(uuid, text[]) to authenticated;
grant execute on function public.admin_logout_all(uuid) to authenticated;

-- 앞으로 만드는 함수도 기본은 닫힌 상태로.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
