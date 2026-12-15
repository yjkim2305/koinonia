-- 내 정보: 생일·식조·영혼관리 부.
-- 생일과 식조는 명단(rosters)에서 이름으로 찾는다. 회원 정보에 따로 저장하지 않아 서로 어긋나지 않는다.

-- 부는 1부·2부·3부 중 하나이고, 영혼관리 직분이 없는 회원도 속할 수 있다.
alter table public.profiles
  drop constraint profiles_care_pair,
  drop constraint profiles_care_dept_check,
  add constraint profiles_care_dept_check check (care_dept in ('1부', '2부', '3부'));

-- 로그인한 본인 것만 돌려준다. 명단 전체는 공지 권한이 있어야 볼 수 있다. 명단에 없으면 null.
create function public.my_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'birthday', (select b ->> 'date'
                   from jsonb_array_elements(r.data -> 'birthdays') b
                  where regexp_replace(b ->> 'name', '\s', '', 'g') = p.name limit 1),
    'mealTeam', (select t ->> 'team'
                   from jsonb_array_elements(r.data -> 'mealTeams') t,
                        jsonb_array_elements_text(t -> 'members') m
                  where regexp_replace(m, '\s', '', 'g') = p.name limit 1))
    from public.profiles p cross join public.rosters r
   where p.id = auth.uid() and private.is_active();
$$;

revoke execute on function public.my_info() from public, anon, authenticated;
grant execute on function public.my_info() to authenticated;
