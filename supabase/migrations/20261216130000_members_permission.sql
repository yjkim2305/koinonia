-- 회원관리·기도제목을 직분(회장, 1·2·3부 부장) 말고도 관리 화면에서 MEMBER 를 체크한 회원에게 열어 준다.

create or replace function private.can_members() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and not must_change_password
                    and (role = 'ADMIN' or officer = '회장' or 'MEMBER' = any (permissions)
                         or (care_role = '부장' and care_dept in ('1부', '2부', '3부'))))
$$;
