import { bookIdOf, normalize, sortedByLengthDesc } from './aliases';

/**
 * 절 참조 문자열 파서 (백엔드 VerseReferenceParser 이식). 본문을 모르는 순수 로직이라 단독 테스트가 가능하다
 * (실제 장·절이 존재하는지는 read.ts 가 본문을 보고 판정한다).
 *
 * 받는 형태 — 공백 유무 무관:
 *   창                 → 창세기 1장 (권만 주면 1장)
 *   창1 · 창세기 1장     → 창세기 1장 전체
 *   창1:1 · 창세기 1장 1절 → 창세기 1장 1절
 *   창1:1-3 · 창1:1~3   → 창세기 1장 1~3절
 *   시23편              → 시편 23장 ("편"도 장 구분자로 받는다)
 *   창1:1, 요3:16       → 쉼표·세미콜론으로 여러 건
 *
 * 권 이름은 가장 긴 별칭부터 맞춘다 — "요일1:1"을 "요"(요한복음)로 먼저 자르면
 * 요한일서가 영영 안 잡힌다.
 */

/**
 * 파싱된 절 참조. 장 전체(예 "창1")는 fromVerse·toVerse 가 모두 null —
 * 0 이나 1 로 채우면 "1장 전체"와 "1장 1절"을 구분할 수 없다.
 */
export interface VerseReference {
  bookId: number;
  chapter: number;
  /** 시작 절 (장 전체면 null) */
  fromVerse: number | null;
  /** 끝 절 (단절이면 fromVerse 와 같음, 장 전체면 null) */
  toVerse: number | null;
}

export function isWholeChapter(ref: VerseReference): boolean {
  return ref.fromVerse === null;
}

/** 권 이름을 떼어낸 나머지: 장[:절[-끝절]] */
const CHAPTER_VERSE = /^(?<chapter>\d{1,3})(?::(?<from>\d{1,3})(?:-(?<to>\d{1,3}))?)?$/;

/** 여러 참조 구분자 — 쉼표·세미콜론·가운뎃점 */
const SEPARATOR = /[,;·]/;

/**
 * 쉼표로 구분된 여러 참조를 한 번에 파싱. 해석 못 한 조각은 조용히 버린다 —
 * "창1:1, 아무말"에서 창세기까지 못 보여줄 이유는 없다.
 */
export function parseAll(raw: string | null | undefined): VerseReference[] {
  if (raw == null || raw.trim() === '') return [];
  return raw.split(SEPARATOR)
    .map(parse)
    .filter((ref): ref is VerseReference => ref !== null);
}

/**
 * 단일 참조 파싱. 형식이 아니면 null — 예외를 던지지 않는 이유는
 * 검색창 한 곳에서 "단어 검색"과 "절 참조"를 동시에 받기 때문이다.
 */
export function parse(raw: string | null | undefined): VerseReference | null {
  const normalized = normalize(raw);
  if (normalized === '') return null;

  for (const alias of sortedByLengthDesc()) {
    if (!normalized.startsWith(alias)) continue;
    const bookId = bookIdOf(alias);
    if (bookId === undefined) continue;
    const rest = normalizeChapterVerse(normalized.slice(alias.length));
    const parsed = buildReference(bookId, rest);
    if (parsed) return parsed;
    // 이 별칭으로는 뒤가 안 읽힌다 → 더 짧은 별칭으로 계속 시도.
  }
  return null;
}

function buildReference(bookId: number, rest: string): VerseReference | null {
  if (rest === '') {
    // 권만 준 경우 → 1장
    return { bookId, chapter: 1, fromVerse: null, toVerse: null };
  }
  const m = CHAPTER_VERSE.exec(rest);
  if (!m?.groups) return null;
  const chapter = Number(m.groups.chapter);
  if (chapter < 1) return null;
  const from = m.groups.from;
  if (from === undefined) {
    return { bookId, chapter, fromVerse: null, toVerse: null };
  }
  const fromVerse = Number(from);
  const to = m.groups.to;
  const toVerse = to === undefined ? fromVerse : Number(to);
  if (fromVerse < 1 || toVerse < fromVerse) return null;
  return { bookId, chapter, fromVerse, toVerse };
}

/**
 * 권 이름을 뗀 나머지를 "장:절-절" 모양으로 통일한다.
 * 별칭 매칭 뒤에 실행해야 한다 — 먼저 하면 "시편"의 "편"이 장 구분자로 잘려나간다.
 */
function normalizeChapterVerse(rest: string): string {
  let s = rest
    .replaceAll('제', '')
    .replaceAll('장', ':')
    .replaceAll('편', ':')
    .replaceAll('절', '')
    .replaceAll('~', '-')
    .replaceAll('–', '-')   // en dash — 모바일 키보드에서 섞여 들어온다
    .replaceAll('—', '-');  // em dash
  // "1장" → "1:" 처럼 남는 꼬리 구분자 제거
  while (s.endsWith(':') || s.endsWith('-')) {
    s = s.slice(0, -1);
  }
  return s;
}
