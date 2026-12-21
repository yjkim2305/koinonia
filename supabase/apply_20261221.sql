-- 2026-12-21 성경읽기 현황. 회원마다 성경을 어디까지 읽었는지, 기관읽기표를 따라오는지 본다.
-- supabase/apply_20261216.sql 다음에 Supabase SQL Editor 에 전체를 붙여 한 번 실행한다. 다시 실행해도 된다.
--
--  * 권한 READING_VIEW(성경읽기 현황 보기). 관리 화면의 권한에서 체크한다. 관리자 계정은 모두 본다.
--  * 처음 한 번만 회장, 부장·차장에게 켜 준다. 그다음부터는 체크로만 바뀐다.
--  * 읽음 기록(reading_marks)은 RLS 로 자기 것만 읽는다. 남의 기록은 reading_status() 로만 나간다.
--  * 기관읽기표 계산(날짜별 범위)은 화면(lib/groupReading.ts)이 한다. 여기서는 읽은 장만 준다.

begin;

do $seed$
begin
  if exists (select 1 from pg_constraint where conname = 'profiles_permissions_check' and pg_get_constraintdef(oid) like '%READING_VIEW%') then
    return;
  end if;
  alter table public.profiles drop constraint profiles_permissions_check,
    add constraint profiles_permissions_check
        check (permissions <@ array['NOTICE_VIEW', 'NOTICE', 'MEAL_VIEW', 'MEAL_TEAM', 'MEAL', 'LIVING_BOX', 'MEMBER', 'PRAYER',
                                    'DUES_VIEW', 'DUES', 'SPECIAL_VIEW', 'SPECIAL', 'READING_VIEW', 'ACCOUNTING', 'MEETING']);
  update public.profiles set permissions = array_append(permissions, 'READING_VIEW')
   where role = 'MEMBER' and (officer = '회장' or care_role in ('부장', '차장'));
end $seed$;

create or replace function public.admin_set_permissions(user_id uuid, new_permissions text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if new_permissions is null
     or not new_permissions <@ array['NOTICE_VIEW', 'NOTICE', 'MEAL_VIEW', 'MEAL_TEAM', 'MEAL', 'LIVING_BOX', 'MEMBER', 'PRAYER',
                                     'DUES_VIEW', 'DUES', 'SPECIAL_VIEW', 'SPECIAL', 'READING_VIEW', 'ACCOUNTING', 'MEETING'] then
    raise exception '알 수 없는 권한이에요.' using hint = 'INVALID_INPUT';
  end if;
  update public.profiles set permissions = new_permissions where id = user_id and role = 'MEMBER';
  if not found then
    raise exception '회원을 찾을 수 없거나 관리자 계정이에요.' using hint = 'USER_NOT_FOUND';
  end if;
end $$;

-- 계정이 있는 회원 모두(관리자 계정은 뺀다). 읽은 장은 권 번호 × 1000 + 장(창 1 = 1001, 계 22 = 66022)으로 준다.
-- last_chapter 는 가장 최근에 읽음 표시한 장. 권한이 없으면 빈 목록.
drop function if exists public.reading_status();
create function public.reading_status()
returns table (id uuid, name text, dept text, "position" text, active boolean, chapters int[], last_chapter int, last_read_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.care_dept, concat_ws(', ', p.officer, p.care_role), not p.must_change_password,
         coalesce(array_agg(r.book_id * 1000 + r.chapter order by r.book_id, r.chapter) filter (where r.user_id is not null), '{}'),
         (array_agg(r.book_id * 1000 + r.chapter order by r.read_at desc, r.book_id desc, r.chapter desc) filter (where r.user_id is not null))[1],
         max(r.read_at)
    from public.profiles p
    left join public.reading_marks r on r.user_id = p.id
   where private.can('READING_VIEW') and p.role = 'MEMBER'
   group by p.id
   order by p.name
$$;
revoke execute on function public.reading_status() from public, anon;
grant execute on function public.reading_status() to authenticated;

commit;
