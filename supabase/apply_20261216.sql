-- 2026-12-16 SQL 22개(리빙박스, 회원관리, 기도제목, 생일, 부 배정, 기도제목 권한, 회비, 회비 통장 보호, 감사예물, 회비 열람 제한, 회계 장부, 특별회비, 특별회비 월별 납부, 메뉴별 권한, 로그인 없는 회비 작정, 작정 이름 찾기)를 합친 파일. Supabase SQL Editor 에 전체를 붙여 한 번 실행한다.
-- 이미 적용한 단계는 건너뛴다. 중간에 오류가 나면 전부 되돌아간다. supabase/migrations/ 의 파일을 모두 적용한 다음에 실행한다.

begin;

-- ───── 1/22 living_box ─────
do $step$ begin
if to_regclass('public.living_items') is null then
execute $body$
-- 리빙박스: 지금 있는 물품(qty)과 사야 할 수량(buy_qty)을 한 줄에 둔다. 사면 buy_qty 가 qty 로 넘어간다.
-- 보기는 회원 모두, 쓰기는 리빙박스(LIVING_BOX) 권한과 관리자만(RLS).

create table public.living_items (
  id          bigint generated always as identity primary key,
  name        text not null unique check (name = trim(name) and char_length(name) between 1 and 40),
  unit        text not null default '개' check (unit = trim(unit) and char_length(unit) between 1 and 10),
  qty         int  not null default 0 check (qty between 0 and 9999),
  buy_qty     int  not null default 0 check (buy_qty between 0 and 9999), -- 0 이면 살 필요 없음
  note        text not null default '' check (char_length(note) <= 200),
  -- 회원은 남의 프로필을 못 읽으므로 이름을 같이 남긴다(트리거가 채운다).
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);

create function private.before_living_item_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce((select p.name from public.profiles p where p.id = auth.uid()), '관리자');
  return new;
end $$;

create trigger before_living_item_write before insert or update on public.living_items
  for each row execute function private.before_living_item_write();

alter table public.living_items enable row level security;
create policy living_items_select on public.living_items for select to authenticated using ((select private.is_active()));
create policy living_items_insert on public.living_items for insert to authenticated with check ((select private.can('LIVING_BOX')));
create policy living_items_update on public.living_items for update to authenticated
  using ((select private.can('LIVING_BOX'))) with check ((select private.can('LIVING_BOX')));
create policy living_items_delete on public.living_items for delete to authenticated using ((select private.can('LIVING_BOX')));

revoke all on public.living_items from anon, authenticated;
grant select, delete, insert (name, unit, qty, buy_qty, note), update (name, unit, qty, buy_qty, note)
  on public.living_items to authenticated;

-- 수량은 "지금 값에서 더하고 빼기"로만 바꿔야 두 사람이 동시에 눌러도 어긋나지 않는다.
-- 부른 사람 권한으로 돌아 위의 RLS 를 그대로 거친다.
create function public.living_adjust(p_id bigint, p_delta int) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.living_items set qty = greatest(0, least(9999, qty + p_delta)) where id = p_id;
  if not found then
    raise exception '물품을 바꾸지 못했어요. 이미 지워졌거나 권한이 없어요.' using hint = 'ITEM_NOT_FOUND';
  end if;
end $$;

-- 샀어요. 두 번 눌러도 한 번만 더해지게 buy_qty > 0 인 것만 바꾼다.
create function public.living_bought(p_id bigint) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.living_items set qty = least(9999, qty + buy_qty), buy_qty = 0 where id = p_id and buy_qty > 0;
  if not found then
    raise exception '이미 산 것으로 표시했거나 권한이 없어요.' using hint = 'ITEM_NOT_FOUND';
  end if;
end $$;

revoke execute on function public.living_adjust(bigint, int), public.living_bought(bigint) from public, anon;
grant execute on function public.living_adjust(bigint, int), public.living_bought(bigint) to authenticated;
$body$;
end if;
end $step$;

-- ───── 2/22 living_box_no_qty ─────
do $step$ begin
if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'living_items' and column_name = 'need_buy') then
execute $body$
-- 리빙박스: 수량을 관리하지 않는다. 물품은 "지금 있는 것"(need_buy = false)과 "사야 할 것"(true) 중 하나다.

alter table public.living_items add column need_buy boolean not null default false;
update public.living_items set need_buy = true where buy_qty > 0 or qty = 0;

drop function public.living_adjust(bigint, int);
drop function public.living_bought(bigint);
alter table public.living_items drop column qty, drop column buy_qty, drop column unit;

grant insert (need_buy), update (need_buy) on public.living_items to authenticated;
$body$;
end if;
end $step$;

-- ───── 3/22 living_box_view ─────
do $step$ begin
if true then
execute $body$
-- 리빙박스는 보기도 리빙박스(LIVING_BOX) 권한과 관리자만. 화면에서도 메뉴를 숨긴다.

alter policy living_items_select on public.living_items using ((select private.can('LIVING_BOX')));
$body$;
end if;
end $step$;

-- ───── 4/22 members ─────
do $step$ begin
if to_regclass('public.members') is null then
execute $body$
-- 회원관리: 연락처·주소·생일·비고와 기도제목. 개인정보라 보기와 쓰기 모두 회장과 1·2·3부 부장만(RLS).
-- 체크하는 기능 권한(private.can)이 아니라 직분으로 정한다. 관리자 계정도 이 직분이 없으면 못 본다.
-- 계정이 없는 회원도 넣을 수 있다. 계정이 있으면(profile_id) 이름·부·직분은 profiles 를 따라간다.

create function private.can_members() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password
                    and (officer = '회장' or (care_role = '부장' and care_dept in ('1부', '2부', '3부'))))
$$;
revoke execute on function private.can_members() from public, anon;
grant execute on function private.can_members() to authenticated;

create table public.members (
  id          bigint generated always as identity primary key,
  profile_id  uuid unique references public.profiles (id) on delete set null,
  name        text not null check (name ~ '^[가-힣a-zA-Z0-9]{2,20}$'),
  dept        text check (dept in ('1부', '2부', '3부')),
  position    text not null default '' check (char_length(position) <= 40),
  birthday    date check (birthday >= '1900-01-01'),
  phone       text not null default '' check (char_length(phone) <= 30),
  address     text not null default '' check (char_length(address) <= 300),
  note        text not null default '' check (char_length(note) <= 300),
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);
create unique index members_name_key on public.members (lower(name));

create table public.member_prayers (
  id          bigint generated always as identity primary key,
  member_id   bigint not null references public.members (id) on delete cascade,
  content     text not null check (char_length(trim(content)) between 1 and 600),
  created_at  timestamptz not null default now()
);
create index member_prayers_member on public.member_prayers (member_id);

create function private.before_member_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.name := private.clean_name(new.name);
  -- 화면에서 직접 고칠 때, 계정이 있는 회원의 이름·부·직분은 관리 화면에서만 바꾼다(아래 동기화는 depth 2).
  if tg_op = 'UPDATE' and pg_trigger_depth() = 1 and old.profile_id is not null and auth.uid() is not null then
    new.name := old.name;
    new.dept := old.dept;
    new.position := old.position;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce((select p.name from public.profiles p where p.id = auth.uid()), '관리자');
  return new;
end $$;
create trigger before_member_write before insert or update on public.members
  for each row execute function private.before_member_write();

-- 계정을 등록하거나 직분을 바꾸면 명단에도 반영한다. 같은 이름이 이미 있으면 그 줄에 연결한다.
create function private.sync_member(p public.profiles) returns void
language sql security definer set search_path = '' as $$
  insert into public.members (profile_id, name, dept, position)
  values (p.id, p.name, p.care_dept, concat_ws(', ', p.officer, p.care_role))
  on conflict (lower(name)) do update
    set profile_id = excluded.profile_id, dept = excluded.dept, position = excluded.position
