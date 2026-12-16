-- 2026-12-16 SQL 12개(리빙박스, 회원관리, 기도제목, 생일, 부 배정, 기도제목 권한)를 합친 파일. Supabase SQL Editor 에 전체를 붙여 한 번 실행한다.
-- 이미 적용한 단계는 건너뛴다. 중간에 오류가 나면 전부 되돌아간다. supabase/migrations/ 의 파일을 모두 적용한 다음에 실행한다.

begin;

-- ───── 1/12 living_box ─────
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

-- ───── 2/12 living_box_no_qty ─────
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

-- ───── 3/12 living_box_view ─────
do $step$ begin
if true then
execute $body$
-- 리빙박스는 보기도 리빙박스(LIVING_BOX) 권한과 관리자만. 화면에서도 메뉴를 숨긴다.

alter policy living_items_select on public.living_items using ((select private.can('LIVING_BOX')));
$body$;
end if;
end $step$;

-- ───── 4/12 members ─────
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

-- ───── 5/12 members_admin ─────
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

-- ───── 6/12 members_prayer ─────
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

-- ───── 7/12 member_birthdays ─────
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

-- ───── 8/12 members_birthday_fill ─────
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

-- ───── 9/12 members_permission ─────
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

-- ───── 10/12 members_assign_dept ─────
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

-- ───── 11/12 prayers_permission ─────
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

-- ───── 12/12 prayers_own ─────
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

commit;

-- 확인: 회원 수와 생일이 채워진 수
select count(*) as 회원, count(birthday) as 생일있음 from public.members;
