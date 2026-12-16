-- 회원관리를 관리자 계정도 쓴다: 관리자, 회장, 1·2·3부 부장.

create or replace function private.can_members() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password
                    and (role = 'ADMIN' or officer = '회장'
                         or (care_role = '부장' and care_dept in ('1부', '2부', '3부'))))
$$;