$$;

create function private.after_profile_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'MEMBER' then
    perform private.sync_member(new);
  end if;
  return null;
end $$;
create trigger after_profile_write after insert or update of officer, care_role, care_dept on public.profiles
  for each row execute function private.after_profile_write();

-- 지금 있는 계정을 명단에 넣는다.
select private.sync_member(p) from public.profiles p where p.role = 'MEMBER';

revoke execute on function private.before_member_write(), private.sync_member(public.profiles), private.after_profile_write()
  from public, anon, authenticated;

alter table public.members enable row level security;
alter table public.member_prayers enable row level security;

create policy members_select on public.members for select to authenticated using ((select private.can_members()));
create policy members_insert on public.members for insert to authenticated with check ((select private.can_members()));
create policy members_update on public.members for update to authenticated
  using ((select private.can_members())) with check ((select private.can_members()));
-- 계정이 있는 회원은 관리 화면에서 계정을 먼저 지워야 명단에서 지울 수 있다.
create policy members_delete on public.members for delete to authenticated
  using (profile_id is null and (select private.can_members()));
create policy member_prayers_all on public.member_prayers for all to authenticated
  using ((select private.can_members())) with check ((select private.can_members()));

revoke all on public.members, public.member_prayers from anon, authenticated;
grant select, delete, insert (name, dept, position, birthday, phone, address, note),
  update (name, dept, position, birthday, phone, address, note) on public.members to authenticated;
grant select, delete, insert (member_id, content), update (content) on public.member_prayers to authenticated;
$body$;
end if;
end $step$;

-- ───── 5/22 members_admin ─────
do $step$ begin
if true then
execute $body$
-- 회원관리를 관리자 계정도 쓴다: 관리자, 회장, 1·2·3부 부장.

create or replace function private.can_members() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password
                    and (role = 'ADMIN' or officer = '회장'
                         or (care_role = '부장' and care_dept in ('1부', '2부', '3부'))))
$$;
$body$;
end if;
end $step$;

-- ───── 6/22 members_prayer ─────
do $step$ begin
if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'members' and column_name = 'prayer') then
execute $body$
-- 기도제목을 따로 여러 건 두지 않고 회원마다 한 칸(members.prayer)에 적는다. 이미 적은 것은 줄을 바꿔 이어 옮긴다.

alter table public.members add column prayer text not null default '' check (char_length(prayer) <= 5000);

update public.members m set prayer = p.content
  from (select member_id, string_agg(trim(content), E'\n' order by id) as content
          from public.member_prayers group by member_id) p
 where p.member_id = m.id;

drop table public.member_prayers;

grant insert (prayer), update (prayer) on public.members to authenticated;
$body$;
end if;
end $step$;

-- ───── 7/22 member_birthdays ─────
do $step$ begin
if to_regprocedure('public.member_birthdays()') is null then
execute $body$
-- 주간 공지의 생일자를 회원관리의 생일로 채운다.
-- 공지 쓰기 권한만 있는 사람은 회원 정보를 못 읽으므로 이름과 월/일만 돌려준다(연도·연락처는 안 나간다).

create function public.member_birthdays() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'date', to_char(m.birthday, 'MM-DD')) order by m.name), '[]'::jsonb)
    from public.members m
   where m.birthday is not null and private.can('NOTICE')
$$;

revoke execute on function public.member_birthdays() from public, anon, authenticated;
grant execute on function public.member_birthdays() to authenticated;
$body$;
end if;
end $step$;

-- ───── 8/22 members_birthday_fill ─────
do $step$ begin
if (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'members' and column_name = 'birthday') = 'date' then
execute $body$
-- 회원관리 생일을 명단(rosters)의 생일로 채운다. 명단에는 월/일만 있으므로 연도 없이도 적을 수 있게 바꾼다.
-- birthday: 'MM-DD' 또는 'YYYY-MM-DD'. 이미 적은 생일은 연도까지 그대로 남는다.

alter table public.members drop constraint members_birthday_check;
alter table public.members alter column birthday type text using to_char(birthday, 'YYYY-MM-DD');
alter table public.members add constraint members_birthday_check
  check (birthday ~ '^((19|20)\d\d-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$');

-- 이름이 같은 회원 중 생일이 빈 사람만 채운다.
update public.members m set birthday = b.date
  from (select distinct on (private.clean_name(x ->> 'name')) private.clean_name(x ->> 'name') as name, x ->> 'date' as date
          from public.rosters r, jsonb_array_elements(coalesce(r.data -> 'birthdays', '[]'::jsonb)) x
         where x ->> 'date' ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$') b
 where lower(m.name) = lower(b.name) and m.birthday is null;

create or replace function public.member_birthdays() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'date', right(m.birthday, 5)) order by m.name), '[]'::jsonb)
    from public.members m
   where m.birthday is not null and private.can('NOTICE')
$$;
$body$;
end if;
end $step$;

-- ───── 9/22 members_permission ─────
do $step$ begin
if true then
execute $body$
-- 회원관리·기도제목을 직분(회장, 1·2·3부 부장) 말고도 관리 화면에서 MEMBER 를 체크한 회원에게 열어 준다.

create or replace function private.can_members() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password
                    and (role = 'ADMIN' or officer = '회장' or 'MEMBER' = any (permissions)
                         or (care_role = '부장' and care_dept in ('1부', '2부', '3부'))))
$$;
$body$;
end if;
end $step$;

-- ───── 10/22 members_assign_dept ─────
do $step$ begin
if true then
execute $body$
-- 회원관리에서 부를 배정한다. 계정이 있는 회원은 profiles.care_dept 도 같이 바뀐다.
-- 부장·차장의 부는 관리 화면에서만 바꾼다. 부장의 부는 회원관리 열람 권한(private.can_members)을 정하기 때문이다.

create or replace function private.before_member_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.name := private.clean_name(new.name);
  -- 화면에서 직접 고칠 때, 계정이 있는 회원의 이름·직분은 관리 화면에서만 바꾼다(동기화는 depth 2 이상).
  if tg_op = 'UPDATE' and pg_trigger_depth() = 1 and old.profile_id is not null and auth.uid() is not null then
    new.name := old.name;
    new.position := old.position;
    if new.dept is distinct from old.dept
       and exists (select 1 from public.profiles p where p.id = old.profile_id and (p.care_role is not null or p.role = 'ADMIN')) then
      raise exception '부장·차장의 부는 관리 화면에서 바꿔 주세요.' using hint = 'FORBIDDEN', errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce((select p.name from public.profiles p where p.id = auth.uid()), '관리자');
  return new;
end $$;

create or replace function private.after_member_dept() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- 관리 화면에서 바꿔 동기화로 들어온 것(depth 2 이상)은 되돌려 보내지 않는다.
  if pg_trigger_depth() = 1 and new.profile_id is not null and new.dept is distinct from old.dept then
    update public.profiles set care_dept = new.dept where id = new.profile_id;
  end if;
  return null;
end $$;
revoke execute on function private.after_member_dept() from public, anon, authenticated;

drop trigger if exists after_member_dept on public.members;
create trigger after_member_dept after update of dept on public.members
  for each row execute function private.after_member_dept();
$body$;
end if;
end $step$;

-- ───── 11/22 prayers_permission ─────
do $step$ begin
if to_regprocedure('public.prayer_save(bigint, text)') is null then
execute $body$
-- 회원관리(MEMBER)와 기도제목(PRAYER) 권한을 나눈다. 관리자, 회장, 1·2·3부 부장은 체크 없이 둘 다 쓴다.
-- 기도제목은 members 의 열이라 RLS 로 못 나눈다. 열 권한을 빼고 prayer_list·prayer_save 로만 읽고 쓴다.

