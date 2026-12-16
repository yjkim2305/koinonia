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
