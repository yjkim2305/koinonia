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
