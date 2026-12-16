-- 리빙박스: 수량을 관리하지 않는다. 물품은 "지금 있는 것"(need_buy = false)과 "사야 할 것"(true) 중 하나다.

alter table public.living_items add column need_buy boolean not null default false;
update public.living_items set need_buy = true where buy_qty > 0 or qty = 0;

drop function public.living_adjust(bigint, int);
drop function public.living_bought(bigint);
alter table public.living_items drop column qty, drop column buy_qty, drop column unit;

grant insert (need_buy), update (need_buy) on public.living_items to authenticated;
