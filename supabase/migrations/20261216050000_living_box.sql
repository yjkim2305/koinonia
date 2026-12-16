-- 리빙박스: 지금 있는 물품(qty)과 사야 할 수량(buy_qty)을 한 줄에 둔다. 사면 buy_qty 가 qty 로 넘어간다.
-- 보기는 회원 모두, 쓰기는 리빙박스(LIVING_BOX) 권한과 관리자만(RLS).

create table public.living_items (
  id          bigint generated always as identity primary key,
  name        text not null unique check (name = trim(name) and char_length(name) between 1 and 40),
  unit        text not null default '개' check (unit = trim(unit) and char_length(unit) between 1 and 10),
  qty         int  not null default 0 check (qty between 0 and 9999),
  buy_qty     int  not null default 0 check (buy_qty between 0 and 9999), -- 0 이면 살 필요 없음
  note        text not null default '' check (char_length(note) <= 200),
  -- 회원은 남의 프로필을 못 읽으므로 이름을 같이 남긴다(트리거가 채운다).
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);

create function private.before_living_item_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce((select p.name from public.profiles p where p.id = auth.uid()), '관리자');
  return new;
end $$;

create trigger before_living_item_write before insert or update on public.living_items
  for each row execute function private.before_living_item_write();

alter table public.living_items enable row level security;
create policy living_items_select on public.living_items for select to authenticated using ((select private.is_active()));
create policy living_items_insert on public.living_items for insert to authenticated with check ((select private.can('LIVING_BOX')));
create policy living_items_update on public.living_items for update to authenticated
  using ((select private.can('LIVING_BOX'))) with check ((select private.can('LIVING_BOX')));
create policy living_items_delete on public.living_items for delete to authenticated using ((select private.can('LIVING_BOX')));

revoke all on public.living_items from anon, authenticated;
grant select, delete, insert (name, unit, qty, buy_qty, note), update (name, unit, qty, buy_qty, note)
  on public.living_items to authenticated;

-- 수량은 "지금 값에서 더하고 빼기"로만 바꿔야 두 사람이 동시에 눌러도 어긋나지 않는다.
-- 부른 사람 권한으로 돌아 위의 RLS 를 그대로 거친다.
create function public.living_adjust(p_id bigint, p_delta int) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.living_items set qty = greatest(0, least(9999, qty + p_delta)) where id = p_id;
  if not found then
    raise exception '물품을 바꾸지 못했어요. 이미 지워졌거나 권한이 없어요.' using hint = 'ITEM_NOT_FOUND';
  end if;
end $$;

-- 샀어요. 두 번 눌러도 한 번만 더해지게 buy_qty > 0 인 것만 바꾼다.
create function public.living_bought(p_id bigint) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.living_items set qty = least(9999, qty + buy_qty), buy_qty = 0 where id = p_id and buy_qty > 0;
  if not found then
    raise exception '이미 산 것으로 표시했거나 권한이 없어요.' using hint = 'ITEM_NOT_FOUND';
  end if;
end $$;

revoke execute on function public.living_adjust(bigint, int), public.living_bought(bigint) from public, anon;
grant execute on function public.living_adjust(bigint, int), public.living_bought(bigint) to authenticated;