alter table public.profiles drop constraint profiles_permissions_check,
  add constraint profiles_permissions_check
      check (permissions <@ array['NOTICE_VIEW', 'NOTICE', 'MEAL', 'ACCOUNTING', 'LIVING_BOX', 'MEMBER', 'PRAYER', 'MEETING']);

-- 지금까지 MEMBER 하나로 둘 다 쓰던 회원은 그대로 쓸 수 있게 한다.
update public.profiles set permissions = array_append(permissions, 'PRAYER')
 where 'MEMBER' = any (permissions) and not 'PRAYER' = any (permissions);

create or replace function public.admin_set_permissions(user_id uuid, new_permissions text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if new_permissions is null
     or not new_permissions <@ array['NOTICE_VIEW', 'NOTICE', 'MEAL', 'ACCOUNTING', 'LIVING_BOX', 'MEMBER', 'PRAYER', 'MEETING'] then
    raise exception '알 수 없는 권한이에요.' using hint = 'INVALID_INPUT';
  end if;
  update public.profiles set permissions = new_permissions where id = user_id and role = 'MEMBER';
  if not found then
    raise exception '회원을 찾을 수 없거나 관리자 계정이에요.' using hint = 'USER_NOT_FOUND';
  end if;
end $$;

create function private.can_prayers() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password
                    and (role = 'ADMIN' or officer = '회장' or 'PRAYER' = any (permissions)
                         or (care_role = '부장' and care_dept in ('1부', '2부', '3부'))))
$$;

-- 이름·부·직분과 기도제목만 준다. 연락처와 생일은 안 나간다.
create function public.prayer_list() returns table (id bigint, name text, dept text, "position" text, prayer text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.name, m.dept, m.position, m.prayer from public.members m
   where private.can_prayers() order by m.name
$$;

create function public.prayer_save(p_id bigint, p_prayer text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_prayers() then
    raise exception '기도제목을 고칠 권한이 없어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  update public.members set prayer = trim(p_prayer) where id = p_id;
  if not found then
    raise exception '이미 지워진 회원이에요.' using hint = 'MEMBER_NOT_FOUND';
  end if;
end $$;

revoke execute on function private.can_prayers(), public.prayer_list(), public.prayer_save(bigint, text) from public, anon, authenticated;
grant execute on function public.prayer_list(), public.prayer_save(bigint, text) to authenticated;

revoke select on public.members from authenticated;
revoke insert (prayer), update (prayer) on public.members from authenticated;
grant select (id, profile_id, name, dept, position, birthday, phone, address, note, updated_by, updated_at) on public.members to authenticated;
$body$;
end if;
end $step$;

-- ───── 12/22 prayers_own ─────
do $step$ begin
if true then
execute $body$
-- 기도제목: 모든 회원이 전부 보고, 자기 것만 고친다. 관리자, 회장, 부장·차장은 전부 고친다.
-- 그래서 PRAYER 체크는 더 쓰지 않는다(목록의 값은 남겨 둔다).

create or replace function private.can_edit_prayers() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password
                    and (role = 'ADMIN' or officer = '회장'
                         or care_role in ('부장', '차장')))
$$;

drop function if exists public.prayer_list(), private.can_prayers();
create function public.prayer_list() returns table (id bigint, name text, dept text, "position" text, prayer text, can_edit boolean)
language sql stable security definer set search_path = '' as $$
  select m.id, m.name, m.dept, m.position, m.prayer, coalesce(m.profile_id = auth.uid(), false) or private.can_edit_prayers()
    from public.members m
   where private.is_active()
   order by m.name
$$;

create or replace function public.prayer_save(p_id bigint, p_prayer text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_edit_prayers()
     and not (private.is_active() and exists (select 1 from public.members where id = p_id and profile_id = auth.uid())) then
    raise exception '자기 기도제목만 고칠 수 있어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  update public.members set prayer = trim(p_prayer) where id = p_id;
  if not found then
    raise exception '이미 지워진 회원이에요.' using hint = 'MEMBER_NOT_FOUND';
  end if;
end $$;

revoke execute on function private.can_edit_prayers(), public.prayer_list(), public.prayer_save(bigint, text) from public, anon, authenticated;
grant execute on function public.prayer_list(), public.prayer_save(bigint, text) to authenticated;
$body$;
end if;
end $step$;

-- ───── 13/22 dues ─────
do $step$ begin
if to_regclass('public.dues_deposits') is null then
execute $body$
-- 회비(기관회비): 회원별 월 작정액, 입금 내역, 연합회 송금 내역, 입금 통장.
-- 회원 모두가 dues_board() 로 본다. 쓰기는 관리자, 회장, 회계·부회계 직분, 회계(ACCOUNTING)를 체크한 회원만(RLS).
-- 회기는 전해 12월 1일부터 그해 11월 30일까지다. 화면의 lib/dues.ts 와 같다.

create function private.can_dues() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or private.can('ACCOUNTING')
      or exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password and officer in ('회계', '부회계'))
$$;

create table public.dues_account (
  id          boolean primary key default true check (id),
  bank        text not null check (char_length(trim(bank)) between 1 and 20),
  number      text not null check (number ~ '^[0-9-]{5,30}$'),
  holder      text not null check (char_length(trim(holder)) between 1 and 20),
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);

create table public.dues_pledges (
  term        int    not null check (term between 2020 and 2100),
  member_id   bigint not null references public.members (id) on delete cascade,
  monthly     int    not null check (monthly between 1 and 100000000),
  updated_by  text not null,
  updated_at  timestamptz not null default now(),
  primary key (term, member_id)
);

-- 회원을 지워도 돈 기록은 남아야 하므로 이름을 같이 적어 둔다(트리거가 채운다).
create table public.dues_deposits (
  id          bigint generated always as identity primary key,
  member_id   bigint references public.members (id) on delete set null,
  name        text not null,
  date        date not null,
  amount      int  not null check (amount between 1 and 100000000),
  note        text not null default '' check (char_length(note) <= 100),
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);
create index dues_deposits_date on public.dues_deposits (date);
create index dues_deposits_member on public.dues_deposits (member_id);

create table public.dues_transfers (
  id          bigint generated always as identity primary key,
  date        date not null,
  amount      int  not null check (amount between 1 and 100000000),
  note        text not null default '' check (char_length(note) <= 100),
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);

create function private.before_dues_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'dues_deposits' then
    if new.member_id is not null then
      new.name := (select m.name from public.members m where m.id = new.member_id);
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce((select p.name from public.profiles p where p.id = auth.uid()), '관리자');
  return new;
end $$;
create trigger before_dues_write before insert or update on public.dues_account for each row execute function private.before_dues_write();
create trigger before_dues_write before insert or update on public.dues_pledges for each row execute function private.before_dues_write();
create trigger before_dues_write before insert or update on public.dues_deposits for each row execute function private.before_dues_write();
create trigger before_dues_write before insert or update on public.dues_transfers for each row execute function private.before_dues_write();

alter table public.dues_account enable row level security;
alter table public.dues_pledges enable row level security;
alter table public.dues_deposits enable row level security;
alter table public.dues_transfers enable row level security;
create policy dues_account_all on public.dues_account for all to authenticated using ((select private.can_dues())) with check ((select private.can_dues()));
create policy dues_pledges_all on public.dues_pledges for all to authenticated using ((select private.can_dues())) with check ((select private.can_dues()));
create policy dues_deposits_all on public.dues_deposits for all to authenticated using ((select private.can_dues())) with check ((select private.can_dues()));
create policy dues_transfers_all on public.dues_transfers for all to authenticated using ((select private.can_dues())) with check ((select private.can_dues()));

revoke all on public.dues_account, public.dues_pledges, public.dues_deposits, public.dues_transfers from anon, authenticated;
grant select, insert (id, bank, number, holder), update (id, bank, number, holder) on public.dues_account to authenticated;
grant select, delete, insert (term, member_id, monthly), update (term, member_id, monthly) on public.dues_pledges to authenticated;
grant select, delete, insert (member_id, date, amount, note), update (member_id, date, amount, note) on public.dues_deposits to authenticated;
grant select, delete, insert (date, amount, note), update (date, amount, note) on public.dues_transfers to authenticated;

-- 한 회기의 회비 화면 전체. 회원 이름·부·직분만 나가고 연락처는 안 나간다. carry 는 지난 회기까지의 통장 잔액.
create function public.dues_board(p_term int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d0 date := make_date(p_term - 1, 12, 1);
  d1 date := make_date(p_term, 12, 1);
begin
  if not private.is_active() then
    raise exception '로그인이 필요합니다.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  return jsonb_build_object(
    'canEdit', private.can_dues(),
    'account', (select jsonb_build_object('bank', a.bank, 'number', a.number, 'holder', a.holder) from public.dues_account a),
    'carry', (select coalesce(sum(amount), 0) from public.dues_deposits where date < d0)
           - (select coalesce(sum(amount), 0) from public.dues_transfers where date < d0),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'dept', m.dept, 'position', m.position, 'monthly', p.monthly) order by m.name), '[]')
                  from public.members m left join public.dues_pledges p on p.member_id = m.id and p.term = p_term),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'memberId', x.member_id, 'name', x.name, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                   from public.dues_deposits x where x.date >= d0 and x.date < d1),
    'transfers', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                    from public.dues_transfers x where x.date >= d0 and x.date < d1));
