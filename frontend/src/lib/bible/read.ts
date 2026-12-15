import type { BibleBook, BibleChapter, BibleVerse, ChapterNav, ReferenceResult } from '../../api/bible';
import { resolveBookKey } from './aliases';
import { CANON_BOOK_COUNT, loadBook, loadBooks, type BookJson, type ChapterJson, type VerseJson } from './data';
import { bookNotFound, chapterNotFound } from './errors';
import { isWholeChapter, parse, parseAll, type VerseReference } from './reference';

/*
 * 성경 읽기 — 목차 · 장 본문 · 절 참조 조회 (백엔드 BibleReadService 이식).
 * 아래쪽 async 함수가 데이터를 불러오고, 실제 조립은 위쪽 순수 함수가 한다(테스트용).
 */

/* ─────────────────── 순수 함수 ─────────────────── */

/**
 * 권 지정 문자열 → 권 번호. 권 번호(1~66) · 이름("창세기") · 약칭("창") 모두 받는다.
 * 프론트 URL 이 /bible/창/1 처럼 사람이 읽는 주소를 쓰기 때문에 이름도 받는다.
 */
export function resolveBookId(bookKey: string | number | null | undefined): number {
  const raw = bookKey == null ? '' : String(bookKey);
  if (raw.trim() === '') {
    throw bookNotFound('권을 지정해주세요.');
  }
  const bookId = resolveBookKey(raw.trim());
  if (bookId === undefined || bookId < 1 || bookId > CANON_BOOK_COUNT) {
    throw bookNotFound(`'${raw}' 은(는) 성경 66권에서 찾을 수 없습니다.`);
  }
  return bookId;
}

function findChapter(book: BookJson, chapterNumber: number): ChapterJson | undefined {
  return book.chapters.find(c => c.n === chapterNumber);
}

/** [from, to] 구간의 절. 존재하지 않는 번호는 조용히 건너뛴다(결번 대응). */
function versesBetween(chapter: ChapterJson, from: number, to: number): VerseJson[] {
  return chapter.verses.filter(v => v.n >= from && v.n <= to);
}

function toVerses(verses: VerseJson[]): BibleVerse[] {
  return verses.map(v => ({ verse: v.n, text: v.t }));
}

function navOf(book: BibleBook, chapter: number): ChapterNav {
  return { bookId: book.id, bookName: book.name, bookAbbr: book.abbr, chapter };
}

/**
 * 이전/다음 장. 권 경계를 넘는다 — 창세기 50장 다음은 출애굽기 1장, 창세기 1장 이전은 없음(null).
 * 이웃 권은 목차(books.json)의 장 수만 있으면 되므로 이웃 권 본문은 받지 않는다.
 */
export function navTo(books: BibleBook[], bookId: number, chapterNumber: number): ChapterNav | null {
  const book = books.find(b => b.id === bookId);
  if (!book) return null;
  if (chapterNumber >= 1 && chapterNumber <= book.chapterCount) {
    return navOf(book, chapterNumber);
  }
  const neighbourId = chapterNumber < 1 ? book.id - 1 : book.id + 1;
  const neighbour = books.find(b => b.id === neighbourId);
  if (!neighbour) return null;
  return navOf(neighbour, chapterNumber < 1 ? neighbour.chapterCount : 1);
}

/** 장 본문 화면 응답 조립. 없는 장이면 백엔드와 같은 문구로 404 를 던진다. */
export function buildChapter(books: BibleBook[], book: BookJson, chapterNumber: number): BibleChapter {
  const chapter = findChapter(book, chapterNumber);
  if (!chapter) {
    throw chapterNotFound(`${book.name} ${chapterNumber}장은 없습니다(1~${book.chapters.length}장).`);
  }
  return {
    bookId: book.id,
    bookName: book.name,
    bookAbbr: book.abbr,
    testament: book.testament,
    chapter: chapter.n,
    chapterCount: book.chapters.length,
    prev: navTo(books, book.id, chapterNumber - 1),
    next: navTo(books, book.id, chapterNumber + 1),
    verses: toVerses(chapter.verses),
  };
}

/**
 * 참조 하나 → 결과. 없는 장·없는 절이면 null(결과에서 빠진다).
 * 표시 주소는 요청한 범위가 아니라 실제로 찾은 절로 만든다 —
 * "창1:1-99"를 요청하면 "창세기 1장 1-31절"로 정직하게 표시된다.
 */
export function buildReference(input: string, ref: VerseReference, book: BookJson): ReferenceResult | null {
  const chapter = findChapter(book, ref.chapter);
  if (!chapter) return null;

  const verses = isWholeChapter(ref)
    ? chapter.verses
    : versesBetween(chapter, ref.fromVerse!, ref.toVerse!);
  if (verses.length === 0) {
    // 장은 있는데 그 절 번호가 없는 경우(범위 초과·결번)
    return null;
  }

  let reference: string;
  if (isWholeChapter(ref)) {
    reference = `${book.name} ${chapter.n}장`;
  } else {
    const first = verses[0].n;
    const last = verses[verses.length - 1].n;
    reference = first === last
      ? `${book.name} ${chapter.n}장 ${first}절`
      : `${book.name} ${chapter.n}장 ${first}-${last}절`;
  }

  return {
    input,
    reference,
    bookId: book.id,
    bookName: book.name,
    bookAbbr: book.abbr,
    chapter: chapter.n,
    fromVerse: ref.fromVerse,
    toVerse: ref.toVerse,
    verses: toVerses(verses),
  };
}

/** 입력이 절 참조로 읽히고 그 장이 실제로 있는지. 목차의 장 수로 판정한다(장 번호는 1부터 빈틈없음). */
export function looksLikeReference(books: BibleBook[], query: string): boolean {
  const ref = parse(query);
  if (!ref) return false;
  const book = books.find(b => b.id === ref.bookId);
  return !!book && ref.chapter >= 1 && ref.chapter <= book.chapterCount;
}

/* ─────────────────── 데이터를 불러오는 진입점 ─────────────────── */

/** 66권 목차. */
export async function getBooks(): Promise<BibleBook[]> {
  return loadBooks();
}

/** 권 번호 또는 이름/약칭으로 장 본문 조회. */
export async function getChapter(bookKey: string | number, chapter: number): Promise<BibleChapter> {
  const bookId = resolveBookId(bookKey);
  const [books, book] = await Promise.all([loadBooks(), loadBook(bookId)]);
  return buildChapter(books, book, chapter);
}

/** "창1:1-3, 요3:16" 같은 참조 문자열 조회. 해석 못 한 조각·없는 장절은 결과에서 빠진다. */
export async function getByReference(query: string): Promise<ReferenceResult[]> {
  const refs = parseAll(query);
  if (refs.length === 0) return [];
  const ids = [...new Set(refs.map(r => r.bookId))];
  const loaded = await Promise.all(ids.map(id => loadBook(id)));
  const byId = new Map(loaded.map(b => [b.id, b]));
  return refs
    .map(ref => buildReference(query, ref, byId.get(ref.bookId)!))
    .filter((r): r is ReferenceResult => r !== null);
}

/** 입력이 절 참조로 읽히는지. 검색창이 "단어 검색"과 "절 이동" 중 무엇을 할지 고를 때 쓴다. */
export async function probeReference(query: string): Promise<boolean> {
  if (!parse(query)) return false; // 참조 모양이 아니면 목차도 받을 필요 없다
  return looksLikeReference(await loadBooks(), query);
}
