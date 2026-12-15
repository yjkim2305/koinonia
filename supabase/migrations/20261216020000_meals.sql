-- 식조: 조원 편성 + 식조 날짜별 반찬.
-- 편성은 명단(rosters.data.mealTeams)을 그대로 고친다. 주간 공지·내 정보와 같은 데이터다.
-- 누가 무엇을 하나:
--   * 식조 권한(MEAL)·관리자: 모든 조의 편성(식조장 지정 포함), 식조 만들기·삭제, 반찬 대신 적기
--   * 식조장: 자기 조만. 식조장을 바꾸는 것은 안 된다.
--   * 조원: 자기 반찬만.
--   * 식조 날짜와 반찬은 그 조(와 식조 권한·관리자)만 본다. 편성은 모든 회원이 본다.
-- 명단 전체(생일 등)를 일반 회원에게 열지 않으려고 테이블은 닫고 함수(RPC)로만 다룬다.

create table public.meals (
  id         bigint generated always as identity primary key,
  team       text not null check (char_length(team) between 1 and 20),
  meal_date  date not null,
  note       text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  unique (team, meal_date)
);

-- 사람은 이름으로 적는다(명단과 같은 기준, 아직 등록 안 된 조원도 식조장이 대신 적을 수 있다).
create table public.meal_dishes (
  meal_id    bigint not null references public.meals (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 20),
  dish       text not null check (char_length(dish) between 1 and 200),
  primary key (meal_id, name)
);

alter table public.meals enable row level security;
alter table public.meal_dishes enable row level security;
revoke all on public.meals, public.meal_dishes from anon, authenticated;

-- ───────────────────────── 도우미 ─────────────────────────

create function private.my_name() returns text
language sql stable security definer set search_path = '' as $$
  select name from public.profiles where id = auth.uid() and not must_change_password
$$;

-- 명단의 조. 이름은 띄어쓰기를 없앤 값.
create function private.meal_teams() returns table (ord bigint, team text, leader text, members text[])
language sql stable security definer set search_path = '' as $$
  select x.ord, t ->> 'team', private.clean_name(t ->> 'leader'),
         array(select private.clean_name(m) from jsonb_array_elements_text(t -> 'members') m)
    from public.rosters r, jsonb_array_elements(r.data -> 'mealTeams') with ordinality x(t, ord)
$$;

-- 이 조에서 나는 무엇인가: MANAGER, LEADER, MEMBER, null
create function private.meal_role(team_name text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.can('MEAL') then 'MANAGER'
    when exists (select 1 from private.meal_teams() t where t.team = team_name
                    and t.leader = private.my_name() and t.leader = any (t.members)) then 'LEADER'
    when exists (select 1 from private.meal_teams() t where t.team = team_name
                    and private.my_name() = any (t.members)) then 'MEMBER'
  end
$$;

create function private.require_meal_leader(team_name text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare r text := private.meal_role(team_name);
begin
  if r is null or r = 'MEMBER' then
    raise exception '이 조의 식조장만 할 수 있어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  return r;
end $$;

-- 아직 조가 없는 사람(등록된 회원 + 생일 명단)
create function private.meal_candidates() returns table (name text)
language sql stable security definer set search_path = '' as $$
  select n from (
    select p.name from public.profiles p
    union
    select private.clean_name(b ->> 'name') from public.rosters r, jsonb_array_elements(r.data -> 'birthdays') b) c(n)
   where n <> '' and not exists (select 1 from private.meal_teams() t where n = any (t.members))
$$;

-- ───────────────────────── 화면용 함수 ─────────────────────────

-- 화면에 필요한 것을 한 번에 준다. 넣을 수 있는 사람 목록은 편성할 수 있는 사람에게만.
create function public.meal_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_active() then
    raise exception '로그인이 필요합니다.' using hint = 'UNAUTHORIZED', errcode = '42501';
  end if;
  return jsonb_build_object(
    'me', private.my_name(),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('team', t.team, 'leader', t.leader, 'members', t.members,
                                                           'role', private.meal_role(t.team)) order by t.ord)
                         from private.meal_teams() t), '[]'),
    'candidates', case when exists (select 1 from private.meal_teams() t where private.meal_role(t.team) in ('MANAGER', 'LEADER'))
                       then coalesce((select jsonb_agg(c.name order by c.name) from private.meal_candidates() c), '[]')
                       else '[]' end,
    'meals', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'team', m.team, 'date', m.meal_date, 'note', m.note,
                                'role', private.meal_role(m.team),
                                'dishes', (select coalesce(jsonb_object_agg(d.name, d.dish), '{}') from public.meal_dishes d where d.meal_id = m.id))
                              order by m.meal_date desc, m.team)
                         from (select * from public.meals x where private.meal_role(x.team) is not null
                                order by x.meal_date desc, x.team limit 20) m), '[]'));
end $$;