end $$;

revoke execute on function private.before_dues_write(), public.dues_board(int) from public, anon, authenticated;
revoke execute on function private.can_dues() from public, anon;
grant execute on function private.can_dues(), public.dues_board(int) to authenticated;
$body$;
end if;
end $step$;

-- ───── 14/22 dues_account_guard ─────
do $step$ begin
if to_regprocedure('public.dues_account_number()') is null then
execute $body$
-- 입금 통장 보호. 유출보다 위험한 것은 번호를 몰래 바꿔 회비를 가로채는 것이다.
--  * 테이블은 닫는다. dues_board() 는 뒤 4자리만 주고, 전체 번호는 dues_account_number() 로만 주며 누가 봤는지 남긴다.
--  * 변경은 dues_account_save() 로만. 본인 비밀번호를 다시 확인하고, 15분에 5번 틀리면 막는다.
--  * 기록은 화면에서 못 읽고 못 지운다: select * from private.dues_account_log order by id desc;

drop policy dues_account_all on public.dues_account;
revoke all on public.dues_account from anon, authenticated;

create table private.dues_account_log (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  user_id  uuid,
  name     text not null,
  action   text not null check (action in ('VIEW', 'CHANGE', 'WRONG_PASSWORD')),
  detail   text not null default '' -- 바꾼 경우 이전 → 새 통장(뒤 4자리만)
);
create index dues_account_log_user on private.dues_account_log (user_id, at);
alter table private.dues_account_log enable row level security;
revoke all on private.dues_account_log from public, anon, authenticated;

create function private.log_dues_account(p_action text, p_detail text default '') returns void
language sql security definer set search_path = '' as $$
  insert into private.dues_account_log (user_id, name, action, detail)
  values (auth.uid(), coalesce((select name from public.profiles where id = auth.uid()), '?'), p_action, p_detail)
$$;

create function public.dues_account_number() returns text
language plpgsql security definer set search_path = '' as $$
declare
  n text;
begin
  if not private.is_active() then
    raise exception '로그인이 필요합니다.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  select number into n from public.dues_account;
  if n is null then
    raise exception '아직 등록한 통장이 없어요.' using hint = 'DUES_ACCOUNT_NOT_FOUND';
  end if;
  perform private.log_dues_account('VIEW');
  return n;
end $$;

-- 비밀번호가 틀리면 예외 대신 false 를 준다. 예외를 내면 틀린 기록까지 되돌아가 횟수를 못 센다.
create function public.dues_account_save(p_bank text, p_number text, p_holder text, p_password text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid    uuid := auth.uid();
  hash   text;
  before text;
begin
  if not private.can_dues() then
    raise exception '권한이 없어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  -- 로그아웃시킨 기기에 남은 액세스 토큰(최대 1시간)으로는 못 바꾼다.
  if not exists (select 1 from auth.sessions s
                  where s.user_id = uid and s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid) then
    raise exception '로그인이 만료됐어요. 다시 로그인해 주세요.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('dues_account:' || uid, 0)); -- 동시에 여러 번 찍어 횟수를 피하지 못하게
  if (select count(*) from private.dues_account_log
       where user_id = uid and action = 'WRONG_PASSWORD' and at > now() - interval '15 minutes') >= 5 then
    raise exception '비밀번호를 여러 번 틀렸어요. 15분 뒤에 다시 시도해 주세요.' using hint = 'TOO_MANY_REQUESTS';
  end if;
  select u.encrypted_password into hash from auth.users u where u.id = uid;
  if hash is null or extensions.crypt(coalesce(p_password, ''), hash) is distinct from hash then
    perform private.log_dues_account('WRONG_PASSWORD');
    return false;
  end if;

  select a.bank || ' ' || right(a.number, 4) || ' ' || a.holder into before from public.dues_account a;
  insert into public.dues_account (id, bank, number, holder) values (true, trim(p_bank), trim(p_number), trim(p_holder))
  on conflict (id) do update set bank = excluded.bank, number = excluded.number, holder = excluded.holder;
  perform private.log_dues_account('CHANGE',
    coalesce(before, '없음') || ' → ' || trim(p_bank) || ' ' || right(trim(p_number), 4) || ' ' || trim(p_holder));
  return true;
end $$;

create or replace function public.dues_board(p_term int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d0 date := make_date(p_term - 1, 12, 1);
  d1 date := make_date(p_term, 12, 1);
begin
  if not private.is_active() then
    raise exception '로그인이 필요합니다.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  return jsonb_build_object(
    'canEdit', private.can_dues(),
    'account', (select jsonb_build_object('bank', a.bank, 'holder', a.holder,
                  'masked', regexp_replace(a.number, '[0-9](?=([^0-9]*[0-9]){4})', '*', 'g'),
                  'updatedBy', a.updated_by, 'updatedAt', a.updated_at) from public.dues_account a),
    'carry', (select coalesce(sum(amount), 0) from public.dues_deposits where date < d0)
           - (select coalesce(sum(amount), 0) from public.dues_transfers where date < d0),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'dept', m.dept, 'position', m.position, 'monthly', p.monthly) order by m.name), '[]')
                  from public.members m left join public.dues_pledges p on p.member_id = m.id and p.term = p_term),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'memberId', x.member_id, 'name', x.name, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                   from public.dues_deposits x where x.date >= d0 and x.date < d1),
    'transfers', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                    from public.dues_transfers x where x.date >= d0 and x.date < d1));
end $$;

revoke execute on function private.log_dues_account(text, text), public.dues_account_number(), public.dues_account_save(text, text, text, text) from public, anon, authenticated;
grant execute on function public.dues_account_number(), public.dues_account_save(text, text, text, text) to authenticated;
$body$;
end if;
end $step$;

