-- 주간 공지(앱이 포스터를 그린다) + 명단 + 회원 직분

-- ───────────────────────── 주간 공지 ─────────────────────────
-- weekly: 그 주의 행사·당번·생일자를 저장한 JSON(모양은 frontend/src/lib/weekly.ts 의 Weekly).
-- week_date: 그 주 주일. 다음 주 순번은 이 날짜로 지난 공지를 찾아 이어 간다.

alter table public.notices
  add column weekly jsonb check (jsonb_typeof(weekly) = 'object' and octet_length(weekly::text) <= 30000),
  add column week_date date unique check (extract(dow from week_date) = 0),
  add constraint notices_weekly_pair check ((weekly is null) = (week_date is null)),
  drop constraint notices_body_check,
  add constraint notices_body_check
    check (char_length(body) <= 5000 and (weekly is not null or char_length(trim(body)) >= 1));

grant insert (weekly, week_date), update (weekly, week_date) on public.notices to authenticated;

create or replace function private.before_notice_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- SQL Editor 에서 넣을 때(로그인 없음)만 직접 적은 작성자 이름을 쓴다. 화면은 author_name 을 보낼 권한이 없다.
    if auth.uid() is not null then
      new.author_id := auth.uid();
      select p.name into new.author_name from public.profiles p where p.id = auth.uid();
    end if;
  elsif (new.title, new.body, new.weekly) is distinct from (old.title, old.body, old.weekly) then
    new.updated_at := now();
  end if;
  return new;
end $$;

-- ───────────────────────── 명단 ─────────────────────────
-- 식조 편성·리빙박스 순서·생일(월/일만). 한 줄만 있다. 실제 명단은 저장소에 넣지 않는다.

create table public.rosters (
  id    boolean primary key default true check (id),
  data  jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 50000)
);
insert into public.rosters default values;

alter table public.rosters enable row level security;
create policy rosters_select on public.rosters for select to authenticated using ((select private.can('NOTICE')));
create policy rosters_update on public.rosters for update to authenticated
  using ((select private.can('NOTICE'))) with check ((select private.can('NOTICE')));
revoke all on public.rosters from anon, authenticated;
grant select, update (data) on public.rosters to authenticated;

-- ───────────────────────── 직분 ─────────────────────────
-- 임원 직분과 영혼관리 직분은 따로다. 둘 다 있을 수도, 하나만 있을 수도, 없을 수도 있다.
-- 표시용이고 기능 권한은 permissions 로 따로 준다. 목록은 화면의 lib/titles.ts 와 같다.

alter table public.profiles
  add column officer   text check (officer in ('회장', '부회장', '총무', '서기', '회계', '부서기', '부회계', '섬김부장', '전도부장')),
  add column care_role text check (care_role in ('부장', '차장')),
  add column care_dept text check (char_length(care_dept) between 1 and 10),   -- 소속(예: 1부). 선택
  add constraint profiles_care_pair check (care_dept is null or care_role is not null);

-- titles = {"officer": "총무", "careRole": "부장", "careDept": "1부"}. 없는 값은 직분 없음.
create function private.set_titles(target uuid, titles jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
     set officer   = nullif(trim(titles ->> 'officer'), ''),
         care_role = nullif(trim(titles ->> 'careRole'), ''),
         care_dept = nullif(trim(titles ->> 'careDept'), '')
   where id = target;
  if not found then
    raise exception '회원을 찾을 수 없어요.' using hint = 'USER_NOT_FOUND';
  end if;
exception when check_violation then
  raise exception '직분을 다시 확인해 주세요.' using hint = 'INVALID_INPUT';
end $$;

-- users = [{"name": "김철수", "password": "1234", "titles": {"officer": "총무"}}, ...]. titles 는 생략 가능.
create or replace function public.admin_create_users(users jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  u   jsonb;
  uid uuid;
  n   int := 0;
begin
  perform private.require_admin();
  if jsonb_typeof(users) is distinct from 'array' or jsonb_array_length(users) not between 1 and 100 then
    raise exception '한 번에 1~100명까지 등록할 수 있어요.' using hint = 'INVALID_INPUT';
  end if;
  for u in select * from jsonb_array_elements(users) loop
    perform private.check_initial_password(u ->> 'password');
    uid := private.create_user(u ->> 'name', u ->> 'password', 'MEMBER');
    if jsonb_typeof(u -> 'titles') = 'object' then
      perform private.set_titles(uid, u -> 'titles');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.admin_set_titles(user_id uuid, titles jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform private.set_titles(user_id, coalesce(titles, '{}'));
end $$;

create or replace function public.admin_list_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id, 'name', p.name, 'cohort', p.cohort,
             'role', p.role, 'permissions', p.permissions,
             'titles', jsonb_build_object('officer', p.officer, 'careRole', p.care_role, 'careDept', p.care_dept),
             'mustChangePassword', p.must_change_password, 'createdDate', p.created_at,
             'locked', coalesce(u.banned_until > now(), false))
           order by p.created_at, p.name)
      from public.profiles p join auth.users u on u.id = p.id), '[]'::jsonb);
end $$;

revoke execute on function private.set_titles(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.admin_set_titles(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_set_titles(uuid, jsonb) to authenticated;