create function public.meal_save_team(p_team text, p_members text[], p_leader text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  my_role text;
  cur     record;
  names   text[];
  lead    text := private.clean_name(p_leader);
  bad     text;
begin
  perform 1 from public.rosters where id for update;   -- 두 식조장이 동시에 저장해도 서로 덮어쓰지 않게
  my_role := private.require_meal_leader(p_team);
  select * into cur from private.meal_teams() t where t.team = p_team;
  if not found then
    raise exception '없는 조예요.' using hint = 'INVALID_INPUT';
  end if;

  names := array(select n from (select private.clean_name(x) as n, min(o) as o
                                  from unnest(p_members) with ordinality u(x, o) group by 1) s
                  where n <> '' order by o);
  if cardinality(names) > 30 then
    raise exception '한 조는 30명까지예요.' using hint = 'INVALID_INPUT';
  end if;
  select n into bad from unnest(names) n
   where n <> all (cur.members) and n not in (select c.name from private.meal_candidates() c) limit 1;
  if bad is not null then
    raise exception '% 님은 다른 조에 있거나 등록되지 않은 이름이에요.', bad using hint = 'INVALID_INPUT';
  end if;

  if my_role = 'LEADER' then
    lead := cur.leader;
  end if;
  if lead <> '' and lead <> all (names) then
    raise exception '식조장은 조원이어야 해요.' using hint = 'INVALID_INPUT';
  end if;

  update public.rosters r set data = jsonb_set(r.data, '{mealTeams}', (
    select jsonb_agg(case when t ->> 'team' = p_team
                          then (t - 'leader') || jsonb_build_object('members', names)
                               || case when coalesce(lead, '') = '' then '{}'::jsonb else jsonb_build_object('leader', lead) end
                          else t end order by ord)
      from jsonb_array_elements(r.data -> 'mealTeams') with ordinality x(t, ord)))
   where r.id;
end $$;

-- p_id 가 null 이면 새로 만든다. 만든 뒤에는 조를 바꿀 수 없다.
create function public.meal_save(p_id bigint, p_team text, p_date date, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare t text := p_team;
begin
  if p_id is not null then
    select m.team into t from public.meals m where m.id = p_id;
  end if;
  perform private.require_meal_leader(t);
  if p_id is not null then
    update public.meals set meal_date = p_date, note = trim(coalesce(p_note, '')) where id = p_id;
  elsif exists (select 1 from private.meal_teams() x where x.team = t) then
    insert into public.meals (team, meal_date, note) values (t, p_date, trim(coalesce(p_note, '')));
  else
    raise exception '없는 조예요.' using hint = 'INVALID_INPUT';
  end if;
exception
  when unique_violation then
    raise exception '그 날짜에 이 조의 식조가 이미 있어요.' using hint = 'DUPLICATE_MEAL';
  when check_violation or not_null_violation then
    raise exception '날짜와 안내를 확인해 주세요. 안내는 500자까지예요.' using hint = 'INVALID_INPUT';
end $$;

create function public.meal_delete(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_meal_leader((select m.team from public.meals m where m.id = p_id));
  delete from public.meals where id = p_id;
end $$;

-- 반찬 적기. 빈 글이면 지운다. 조원은 자기 것만, 식조장은 조원 것도 대신 적는다.
create function public.meal_set_dish(p_id bigint, p_name text, p_dish text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t    text;
  nm   text := private.clean_name(p_name);
  txt  text := trim(coalesce(p_dish, ''));
  r    text;
begin
  select m.team into t from public.meals m where m.id = p_id;
  r := private.meal_role(t);
  if t is null or r is null or (r = 'MEMBER' and nm <> private.my_name()) then
    raise exception '자기 조의 자기 반찬만 적을 수 있어요.' using hint = 'FORBIDDEN', errcode = '42501';
  end if;
  if txt = '' then
    delete from public.meal_dishes d where d.meal_id = p_id and d.name = nm;
    return;
  end if;
  if char_length(txt) > 200 then
    raise exception '반찬은 200자까지 적을 수 있어요.' using hint = 'INVALID_INPUT';
  end if;
  if not exists (select 1 from private.meal_teams() x where x.team = t and nm = any (x.members)) then
    raise exception '이 조의 조원이 아니에요.' using hint = 'INVALID_INPUT';
  end if;
  insert into public.meal_dishes (meal_id, name, dish) values (p_id, nm, txt)
  on conflict (meal_id, name) do update set dish = excluded.dish;
end $$;

revoke execute on function private.my_name(), private.meal_teams(), private.meal_role(text),
  private.require_meal_leader(text), private.meal_candidates() from public, anon, authenticated;
revoke execute on function public.meal_board(), public.meal_save_team(text, text[], text),
  public.meal_save(bigint, text, date, text), public.meal_delete(bigint),
  public.meal_set_dish(bigint, text, text) from public, anon, authenticated;
grant execute on function public.meal_board(), public.meal_save_team(text, text[], text),
  public.meal_save(bigint, text, date, text), public.meal_delete(bigint),
  public.meal_set_dish(bigint, text, text) to authenticated;