-- ───── 15/22 dues_thanks_offering ─────
do $step$ begin
if not exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'dues_deposits' and column_name = 'kind') then
execute $body$
-- 입금 종류: 회비(DUES), 상반기 감사예물(FIRST_HALF), 하반기 감사예물(SECOND_HALF). 이미 적은 입금은 모두 회비다.
alter table public.dues_deposits add column kind text not null default 'DUES' check (kind in ('DUES', 'FIRST_HALF', 'SECOND_HALF'));
grant insert (kind), update (kind) on public.dues_deposits to authenticated;
$body$;
end if;
end $step$;

-- ───── 16/22 dues_board_private ─────
do $step$ begin
if true then
execute $body$
-- 전체 회비는 쓰기 권한이 있는 사람(private.can_dues())만 본다. 나머지 회원에게는 홈의 '내 기관회비'에 쓸 본인 작정과 입금만 준다.
create or replace function public.dues_board(p_term int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d0 date := make_date(p_term - 1, 12, 1);
  d1 date := make_date(p_term, 12, 1);
  every boolean := private.can_dues();
  mine bigint := (select id from public.members where profile_id = auth.uid());
begin
  if not private.is_active() then
    raise exception '로그인이 필요합니다.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  return jsonb_build_object(
    'canEdit', every,
    'account', (select jsonb_build_object('bank', a.bank, 'holder', a.holder,
                  'masked', regexp_replace(a.number, '[0-9](?=([^0-9]*[0-9]){4})', '*', 'g'),
                  'updatedBy', a.updated_by, 'updatedAt', a.updated_at) from public.dues_account a),
    'carry', case when every then (select coalesce(sum(amount), 0) from public.dues_deposits where date < d0)
           - (select coalesce(sum(amount), 0) from public.dues_transfers where date < d0) else 0 end,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'dept', m.dept, 'position', m.position, 'monthly', p.monthly) order by m.name), '[]')
                  from public.members m left join public.dues_pledges p on p.member_id = m.id and p.term = p_term
                 where every or m.id = mine),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'memberId', x.member_id, 'name', x.name, 'kind', x.kind, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                   from public.dues_deposits x where x.date >= d0 and x.date < d1 and (every or x.member_id = mine)),
    'transfers', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                    from public.dues_transfers x where x.date >= d0 and x.date < d1 and every));
end $$;
$body$;
end if;
end $step$;

-- ───── 17/22 dues_ledger ─────
do $step$ begin
if to_regclass('public.dues_ledger') is null then
execute $body$
-- 회계 장부: 달마다 수입·지출. 보기와 쓰기 모두 private.can_dues() 만(RLS). 입금(dues_deposits)과 이어지지 않는다.
create table public.dues_ledger (
  id          bigint generated always as identity primary key,
  date        date not null,
  content     text not null check (char_length(trim(content)) between 1 and 60),
  flow        text not null check (flow in ('income', 'expense')),
  amount      int  not null check (amount between 1 and 999999999),
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);
create index dues_ledger_date on public.dues_ledger (date, id);

-- 직접 적은 전년이월. 없는 회기는 지난 회기에서 이어 온다.
create table public.dues_ledger_openings (
  term        int not null primary key check (term between 2020 and 2100),
  amount      int not null check (amount between 0 and 999999999),
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);

create trigger before_dues_write before insert or update on public.dues_ledger for each row execute function private.before_dues_write();
create trigger before_dues_write before insert or update on public.dues_ledger_openings for each row execute function private.before_dues_write();

alter table public.dues_ledger enable row level security;
alter table public.dues_ledger_openings enable row level security;
create policy dues_ledger_all on public.dues_ledger for all to authenticated using ((select private.can_dues())) with check ((select private.can_dues()));
create policy dues_ledger_openings_all on public.dues_ledger_openings for all to authenticated using ((select private.can_dues())) with check ((select private.can_dues()));
revoke all on public.dues_ledger, public.dues_ledger_openings from anon, authenticated;
grant select, delete, insert (date, content, flow, amount), update (date, content, flow, amount) on public.dues_ledger to authenticated;
grant select, delete, insert (term, amount), update (term, amount) on public.dues_ledger_openings to authenticated;

-- 한 회기의 장부. opening 은 그 회기(없으면 가장 가까운 지난 회기)에 적은 이월금에 그 뒤 12월 1일 전까지의 수입·지출을 더한 금액.
create function public.dues_ledger_board(p_term int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d0     date := make_date(p_term - 1, 12, 1);
  d1     date := make_date(p_term, 12, 1);
  base   public.dues_ledger_openings;
begin
  if not private.can_dues() then
    raise exception '권한이 없어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  select * into base from public.dues_ledger_openings where term <= p_term order by term desc limit 1;
  return jsonb_build_object(
    'openingFixed', coalesce(base.term = p_term, false),
    'opening', coalesce(base.amount, 0)
             + (select coalesce(sum(case flow when 'income' then amount else -amount end), 0) from public.dues_ledger
                 where date < d0 and (base.term is null or date >= make_date(base.term - 1, 12, 1))),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'date', date, 'content', content, 'flow', flow, 'amount', amount) order by date, id), '[]')
                  from public.dues_ledger where date >= d0 and date < d1));
end $$;
revoke execute on function public.dues_ledger_board(int) from public, anon, authenticated;
grant execute on function public.dues_ledger_board(int) to authenticated;
$body$;
end if;
end $step$;

-- ───── 18/22 special_dues ─────
do $step$ begin
if to_regclass('public.special_pledges') is null then
execute $body$
-- 특별회비: 회기마다 한 사람의 전체 작정액(pledges), 나눠 낸 입금(deposits), 기관별 사용 내역(expenses).
-- 전체 보기와 쓰기는 private.can_dues() 만. 나머지 회원에게는 special_board() 가 본인 작정과 입금만 준다.
create table public.special_pledges (
  term        int    not null check (term between 2020 and 2100),
  member_id   bigint not null references public.members (id) on delete cascade,
  amount      int    not null check (amount between 1 and 999999999),
  updated_by  text not null,
  updated_at  timestamptz not null default now(),
  primary key (term, member_id)
);
create table public.special_deposits (
  id          bigint generated always as identity primary key,
  member_id   bigint references public.members (id) on delete set null,
  name        text not null,
  date        date not null,
  amount      int  not null check (amount between 1 and 999999999),
  note        text not null default '' check (char_length(note) <= 100),
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);
create index special_deposits_date on public.special_deposits (date);
create index special_deposits_member on public.special_deposits (member_id);
create table public.special_expenses (
  id          bigint generated always as identity primary key,
  place       text not null check (char_length(trim(place)) between 1 and 40), -- 사용한 기관
  date        date not null,
  amount      int  not null check (amount between 1 and 999999999),
  note        text not null default '' check (char_length(note) <= 100),
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);
create index special_expenses_date on public.special_expenses (date);
create table public.special_account (
  id          boolean primary key default true check (id),
  bank        text not null check (char_length(trim(bank)) between 1 and 20),
  number      text not null check (number ~ '^[0-9-]{5,30}$'),
  holder      text not null check (char_length(trim(holder)) between 1 and 20),
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);

create or replace function private.before_dues_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name in ('dues_deposits', 'special_deposits') then
    if new.member_id is not null then
      new.name := (select m.name from public.members m where m.id = new.member_id);
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce((select p.name from public.profiles p where p.id = auth.uid()), '관리자');
  return new;
end $$;
create trigger before_dues_write before insert or update on public.special_pledges for each row execute function private.before_dues_write();
create trigger before_dues_write before insert or update on public.special_deposits for each row execute function private.before_dues_write();
create trigger before_dues_write before insert or update on public.special_expenses for each row execute function private.before_dues_write();
create trigger before_dues_write before insert or update on public.special_account for each row execute function private.before_dues_write();

