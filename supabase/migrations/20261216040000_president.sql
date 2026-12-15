-- 관리 메뉴는 관리자 계정과 회장(임원 직분)만 쓴다. 관리자가 회장보다 위다:
--   * 회장은 관리자 계정을 건드릴 수 없다.
--   * 회장 직분을 주거나 빼기, 회장 계정의 초기화·삭제는 관리자만 한다.
-- 회장은 한 명이다. 직분을 옮기면 관리 메뉴도 같이 넘어간다.
-- 기능 권한(private.can)은 그대로다. 회장도 공지 쓰기 등은 체크해야 쓸 수 있다.

create unique index if not exists profiles_one_president on public.profiles (officer) where officer = '회장';

create or replace function private.is_root() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password and role = 'ADMIN')
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password and (role = 'ADMIN' or officer = '회장'))
$$;

create or replace function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception '관리자와 회장만 할 수 있어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
end $$;

-- 관리자·회장 계정은 관리자만 건드린다.
create or replace function private.guard_higher(target uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_root()
     and exists (select 1 from public.profiles where id = target and (role = 'ADMIN' or officer = '회장')) then
    raise exception '관리자만 할 수 있어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
end $$;

create or replace function private.set_titles(target uuid, titles jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p           public.profiles;
  new_officer text := nullif(trim(titles ->> 'officer'), '');
begin
  select * into p from public.profiles where id = target for update;
  if not found then
    raise exception '회원을 찾을 수 없어요.' using hint = 'USER_NOT_FOUND';
  end if;
  -- SQL Editor(auth.uid() 없음)에서는 막지 않는다.
  if auth.uid() is not null and not private.is_root()
     and (p.role = 'ADMIN' or (p.officer is distinct from new_officer and '회장' in (p.officer, new_officer))) then
    raise exception '회장 직분과 관리자 계정은 관리자만 바꿀 수 있어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  update public.profiles
     set officer   = new_officer,
         care_role = nullif(trim(titles ->> 'careRole'), ''),
         care_dept = nullif(trim(titles ->> 'careDept'), '')
   where id = target;
exception
  when check_violation then
    raise exception '직분을 다시 확인해 주세요.' using hint = 'INVALID_INPUT';
  when unique_violation then
    raise exception '회장은 한 명이에요. 지금 회장의 직분을 먼저 바꿔 주세요.' using hint = 'DUPLICATE_PRESIDENT';
end $$;

create or replace function public.admin_reset_password(user_id uuid, initial_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform private.guard_higher(user_id);
  perform private.check_initial_password(initial_password);
  update public.profiles set must_change_password = true where id = user_id and role = 'MEMBER';
  if not found then
    raise exception '회원을 찾을 수 없거나 관리자 계정이에요.' using hint = 'USER_NOT_FOUND';
  end if;
  perform private.set_password(user_id, initial_password);
  delete from auth.sessions s where s.user_id = admin_reset_password.user_id;
end $$;

create or replace function public.admin_delete_user(user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform private.guard_higher(user_id);
  if not exists (select 1 from public.profiles p where p.id = user_id and p.role = 'MEMBER') then
    raise exception '회원을 찾을 수 없거나 관리자 계정이에요.' using hint = 'USER_NOT_FOUND';
  end if;
  delete from auth.users u where u.id = user_id;
end $$;

-- 화면에서 뺀 기능. 남겨 두면 회장이 관리자 계정을 로그아웃시킬 수 있다.
drop function if exists public.admin_logout_all(uuid);

revoke execute on function private.is_root(), private.guard_higher(uuid) from public, anon, authenticated;
