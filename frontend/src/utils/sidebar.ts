/**
 * 좌측 사이드바 접기.
 *
 * 접으면 아이콘만 남는 좁은 레일이 된다 — 메뉴를 통째로 숨기지 않는 이유는
 * 데스크톱에는 하단 탭바(.bottom-nav)가 없어 숨기면 이동 수단이 사라지기 때문이다.
 * 860px 이하에서는 사이드바 자체가 display:none 이고 탭바가 대신하므로 이 값은 무시된다.
 */

const STORAGE_KEY = 'app:sidebar-collapsed';

export function loadSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // 저장 실패해도 이번 세션 적용은 유지된다
  }
}