alter table public.special_pledges enable row level security;
alter table public.special_deposits enable row level security;
alter table public.special_expenses enable row level security;
alter table public.special_account enable row level security; -- 정책이 없다 → 아래 함수로만
create policy special_pledges_all on public.special_pledges for all to authenticated using ((select private.can_dues())) with check ((select private.can_dues()));
create policy special_deposits_all on public.special_deposits for all to authenticated using ((select private.can_dues())) with check ((select private.can_dues()));
create policy special_expenses_all on public.special_expenses for all to authenticated using ((select private.can_dues())) with check ((select private.can_dues()));
revoke all on public.special_pledges, public.special_deposits, public.special_expenses, public.special_account from anon, authenticated;
grant select, delete, insert (term, member_id, amount), update (term, member_id, amount) on public.special_pledges to authenticated;
grant select, delete, insert (member_id, date, amount, note), update (member_id, date, amount, note) on public.special_deposits to authenticated;
grant select, delete, insert (place, date, amount, note), update (place, date, amount, note) on public.special_expenses to authenticated;

-- 통장 기록은 기관회비와 같은 표에 남긴다. 비밀번호를 틀린 횟수도 두 통장을 합쳐 센다.
alter table private.dues_account_log add column fund text not null default 'DUES' check (fund in ('DUES', 'SPECIAL'));

create function private.log_special_account(p_action text, p_detail text default '') returns void
language sql security definer set search_path = '' as $$
  insert into private.dues_account_log (user_id, name, action, detail, fund)
  values (auth.uid(), coalesce((select name from public.profiles where id = auth.uid()), '?'), p_action, p_detail, 'SPECIAL')
$$;

create function public.special_account_number() returns text
language plpgsql security definer set search_path = '' as $$
declare
  n text;
begin
  if not private.can_dues() then
    raise exception '권한이 없어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  select number into n from public.special_account;
  if n is null then
    raise exception '아직 등록한 통장이 없어요.' using hint = 'DUES_ACCOUNT_NOT_FOUND';
  end if;
  perform private.log_special_account('VIEW');
  return n;
end $$;

-- dues_account_save() 와 같은 절차. 비밀번호가 틀리면 기록이 남도록 예외 대신 false 를 준다.
create function public.special_account_save(p_bank text, p_number text, p_holder text, p_password text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid    uuid := auth.uid();
  hash   text;
  before text;
begin
  if not private.can_dues() then
    raise exception '권한이 없어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  -- 로그아웃시킨 기기에 남은 액세스 토큰(최대 1시간)으로는 못 바꾼다.
  if not exists (select 1 from auth.sessions s
                  where s.user_id = uid and s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid) then
    raise exception '로그인이 만료됐어요. 다시 로그인해 주세요.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('dues_account:' || uid, 0)); -- 기관회비 통장과 같은 잠금
  if (select count(*) from private.dues_account_log
       where user_id = uid and action = 'WRONG_PASSWORD' and at > now() - interval '15 minutes') >= 5 then
    raise exception '비밀번호를 여러 번 틀렸어요. 15분 뒤에 다시 시도해 주세요.' using hint = 'TOO_MANY_REQUESTS';
  end if;
  select u.encrypted_password into hash from auth.users u where u.id = uid;
  if hash is null or extensions.crypt(coalesce(p_password, ''), hash) is distinct from hash then
    perform private.log_special_account('WRONG_PASSWORD');
    return false;
  end if;

  select a.bank || ' ' || right(a.number, 4) || ' ' || a.holder into before from public.special_account a;
  insert into public.special_account (id, bank, number, holder) values (true, trim(p_bank), trim(p_number), trim(p_holder))
  on conflict (id) do update set bank = excluded.bank, number = excluded.number, holder = excluded.holder;
  perform private.log_special_account('CHANGE',
    coalesce(before, '없음') || ' → ' || trim(p_bank) || ' ' || right(trim(p_number), 4) || ' ' || trim(p_holder));
  return true;
end $$;

create function public.special_board(p_term int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d0    date := make_date(p_term - 1, 12, 1);
  d1    date := make_date(p_term, 12, 1);
  every boolean := private.can_dues();
  mine  bigint := (select id from public.members where profile_id = auth.uid());
begin
  if not private.is_active() then
    raise exception '로그인이 필요합니다.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  return jsonb_build_object(
    'canEdit', every,
    'account', (select jsonb_build_object('bank', a.bank, 'holder', a.holder,
                  'masked', regexp_replace(a.number, '[0-9](?=([^0-9]*[0-9]){4})', '*', 'g')) from public.special_account a where every),
    'carry', case when every then (select coalesce(sum(amount), 0) from public.special_deposits where date < d0)
           - (select coalesce(sum(amount), 0) from public.special_expenses where date < d0) else 0 end,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'pledge', p.amount) order by m.name), '[]')
                  from public.members m left join public.special_pledges p on p.member_id = m.id and p.term = p_term
                 where every or m.id = mine),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'memberId', x.member_id, 'name', x.name, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                   from public.special_deposits x where x.date >= d0 and x.date < d1 and (every or x.member_id = mine)),
    'expenses', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'place', x.place, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                   from public.special_expenses x where x.date >= d0 and x.date < d1 and every));
end $$;

revoke execute on function private.log_special_account(text, text), public.special_account_number(), public.special_account_save(text, text, text, text), public.special_board(int) from public, anon, authenticated;
grant execute on function public.special_account_number(), public.special_account_save(text, text, text, text), public.special_board(int) to authenticated;
$body$;
end if;
end $step$;

-- ───── 19/22 special_monthly ─────
do $step$ begin
if not exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'special_deposits' and column_name = 'kind') then
execute $body$
-- 작정은 기관회비처럼 월 작정액이다. 입금은 특별회비(SPECIAL)와 다른 용도(OTHER, 용도는 note)로 나눈다.
-- 회원이 아닌 사람의 입금은 member_id 없이 이름만 적는다.
alter table public.special_pledges rename column amount to monthly;
alter table public.special_deposits add column kind text not null default 'SPECIAL' check (kind in ('SPECIAL', 'OTHER'));
alter table public.special_deposits add check (char_length(trim(name)) between 1 and 40);
grant insert (name, kind), update (name, kind) on public.special_deposits to authenticated;
-- 기관회비 입금도 회원이 아닌 사람은 이름만 적는다.
alter table public.dues_deposits add check (char_length(trim(name)) between 1 and 40);
grant insert (name), update (name) on public.dues_deposits to authenticated;

create or replace function public.special_board(p_term int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d0    date := make_date(p_term - 1, 12, 1);
  d1    date := make_date(p_term, 12, 1);
  every boolean := private.can_dues();
  mine  bigint := (select id from public.members where profile_id = auth.uid());
begin
  if not private.is_active() then
    raise exception '로그인이 필요합니다.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  return jsonb_build_object(
    'canEdit', every,
    'account', (select jsonb_build_object('bank', a.bank, 'holder', a.holder,
                  'masked', regexp_replace(a.number, '[0-9](?=([^0-9]*[0-9]){4})', '*', 'g')) from public.special_account a where every),
    'carry', case when every then (select coalesce(sum(amount), 0) from public.special_deposits where date < d0)
           - (select coalesce(sum(amount), 0) from public.special_expenses where date < d0) else 0 end,
    'members', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'monthly', p.monthly) order by m.name), '[]')
                  from public.members m left join public.special_pledges p on p.member_id = m.id and p.term = p_term
                 where every or m.id = mine),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'memberId', x.member_id, 'name', x.name, 'kind', x.kind, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                   from public.special_deposits x where x.date >= d0 and x.date < d1 and (every or x.member_id = mine)),
    'expenses', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'place', x.place, 'date', x.date, 'amount', x.amount, 'note', x.note) order by x.date desc, x.id desc), '[]')
                   from public.special_expenses x where x.date >= d0 and x.date < d1 and every));
