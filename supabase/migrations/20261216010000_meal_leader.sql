-- 식조장: 명단(rosters)의 mealTeams 에 leader(이름)를 둔다. 내 정보에 식조장인지도 돌려준다.

create or replace function public.my_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'birthday', (select b ->> 'date'
                   from jsonb_array_elements(r.data -> 'birthdays') b
                  where regexp_replace(b ->> 'name', '\s', '', 'g') = p.name limit 1),
    'mealTeam', meal.team,
    'mealLeader', coalesce(meal.leader, false))
    from public.profiles p
    cross join public.rosters r
    left join lateral (
      select t ->> 'team' as team, regexp_replace(t ->> 'leader', '\s', '', 'g') = p.name as leader
        from jsonb_array_elements(r.data -> 'mealTeams') t,
             jsonb_array_elements_text(t -> 'members') m
       where regexp_replace(m, '\s', '', 'g') = p.name limit 1) meal on true
   where p.id = auth.uid() and private.is_active();
$$;
