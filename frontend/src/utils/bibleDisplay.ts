/**
 * 읽기 화면 표시 설정 — 글자 크기 · 줄간격.
 *
 * localStorage 에 두는 이유: 화면을 열자마자 적용돼야 하고(서버 왕복이 끼면 글자가 한 번 튄다),
 * 기기마다 화면 크기가 달라 폰과 PC 에서 같은 값을 쓰는 게 오히려 불편하다.
 */

const STORAGE_KEY = 'bible:display';

/** 본문 글자 크기(px). 어르신 회원이 많아 위쪽을 넉넉히 잡았다. */
export const FONT_SIZES = [15, 17, 19, 21, 24, 27] as const;

/** 줄간격 배수. 한글 본문은 1.6 아래로 내려가면 눈이 줄을 놓친다. */
export const LINE_HEIGHTS = [1.65, 1.85, 2.1] as const;

export const LINE_HEIGHT_LABELS: Record<number, string> = {
  1.65: '좁게',
  1.85: '보통',
  2.1: '넓게',
};

export interface BibleDisplay {
  fontSize: number;
  lineHeight: number;
}

export const DEFAULT_DISPLAY: BibleDisplay = { fontSize: 17, lineHeight: 2.1 };

export function loadDisplay(): BibleDisplay {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DISPLAY;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_DISPLAY;
    const value = parsed as BibleDisplay;
    // 저장된 값이 목록에 없으면(설정 범위를 바꾼 뒤 등) 기본값으로 — 12px 같은 값이 남아 있으면 못 읽는다.
    return {
      fontSize: (FONT_SIZES as readonly number[]).includes(value.fontSize)
        ? value.fontSize : DEFAULT_DISPLAY.fontSize,
      lineHeight: (LINE_HEIGHTS as readonly number[]).includes(value.lineHeight)
        ? value.lineHeight : DEFAULT_DISPLAY.lineHeight,
    };
  } catch {
    return DEFAULT_DISPLAY;
  }
}

export function saveDisplay(display: BibleDisplay): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(display));
  } catch {
    // 저장 실패해도 이번 세션 표시는 그대로 동작한다(프라이빗 모드 등)
  }
}

/** 한 단계 키우기/줄이기. 끝에 닿으면 그대로 둔다. */
export function stepFontSize(current: number, direction: 1 | -1): number {
  const index = FONT_SIZES.indexOf(current as typeof FONT_SIZES[number]);
  const next = (index < 0 ? FONT_SIZES.indexOf(DEFAULT_DISPLAY.fontSize as typeof FONT_SIZES[number]) : index) + direction;
  return FONT_SIZES[Math.min(Math.max(next, 0), FONT_SIZES.length - 1)];
}