end $$;
$body$;
end if;
end $step$;

-- ───── 20/22 menu_permissions ─────
do $step$ begin
if true then
execute $body$
-- 권한을 메뉴별 체크로만 정한다. 직분(회계, 부장, 식조장 등)만으로 열리는 메뉴는 없다.
-- 예외는 둘: 관리자 계정은 모두 쓰고(private.can), 관리 메뉴는 관리자와 회장만 쓴다(private.is_admin).
--   공지 NOTICE_VIEW < NOTICE          식조 MEAL_VIEW(우리 조 보기) < MEAL_TEAM(우리 조 관리) < MEAL(모든 조 관리)
--   리빙박스 LIVING_BOX                회원관리 MEMBER            기도제목 PRAYER(모두 수정. 보기와 자기 것 수정은 누구나)
--   기관회비·회계 장부 DUES_VIEW < DUES   특별회비 SPECIAL_VIEW < SPECIAL
-- 위 권한이 있으면 아래 것도 된다. ACCOUNTING, MEETING 은 더 쓰지 않고 예전 값만 남는다.

-- 처음 한 번만: 지금까지 직분으로 쓰던 사람이 그대로 쓰도록 체크를 켜 준다.
do $seed$
begin
  if exists (select 1 from pg_constraint where conname = 'profiles_permissions_check' and pg_get_constraintdef(oid) like '%DUES_VIEW%') then
    return;
  end if;
  alter table public.profiles drop constraint profiles_permissions_check,
    add constraint profiles_permissions_check
        check (permissions <@ array['NOTICE_VIEW', 'NOTICE', 'MEAL_VIEW', 'MEAL_TEAM', 'MEAL', 'LIVING_BOX', 'MEMBER', 'PRAYER',
                                    'DUES_VIEW', 'DUES', 'SPECIAL_VIEW', 'SPECIAL', 'ACCOUNTING', 'MEETING']);
  update public.profiles p set permissions = array(
    -- PRAYER 는 한동안 쓰지 않아 뜻이 없는 값이 남아 있다. 지우고 부장·차장·회장에게만 새로 준다.
    select x from unnest(p.permissions) x where x <> 'PRAYER'
    union select unnest(array['MEMBER', 'PRAYER', 'DUES_VIEW', 'DUES', 'SPECIAL_VIEW', 'SPECIAL']) where p.officer = '회장'
    union select unnest(array['DUES_VIEW', 'DUES', 'SPECIAL_VIEW', 'SPECIAL']) where p.officer in ('회계', '부회계') or 'ACCOUNTING' = any (p.permissions)
    union select 'MEMBER' where p.care_role = '부장' and p.care_dept in ('1부', '2부', '3부')
    union select 'PRAYER' where p.care_role in ('부장', '차장')
    union select 'NOTICE_VIEW' where 'NOTICE' = any (p.permissions)
    union select unnest(array['MEAL_VIEW', 'MEAL_TEAM']) where 'MEAL' = any (p.permissions)
    union select 'MEAL_VIEW' from private.meal_teams() t where p.name = any (t.members)
    union select 'MEAL_TEAM' from private.meal_teams() t where p.name = t.leader and t.leader = any (t.members))
   where p.role = 'MEMBER';
end $seed$;

