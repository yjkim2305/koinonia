import type { SelectedVerse } from '../api/bible';

/**
 * 고른 절 보관. 장·권을 넘나들며 모으는 기능이라 화면 이동에도 살아남아야 한다.
 *
 * sessionStorage 를 쓰는 이유 — 새로고침이나 다른 메뉴를 다녀와도 고른 게 남아야 하지만,
 * 탭을 닫으면 사라지는 게 맞다. localStorage 에 두면 며칠 뒤 들어와도 옛 선택이 남아
 * 자기가 뭘 고른 줄 모르고 공유하게 된다.
 */

const STORAGE_KEY = 'bible:selection';

/** 안전장치 — 실수로 전 장을 훑어 담아도 공유 문구가 감당 못 할 크기가 되지 않게. */
export const MAX_SELECTION = 100;

export type Selection = Record<string, SelectedVerse>;

function isSelectedVerse(value: unknown): value is SelectedVerse {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as SelectedVerse;
  return Number.isInteger(v.bookId) && Number.isInteger(v.chapter) && Number.isInteger(v.verse)
    && typeof v.bookName === 'string' && typeof v.bookAbbr === 'string' && typeof v.text === 'string';
}

export function loadSelection(): Selection {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    // 형식이 바뀌었거나 손상된 항목은 버린다 — 통째로 날리면 멀쩡한 선택까지 잃는다.
    const clean: Selection = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (isSelectedVerse(value)) clean[key] = value;
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveSelection(selection: Selection): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(selection));
  } catch {
    // 저장 실패해도 화면의 선택은 그대로 동작해야 한다(용량 초과·프라이빗 모드)
  }
}
