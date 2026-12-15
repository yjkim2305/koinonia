-- 공지 권한을 둘로 나눈다: NOTICE_VIEW(보기), NOTICE(쓰기: 일반·주간 공지 생성·수정·삭제, 명단 관리).
-- 쓰기 권한이 있으면 볼 수도 있다. 보기는 기본으로 켜져 있고, 관리자가 회원마다 끌 수 있다.

alter table public.profiles
  drop constraint profiles_permissions_check,
  add constraint profiles_permissions_check
      check (permissions <@ array['NOTICE_VIEW', 'NOTICE', 'MEAL', 'ACCOUNTING', 'LIVING_BOX', 'MEMBER', 'MEETING']),
  alter column permissions set default '{NOTICE_VIEW}';

-- 지금까지 모두 볼 수 있었으므로 기존 회원도 그대로 볼 수 있게 한다.
update public.profiles set permissions = array_append(permissions, 'NOTICE_VIEW')
 where not 'NOTICE_VIEW' = any (permissions);

alter policy notices_select on public.notices
  using ((select private.can('NOTICE_VIEW')) or (select private.can('NOTICE')));

create or replace function public.admin_set_permissions(user_id uuid, new_permissions text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if new_permissions is null
     or not new_permissions <@ array['NOTICE_VIEW', 'NOTICE', 'MEAL', 'ACCOUNTING', 'LIVING_BOX', 'MEMBER', 'MEETING'] then
    raise exception '알 수 없는 권한이에요.' using hint = 'INVALID_INPUT';
  end if;
  update public.profiles set permissions = new_permissions where id = user_id and role = 'MEMBER';
  if not found then
    raise exception '회원을 찾을 수 없거나 관리자 계정이에요.' using hint = 'USER_NOT_FOUND';
  end if;
end $$;
