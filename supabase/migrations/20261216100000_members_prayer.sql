-- 기도제목을 따로 여러 건 두지 않고 회원마다 한 칸(members.prayer)에 적는다. 이미 적은 것은 줄을 바꿔 이어 옮긴다.

alter table public.members add column prayer text not null default '' check (char_length(prayer) <= 5000);

update public.members m set prayer = p.content
  from (select member_id, string_agg(trim(content), E'\n' order by id) as content
          from public.member_prayers group by member_id) p
 where p.member_id = m.id;

drop table public.member_prayers;

grant insert (prayer), update (prayer) on public.members to authenticated;
