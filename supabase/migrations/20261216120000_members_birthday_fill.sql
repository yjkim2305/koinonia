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
