import * as personal from '../lib/personal';
import * as bibleText from '../lib/bible/read';
import { searchBible as searchBibleText } from '../lib/bible/search';

/**
 * 성경 API. 본문(목차·장·검색·절 참조)은 서버 없이 브라우저에서 정적 JSON(public/bible)으로 처리하고
 * (src/lib/bible), 개인 데이터(읽기표·형광펜·통독 계획)는 Supabase 테이블(src/lib/personal)에 둔다.
 * 본문 함수도 실패하면 서버 시절과 같은 ApiError(같은 code·문구)를 던진다.
 */

export type Testament = 'OLD' | 'NEW';

export interface BibleBook {
  id: number;
  name: string;
  abbr: string;
  testament: Testament;
  chapterCount: number;
  verseCount: number;
}

export interface BibleVerse {
  verse: number;
  text: string;
}

export interface ChapterNav {
  bookId: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
}

export interface BibleChapter {
  bookId: number;
  bookName: string;
  bookAbbr: string;
  testament: Testament;
  chapter: number;
  chapterCount: number;
  prev: ChapterNav | null;
  next: ChapterNav | null;
  verses: BibleVerse[];
}

export interface MatchRange {
  start: number;
  length: number;
}

export interface SearchHit {
  bookId: number;
  bookName: string;
  bookAbbr: string;
  testament: Testament;
  chapter: number;
  verse: number;
  text: string;
  reference: string;
  matches: MatchRange[];
}

export interface SearchResult {
  query: string;
  totalCount: number;
  page: number;
  size: number;
  hasNext: boolean;
  hits: SearchHit[];
}

export interface ReferenceResult {
  input: string;
  reference: string;
  bookId: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
  fromVerse: number | null;
  toVerse: number | null;
  verses: BibleVerse[];
}

export const getBooks = (): Promise<BibleBook[]> => bibleText.getBooks();

export const getChapter = (book: string | number, chapter: number): Promise<BibleChapter> =>
  bibleText.getChapter(book, chapter);

export interface SearchParams {
  q: string;
  scope?: Testament;
  book?: string;
  page?: number;
  size?: number;
}

export function searchBible(params: SearchParams): Promise<SearchResult> {
  return searchBibleText(params);
}

export const getByReference = (q: string): Promise<ReferenceResult[]> => bibleText.getByReference(q);

/** 입력이 절 참조("창1:1")로 읽히는지. 검색창이 "이동"과 "검색" 중 뭘 할지 고를 때 쓴다. */
export const probeReference = (q: string): Promise<boolean> => bibleText.probeReference(q);

/** "창세기 1장 1절" 형태의 표시용 주소. */
export function verseReference(bookName: string, chapter: number, verse: number): string {
  return `${bookName} ${chapter}장 ${verse}절`;
}

/**
 * 선택한 절 하나. 장·권을 넘나들며 모으므로 위치 정보를 절마다 들고 있어야 한다
 * (현재 열린 장에서 본문을 다시 찾아올 수 없기 때문).
 */
export interface SelectedVerse {
  bookId: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
  verse: number;
  text: string;
}

export function selectionKey(bookId: number, chapter: number, verse: number): string {
  return `${bookId}:${chapter}:${verse}`;
}

/** 정경 순서 — 권 → 장 → 절. 고른 순서가 아니라 성경 순서로 내보낸다. */
export function compareCanonical(a: SelectedVerse, b: SelectedVerse): number {
  return a.bookId - b.bookId || a.chapter - b.chapter || a.verse - b.verse;
}

/** 같은 권·장끼리 묶는다. 입력은 정경 순으로 정렬돼 있어야 한다. */
export function groupSelection(items: SelectedVerse[]): SelectedVerse[][] {
  const groups: SelectedVerse[][] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last[0].bookId === item.bookId && last[0].chapter === item.chapter) {
      last.push(item);
    } else {
      groups.push([item]);
    }
  }
  return groups;
}

