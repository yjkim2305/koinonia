/**
 * 마지막으로 읽던 위치. 성경 메뉴로 다시 들어왔을 때 그 장을 바로 연다.
 *
 * localStorage 에 두는 이유 — 메뉴 진입 즉시 판단해야 해서 서버 왕복을 넣으면
 * 첫 화면이 한 박자 늦게 뜬다. 대신 기기별로 따로 기억된다(폰과 PC 가 다름).
 * 기기 간 동기화가 필요해지면 bible-api 에 배선해둔 DB 로 옮기면 된다.
 */

const STORAGE_KEY = 'bible:lastRead';

export interface BiblePosition {
  /** 권 약칭 — 응답의 bookAbbr 를 쓴다("창세기"로 들어와도 "창"으로 통일) */
  book: string;
  chapter: number;
}

export function loadLastRead(): BiblePosition | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    // 저장 형식이 바뀌었거나 손상된 값이면 무시하고 처음부터 — 깨진 값으로 404 를 띄우지 않는다.
    if (
      typeof parsed === 'object' && parsed !== null &&
      typeof (parsed as BiblePosition).book === 'string' &&
      (parsed as BiblePosition).book.length > 0 &&
      Number.isInteger((parsed as BiblePosition).chapter) &&
      (parsed as BiblePosition).chapter > 0
    ) {
      return parsed as BiblePosition;
    }
    return null;
  } catch {
    // JSON 파싱 실패 · 프라이빗 모드에서 localStorage 접근 차단 등
    return null;
  }
}

export function saveLastRead(position: BiblePosition): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(position));
  } catch {
    // 저장 실패해도 읽기 자체는 계속돼야 한다(용량 초과·프라이빗 모드)
  }
}

export function clearLastRead(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 무시
  }
}
