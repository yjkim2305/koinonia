/**
 * 라이트/다크 테마.
 *
 * 세 가지 상태다 — 'system'(기기 설정을 따름, 기본) · 'light' · 'dark'.
 * 'system' 일 때는 html 에 아무 표시도 남기지 않고 CSS 의 prefers-color-scheme 이 판단한다.
 * 사용자가 고르면 data-theme 가 그걸 이긴다(양방향 모두 — 기기가 다크여도 light 를 고르면 라이트).
 */

const STORAGE_KEY = 'app:theme';

export type ThemeChoice = 'system' | 'light' | 'dark';

export function loadTheme(): ThemeChoice {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === 'light' || raw === 'dark' ? raw : 'system';
  } catch {
    return 'system';
  }
}

/**
 * html 요소에 반영. 'system' 이면 속성을 지운다 — 남겨두면 기기 설정을 따라가지 못한다.
 */
export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
}

export function saveTheme(choice: ThemeChoice): void {
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // 저장 실패해도 이번 세션 적용은 유지된다
  }
}

/** 지금 실제로 어두운 화면인지 — 토글 아이콘을 무엇으로 보일지 정할 때. */
export function isDarkNow(choice: ThemeChoice): boolean {
  if (choice !== 'system') return choice === 'dark';
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}