/** [1,2,3,5,7,8] → "1-3,5,7-8". 띄엄띄엄 고른 절을 "1-8" 로 뭉뚱그리지 않기 위해. */
function compressRanges(numbers: number[]): string {
  const parts: string[] = [];
  let start = numbers[0];
  let prev = numbers[0];
  for (const n of numbers.slice(1)) {
    if (n === prev + 1) { prev = n; continue; }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = prev = n;
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(',');
}

/** 한 권·장 묶음의 주소. "창세기 1장 1-3,7절" */
export function groupReference(group: SelectedVerse[]): string {
  return `${group[0].bookName} ${group[0].chapter}장 ${compressRanges(group.map(v => v.verse))}절`;
}

/**
 * 복사·공유용 문구. 본문 뒤에 출처를 붙인다 — 카톡에 붙여넣었을 때 어디 말씀인지 바로 보이도록.
 *
 * 여러 권·장에 걸치면 묶음마다 본문 + 출처를 만들고 빈 줄로 나눈다.
 * 한 절만 고른 묶음은 절 번호를 안 붙인다 — 아래 출처에 이미 절이 나오기 때문.
 */
export function selectionShareText(items: SelectedVerse[]): string {
  if (items.length === 0) return '';
  const sorted = [...items].sort(compareCanonical);
  return groupSelection(sorted)
    .map(group => {
      const body = group.length === 1
        ? group[0].text
        : group.map(v => `${v.verse} ${v.text}`).join('\n');
      return `${body}\n— ${groupReference(group)}`;
    })
    .join('\n\n');
}

/* ─────────────────── 개인 성경읽기표 ─────────────────── */

export interface BookReading {
  bookId: number;
  name: string;
  abbr: string;
  testament: Testament;
  chapterCount: number;
  readCount: number;
  /** 읽은 장 번호만(오름차순). 안 읽은 장은 안 온다 */
  readChapters: number[];
  completed: boolean;
}

export interface ReadingProgress {
  totalChapters: number;
  readCount: number;
  oldTotalChapters: number;
  oldReadCount: number;
  newTotalChapters: number;
  newReadCount: number;
  lastReadAt: string | null;
  books: BookReading[];
}

/**
 * 표시/해제 API 는 갱신된 진도표 전체를 돌려준다 → 재조회 없이 캐시를 바로 갈아끼운다.
 * 폰에서 장을 연속으로 누를 때 왕복이 절반으로 준다.
 */
export const getReadingProgress = personal.getReadingProgress;

export const markChapterRead = personal.markChapterRead;

export const unmarkChapterRead = personal.unmarkChapterRead;

export const markBookRead = personal.markBookRead;

export const unmarkBookRead = personal.unmarkBookRead;

export const resetReadingProgress = personal.resetReadingProgress;

/** 0~100 정수 퍼센트. 0장일 때 NaN 이 나오지 않게 분모를 지킨다. */
export function progressPercent(read: number, total: number): number {
  return total > 0 ? Math.round((read / total) * 100) : 0;
}

/* ─────────────────── 절 형광펜 ─────────────────── */

export const HIGHLIGHT_COLORS = ['YELLOW', 'GREEN', 'BLUE', 'PINK', 'PURPLE'] as const;
export type HighlightColor = typeof HIGHLIGHT_COLORS[number];

export interface VerseHighlight {
  bookId: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
  verse: number;
  color: HighlightColor;
  reference: string;
  /** 모아보기 응답에만 담긴다. 읽기 화면은 본문을 이미 갖고 있어 null */
  text: string | null;
  updatedAt: string;
}

/** 읽기 화면용 — 열려 있는 장만. */
export const getChapterHighlights = personal.getChapterHighlights;

/** 모아보기용 — 전체(본문 포함). */
export const getAllHighlights = personal.getAllHighlights;

export const setHighlight = personal.setHighlight;

export const eraseHighlight = personal.eraseHighlight;

/* ─────────────────── 장 전체 복사·공유 ─────────────────── */

/**
 * 장 하나를 통째로. 절 번호를 앞에 붙이고 끝에 "권 N장"만 남긴다 —
 * 전체이므로 "1-31절" 처럼 범위를 적을 필요가 없다.
 *
 * 시편 119편(176절)처럼 긴 장은 수 KB가 되고, 받는 앱(카톡 등)이 잘라 보여줄 수 있다.
 */
export function chapterShareText(chapter: BibleChapter): string {
  const body = chapter.verses.map(v => `${v.verse} ${v.text}`).join('\n');
  return `${body}\n— ${chapter.bookName} ${chapter.chapter}장`;
}

/**
 * 여러 장 한 번에 표시/해제. 폰에서 칸을 쭉 끌었을 때 손을 뗄 때 한 번만 부른다 —
 * 장마다 호출하면 40장 끌 때 40번이 나간다.
 */
export const setChaptersRead = personal.setChaptersRead;

/* ─────────────────── 통독 계획 ─────────────────── */

export type PlanScope = 'ALL' | 'OLD' | 'NEW';

export interface PlanItem {
  bookId: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
  reference: string;
  read: boolean;
}

export interface PlanDay {
  dayNumber: number;
  date: string;
  allRead: boolean;
  items: PlanItem[];
}

export interface ReadingPlan {
  active: boolean;
  startDate: string | null;
  endDate: string | null;
  days: number;
  scope: PlanScope | null;
  totalChapters: number;
  /** 오늘이 며칠째. 0=시작 전, days 초과=기간 종료 */
  dayNumber: number;
  scheduled: number;
  read: number;
  behind: number;
  today: PlanDay | null;
  viewing: PlanDay | null;
}

export const PLAN_PRESETS = [
  { days: 365, label: '1년 1독' },
  { days: 180, label: '6개월' },
  { days: 90, label: '90일' },
  { days: 30, label: '30일' },
] as const;

export const PLAN_SCOPE_LABELS: Record<PlanScope, string> = {
  ALL: '성경 전체', OLD: '구약', NEW: '신약',
};

export const getReadingPlan = personal.getReadingPlan;

export const setReadingPlan = personal.setReadingPlan;

export const clearReadingPlan = personal.clearReadingPlan;

/* 날짜 계산 — <input type="date"> 가 주고받는 'YYYY-MM-DD' 문자열을 그대로 다룬다.
   Date 객체로 바꿔 계산하면 시간대(UTC 변환) 때문에 하루씩 밀리는 일이 생긴다. */

/** 오늘을 'YYYY-MM-DD' 로. 기기의 지역 날짜 기준(서버 TZ 와 무관하게 사용자가 보는 오늘). */
export function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** 시작일·종료일을 모두 포함한 일수. 같은 날이면 1일. 거꾸로면 0. */
export function daysBetweenInclusive(startIso: string, endIso: string): number {
  const start = Date.parse(`${startIso}T00:00:00Z`);
  const end = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
  return Math.round((end - start) / 86_400_000) + 1;
}

/** 시작일에서 (일수-1)일 뒤 = 마지막 날. */
export function endDateIso(startIso: string, days: number): string {
  const start = Date.parse(`${startIso}T00:00:00Z`);
  if (Number.isNaN(start) || days < 1) return startIso;
  return new Date(start + (days - 1) * 86_400_000).toISOString().slice(0, 10);
}
