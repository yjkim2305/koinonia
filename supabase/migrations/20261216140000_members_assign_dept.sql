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
