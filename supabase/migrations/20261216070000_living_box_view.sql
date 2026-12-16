-- 리빙박스는 보기도 리빙박스(LIVING_BOX) 권한과 관리자만. 화면에서도 메뉴를 숨긴다.

alter policy living_items_select on public.living_items using ((select private.can('LIVING_BOX')));