create or replace function public.admin_set_permissions(user_id uuid, new_permissions text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if new_permissions is null
     or not new_permissions <@ array['NOTICE_VIEW', 'NOTICE', 'MEAL_VIEW', 'MEAL_TEAM', 'MEAL', 'LIVING_BOX', 'MEMBER', 'PRAYER',
                                     'DUES_VIEW', 'DUES', 'SPECIAL_VIEW', 'SPECIAL', 'ACCOUNTING', 'MEETING'] then
    raise exception '알 수 없는 권한이에요.' using hint = 'INVALID_INPUT';
  end if;
  update public.profiles set permissions = new_permissions where id = user_id and role = 'MEMBER';
  if not found then
    raise exception '회원을 찾을 수 없거나 관리자 계정이에요.' using hint = 'USER_NOT_FOUND';
  end if;
end $$;

create or replace function private.can_members() returns boolean
language sql stable security definer set search_path = '' as $$ select private.can('MEMBER') $$;
create or replace function private.can_edit_prayers() returns boolean
language sql stable security definer set search_path = '' as $$ select private.can('PRAYER') $$;
create or replace function private.can_dues() returns boolean
language sql stable security definer set search_path = '' as $$ select private.can('DUES') $$;
create or replace function private.can_view_dues() returns boolean
language sql stable security definer set search_path = '' as $$ select private.can('DUES_VIEW') or private.can('DUES') $$;
create or replace function private.can_special() returns boolean
language sql stable security definer set search_path = '' as $$ select private.can('SPECIAL') $$;
create or replace function private.can_view_special() returns boolean
language sql stable security definer set search_path = '' as $$ select private.can('SPECIAL_VIEW') or private.can('SPECIAL') $$;
revoke execute on function private.can_view_dues(), private.can_special(), private.can_view_special() from public, anon;
grant execute on function private.can_view_dues(), private.can_special(), private.can_view_special() to authenticated;

-- 식조: 식조장 이름표가 아니라 체크로 정한다. 우리 조 보기·관리는 조원일 때만 뜻이 있다.
create or replace function private.meal_role(team_name text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.can('MEAL') then 'MANAGER'
    when not exists (select 1 from private.meal_teams() t where t.team = team_name and private.my_name() = any (t.members)) then null
    when private.can('MEAL_TEAM') then 'LEADER'
    when private.can('MEAL_VIEW') then 'MEMBER'
  end
$$;

create or replace function private.require_meal_leader(team_name text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare r text := private.meal_role(team_name);
begin
  if r is null or r = 'MEMBER' then
    raise exception '이 조를 관리할 권한이 없어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  return r;
end $$;

create or replace function public.meal_set_dish(p_id bigint, p_name text, p_dish text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t   text;
  nm  text := private.clean_name(p_name);
  txt text := trim(coalesce(p_dish, ''));
begin
  select m.team into t from public.meals m where m.id = p_id;
  if t is null or private.meal_role(t) is null
     or not exists (select 1 from private.meal_teams() x
                     where x.team = t and private.my_name() = any (x.members) and nm = any (x.members)) then
    raise exception '같은 조의 반찬만 적을 수 있어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  if txt = '' then
    delete from public.meal_dishes d where d.meal_id = p_id and d.name = nm;
    return;
  end if;
  if char_length(txt) > 200 then
    raise exception '반찬은 200자까지 적을 수 있어요.' using hint = 'INVALID_INPUT';
  end if;
  insert into public.meal_dishes (meal_id, name, dish) values (p_id, nm, txt)
  on conflict (meal_id, name) do update set dish = excluded.dish;
end $$;

-- 계좌번호 전체는 회비 관리 권한이 있어야 본다. 보기 권한에는 가린 번호만 나간다.
create or replace function public.dues_account_number() returns text
language plpgsql security definer set search_path = '' as $$
declare
  n text;
begin
  if not private.can_dues() then
    raise exception '권한이 없어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  select number into n from public.dues_account;
  if n is null then
    raise exception '아직 등록한 통장이 없어요.' using hint = 'DUES_ACCOUNT_NOT_FOUND';
  end if;
  perform private.log_dues_account('VIEW');
  return n;
end $$;

-- 나머지 함수는 권한을 묻는 자리만 바꾼다. 여러 번 실행해도 결과가 같다.
do $patch$
declare
  f record;
begin
  for f in select * from (values
    ('public.meal_board()', 'if not private.is_active() then', 'if not (private.can(''MEAL_VIEW'') or private.can(''MEAL_TEAM'') or private.can(''MEAL'')) then'),
    ('public.meal_board()', '로그인이 필요합니다.'' using hint = ''UNAUTHORIZED''', '권한이 없어요.'' using hint = ''FORBIDDEN'''),
    ('public.dues_board(int)', 'every boolean := private.can_dues()', 'every boolean := private.can_view_dues()'),
    ('public.dues_board(int)', '''canEdit'', every', '''canEdit'', private.can_dues()'),
    ('public.dues_ledger_board(int)', 'private.can_dues()', 'private.can_view_dues()'),
    ('public.special_board(int)', 'every boolean := private.can_dues()', 'every boolean := private.can_view_special()'),
    ('public.special_board(int)', '''canEdit'', every', '''canEdit'', private.can_special()'),
    ('public.special_account_number()', 'private.can_dues()', 'private.can_special()'),
    ('public.special_account_save(text, text, text, text)', 'private.can_dues()', 'private.can_special()')) v(fn, old, new)
  loop
    if strpos(pg_get_functiondef(f.fn::regprocedure), f.new) = 0 then
      if strpos(pg_get_functiondef(f.fn::regprocedure), f.old) = 0 then
        raise exception '% 에서 바꿀 자리를 찾지 못했어요: %', f.fn, f.old;
      end if;
      execute replace(pg_get_functiondef(f.fn::regprocedure), f.old, f.new);
    end if;
  end loop;
end $patch$;

drop policy if exists dues_pledges_view on public.dues_pledges;
drop policy if exists dues_deposits_view on public.dues_deposits;
drop policy if exists dues_transfers_view on public.dues_transfers;
drop policy if exists dues_ledger_view on public.dues_ledger;
drop policy if exists dues_ledger_openings_view on public.dues_ledger_openings;
create policy dues_pledges_view on public.dues_pledges for select to authenticated using ((select private.can_view_dues()));
create policy dues_deposits_view on public.dues_deposits for select to authenticated using ((select private.can_view_dues()));
create policy dues_transfers_view on public.dues_transfers for select to authenticated using ((select private.can_view_dues()));
create policy dues_ledger_view on public.dues_ledger for select to authenticated using ((select private.can_view_dues()));
create policy dues_ledger_openings_view on public.dues_ledger_openings for select to authenticated using ((select private.can_view_dues()));

drop policy if exists special_pledges_view on public.special_pledges;
drop policy if exists special_deposits_view on public.special_deposits;
drop policy if exists special_expenses_view on public.special_expenses;
create policy special_pledges_view on public.special_pledges for select to authenticated using ((select private.can_view_special()));
create policy special_deposits_view on public.special_deposits for select to authenticated using ((select private.can_view_special()));
create policy special_expenses_view on public.special_expenses for select to authenticated using ((select private.can_view_special()));
alter policy special_pledges_all on public.special_pledges using ((select private.can_special())) with check ((select private.can_special()));
alter policy special_deposits_all on public.special_deposits using ((select private.can_special())) with check ((select private.can_special()));
alter policy special_expenses_all on public.special_expenses using ((select private.can_special())) with check ((select private.can_special()));
$body$;
end if;
end $step$;

-- ───── 21/22 public_pledge ─────
do $step$ begin
if true then
execute $body$
-- 회비 작정 화면(/pledge): 로그인하지 않은 사람도 이름과 월 작정액을 보낸다. 로그인 없이(anon) 부를 수 있는 쓰기 함수는 이것뿐이다.
-- 주소를 아는 누구나 부를 수 있으므로 아직 작정이 없는 회원의 이번 작정만 새로 넣는다. 있는 금액은 바꾸지도 알려 주지도 않는다.
create table if not exists private.pledge_log (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  name      text not null,
  term      int  not null,
  dues      int,
  special   int,
  result    text not null
);
create index if not exists pledge_log_at on private.pledge_log (at);
revoke all on private.pledge_log from public, anon, authenticated;

-- 11월부터는 다음 회기 작정을 받는다. 화면의 pledgeTerm()(lib/dues.ts)과 같다.
-- 틀린 이름도 기록해 횟수를 세야 하므로 예외 대신 status 를 준다: OK, NO_NAME, BUSY
create or replace function public.pledge_submit(p_name text, p_dues int, p_special int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  nm       text := left(private.clean_name(p_name), 20);
  t        int  := extract(year from (now() at time zone 'Asia/Seoul') + interval '2 months');
  m        public.members;
  r_dues   text;
  r_special text;
begin
  if nm = '' or coalesce(p_dues, 0) < 0 or coalesce(p_special, 0) < 0 or coalesce(p_dues, 0) + coalesce(p_special, 0) = 0
     or greatest(p_dues, p_special) > 10000000 then
    raise exception '이름과 금액을 확인해 주세요. 한 달 금액은 1,000만원까지예요.' using hint = 'INVALID_INPUT';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pledge_submit', 0)); -- 동시에 보내 횟수를 피하지 못하게
  if (select count(*) from private.pledge_log where at > now() - interval '10 minutes') >= 60 then
    return jsonb_build_object('status', 'BUSY');
  end if;
  select * into m from public.members where lower(name) = lower(nm);
  if not found then
    insert into private.pledge_log (name, term, dues, special, result) values (nm, t, p_dues, p_special, 'NO_NAME');
    return jsonb_build_object('status', 'NO_NAME');
  end if;

  if p_dues > 0 then
    insert into public.dues_pledges (term, member_id, monthly) values (t, m.id, p_dues) on conflict do nothing;
    r_dues := case when found then 'SAVED' else 'EXISTS' end;
  end if;
  if p_special > 0 then
    insert into public.special_pledges (term, member_id, monthly) values (t, m.id, p_special) on conflict do nothing;
    r_special := case when found then 'SAVED' else 'EXISTS' end;
  end if;
  insert into private.pledge_log (name, term, dues, special, result)
  values (m.name, t, p_dues, p_special, concat_ws(' ', 'dues=' || r_dues, 'special=' || r_special));
  return jsonb_build_object('status', 'OK', 'name', m.name, 'term', t, 'dues', r_dues, 'special', r_special);
end $$;
revoke execute on function public.pledge_submit(text, int, int) from public;
grant execute on function public.pledge_submit(text, int, int) to anon, authenticated;
$body$;
end if;
end $step$;

-- ───── 22/22 pledge_names ─────
do $step$ begin
if true then
execute $body$
-- 회비 작정 화면의 이름 찾기. 로그인 없이 부를 수 있으므로 명단을 통째로 주지 않는다: 두 글자부터 찾고 이름만 6명까지 준다.
-- 초성으로도 찾는다(ㄱㅊㅅ → 김철수). 찾는 방법은 화면의 NamePicker 와 같다.
create or replace function private.initials(name text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(string_agg(case when ascii(c) between 44032 and 55203
                    then substr('ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', (ascii(c) - 44032) / 588 + 1, 1) else c end, '' order by o), '')
    from regexp_split_to_table(name, '') with ordinality x(c, o)
$$;
revoke execute on function private.initials(text) from public, anon, authenticated;

create or replace function public.pledge_names(p_query text) returns text[]
language sql stable security definer set search_path = '' as $$
  select array(
    select m.name from public.members m, (select lower(left(private.clean_name(p_query), 20)) as q) x
     where char_length(x.q) >= 2 and (strpos(lower(m.name), x.q) > 0 or strpos(private.initials(m.name), x.q) > 0)
     order by lower(m.name) <> x.q, m.name limit 6)
$$;
revoke execute on function public.pledge_names(text) from public;
grant execute on function public.pledge_names(text) to anon, authenticated;
$body$;
end if;
end $step$;

commit;

-- 확인: 회원 수와 생일이 채워진 수
select count(*) as 회원, count(birthday) as 생일있음 from public.members;
