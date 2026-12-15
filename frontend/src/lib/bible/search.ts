import type { MatchRange, SearchHit, SearchParams, SearchResult, Testament } from '../../api/bible';
import { resolveBookKey } from './aliases';
import { loadAllBooks, type BookJson } from './data';
import { invalidInput } from './errors';

/*
 * 단어 검색 (백엔드 BibleSearchService 이식). 전권 31,102절을 메모리에 두고 순차 스캔한다 —
 * 역색인을 두지 않는 이유는 한국어 형태소 분석 없이 만든 색인이 "사랑하시니" 같은
 * 활용형을 놓쳐 부분 문자열 검색보다 오히려 덜 찾기 때문이다.
 */

const DEFAULT_SIZE = 20;
const MAX_SIZE = 100;
const MAX_QUERY_LENGTH = 50;
/** 한 절에 같은 단어가 반복될 때 하이라이트 구간 상한 — 결과가 무한정 커지지 않도록. */
const MAX_MATCHES_PER_VERSE = 20;

/** 절 하나의 위치 + 본문. 검색이 매번 권/장을 재귀 순회하지 않도록 한 번 펼쳐 둔다. */
export interface VerseLocation {
  bookId: number;
  bookName: string;
  bookAbbr: string;
  testament: Testament;
  chapter: number;
  verse: number;
  text: string;
  /** 대소문자 무시 비교용 소문자 사본 */
  lower: string;
}

/** 전권을 정경 순서대로 절 단위로 펼친다. */
export function flattenVerses(books: BookJson[]): VerseLocation[] {
  const out: VerseLocation[] = [];
  for (const book of [...books].sort((a, b) => a.id - b.id)) {
    for (const chapter of book.chapters) {
      for (const v of chapter.verses) {
        out.push({
          bookId: book.id, bookName: book.name, bookAbbr: book.abbr, testament: book.testament,
          chapter: chapter.n, verse: v.n, text: v.t, lower: v.t.toLowerCase(),
        });
      }
    }
  }
  return out;
}

/** 검증을 마친 검색 조건. 데이터를 받기 전에 입력 오류를 먼저 걸러내려고 따로 둔다. */
export interface SearchPlan {
  query: string;
  needle: string;
  page: number;
  size: number;
  bookId: number | null;
  testament: Testament | null;
}

/** 입력 검증 + 정규화. 백엔드와 같은 문구로 400 을 던진다. */
export function prepareSearch({ q, scope, book, page, size }: SearchParams): SearchPlan {
  const query = q == null ? '' : String(q).trim();
  if (query === '') {
    throw invalidInput('검색어를 입력해주세요.');
  }
  if (query.length > MAX_QUERY_LENGTH) {
    throw invalidInput(`검색어는 ${MAX_QUERY_LENGTH}자까지 입력할 수 있습니다.`);
  }

  const pageNumber = page == null || !(page >= 0) ? 0 : Math.trunc(page);
  const pageSize = size == null || !(size >= 1) ? DEFAULT_SIZE : Math.min(Math.trunc(size), MAX_SIZE);

  let bookId: number | null = null;
  if (book != null && book.trim() !== '') {
    // 백엔드와 같이 숫자는 범위 검사 없이 받는다("99" → 결과 0건)
    const resolved = resolveBookKey(book);
    if (resolved === undefined) {
      throw invalidInput(`'${book}' 은(는) 성경 66권에서 찾을 수 없습니다.`);
    }
    bookId = resolved;
  }

  let testament: Testament | null = null;
  if (scope != null && String(scope).trim() !== '') {
    const upper = String(scope).trim().toUpperCase();
    if (upper === 'OLD' || upper === 'NEW') {
      testament = upper;
    } else {
      throw invalidInput('검색 범위는 OLD 또는 NEW 입니다.');
    }
  }

  return { query, needle: query.toLowerCase(), page: pageNumber, size: pageSize, bookId, testament };
}

/**
 * 검색어가 맞은 구간들. 대소문자 무시 비교를 하되 오프셋은 원문 기준이어야 하므로
 * 원문을 소문자화한 사본에서 위치를 찾는다(한글은 길이가 안 변한다).
 */
export function matchRanges(lowerText: string, needle: string): MatchRange[] {
  const ranges: MatchRange[] = [];
  let at = lowerText.indexOf(needle);
  while (at >= 0 && ranges.length < MAX_MATCHES_PER_VERSE) {
    ranges.push({ start: at, length: needle.length });
    at = lowerText.indexOf(needle, at + needle.length);
  }
  return ranges;
}

/** 검증된 조건으로 펼친 절 목록을 스캔해 한 페이지를 만든다. */
export function runSearch(verses: VerseLocation[], plan: SearchPlan): SearchResult {
  const { needle, bookId, testament } = plan;
  const matched = verses.filter(v =>
    (bookId === null || v.bookId === bookId)
    // 구약 1~39 / 신약 40~66 — 권 번호만으로 갈린다
    && (testament === null || (testament === 'OLD' ? v.bookId <= 39 : v.bookId >= 40))
    && v.lower.includes(needle));

  const from = Math.min(plan.page * plan.size, matched.length);
  const to = Math.min(from + plan.size, matched.length);

  const hits: SearchHit[] = matched.slice(from, to).map(v => ({
    bookId: v.bookId,
    bookName: v.bookName,
    bookAbbr: v.bookAbbr,
    testament: v.testament,
    chapter: v.chapter,
    verse: v.verse,
    text: v.text,
    reference: `${v.bookName} ${v.chapter}장 ${v.verse}절`,
    matches: matchRanges(v.lower, needle),
  }));

  return {
    query: plan.query,
    totalCount: matched.length,
    page: plan.page,
    size: plan.size,
    hasNext: to < matched.length,
    hits,
  };
}

/** 순수 버전 — 펼친 절 목록과 검색 조건을 받아 결과를 돌려준다. */
export function searchVerses(verses: VerseLocation[], params: SearchParams): SearchResult {
  return runSearch(verses, prepareSearch(params));
}

let versesPromise: Promise<VerseLocation[]> | null = null;

/** 펼친 전권. 첫 검색 때 한 번만 만든다. */
function loadAllVerses(): Promise<VerseLocation[]> {
  if (!versesPromise) {
    const p = loadAllBooks().then(flattenVerses);
    versesPromise = p;
    p.catch(() => { if (versesPromise === p) versesPromise = null; });
  }
  return versesPromise;
}

/** 단어 검색. 입력 오류는 66권을 받기 전에 바로 던진다. */
export async function searchBible(params: SearchParams): Promise<SearchResult> {
  const plan = prepareSearch(params);
  return runSearch(await loadAllVerses(), plan);
}
