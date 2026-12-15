-- 반찬은 같은 조 조원이면 그 조의 누구 것이든 적고 고친다. 조원이 아니면 관리자라도 적지 못한다.

create or replace function public.meal_set_dish(p_id bigint, p_name text, p_dish text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t   text;
  nm  text := private.clean_name(p_name);
  txt text := trim(coalesce(p_dish, ''));
begin
  select m.team into t from public.meals m where m.id = p_id;
  if t is null or not exists (select 1 from private.meal_teams() x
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
