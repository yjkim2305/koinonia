import { supabase } from './supabase';
import { ApiError, fromPostgrestError } from '../api/client';
import { loadBooks, loadBook } from './bible/data';
import { resolveBookId } from './bible/read';
import { chapterNotFound, invalidInput } from './bible/errors';
import type {
  BibleBook, BookReading, HighlightColor, PlanDay, PlanItem, PlanScope, ReadingPlan, ReadingProgress, VerseHighlight,
} from '../api/bible';

/*
 * 개인 데이터(읽기표·형광펜·통독 계획) — Supabase 테이블에 행만 저장하고, 진도·계획 계산은 여기서 한다.
 * 누가 어느 행을 읽고 쓰는지는 DB 의 RLS(user_id = 로그인한 사람)가 지킨다.
 * 화면과 주고받는 모양(ReadingProgress 등)은 서버 시절 응답과 같다.
 */

const HIGHLIGHT_COLORS: readonly string[] = ['YELLOW', 'GREEN', 'BLUE', 'PINK', 'PURPLE'];

/** 로그인한 사람 id. 세션이 없으면 서버 시절 401 처럼 로그인 화면으로 보낸다. */
async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) {
    const login = `${import.meta.env.BASE_URL}login`;
    if (!window.location.pathname.startsWith(login)) window.location.href = login;
    throw new ApiError(401, { code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' });
  }
  return id;
}

function check<T>(res: { data: T; error: { message: string; code?: string; hint?: string | null } | null }): T {
  if (res.error) throw fromPostgrestError(res.error);
  return res.data;
}

/** PostgREST 는 한 번에 최대 1000행만 준다 → 읽기표(최대 1189행)처럼 많은 건 나눠 받는다. */
async function selectAll<T>(table: string, columns: string): Promise<T[]> {
  const PAGE = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = check(await supabase.from(table).select(columns).range(from, from + PAGE - 1)) as unknown as T[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

async function bookFor(bookKey: string | number): Promise<BibleBook> {
  const id = resolveBookId(bookKey);
  const books = await loadBooks();
  return books[id - 1];
}

function requireChapter(book: BibleBook, chapter: number): void {
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > book.chapterCount) {
    throw chapterNotFound(`${book.name} ${chapter}장은 없습니다(1~${book.chapterCount}장).`);
  }
}

/* ─────────────────── 읽기표 ─────────────────── */

interface MarkRow { book_id: number; chapter: number; read_at: string }

export async function getReadingProgress(): Promise<ReadingProgress> {
  await requireUserId();
  const [books, marks] = await Promise.all([loadBooks(), selectAll<MarkRow>('reading_marks', 'book_id,chapter,read_at')]);

  const readByBook = new Map<number, Set<number>>();
  let lastReadAt: string | null = null;
  for (const m of marks) {
    let set = readByBook.get(m.book_id);
    if (!set) readByBook.set(m.book_id, set = new Set());
    set.add(m.chapter);
    if (!lastReadAt || m.read_at > lastReadAt) lastReadAt = m.read_at;
  }

  const bookRows: BookReading[] = books.map(b => {
    const readChapters = [...(readByBook.get(b.id) ?? [])].filter(c => c <= b.chapterCount).sort((x, y) => x - y);
    return {
      bookId: b.id, name: b.name, abbr: b.abbr, testament: b.testament, chapterCount: b.chapterCount,
      readCount: readChapters.length, readChapters,
      completed: b.chapterCount > 0 && readChapters.length >= b.chapterCount,
    };
  });
  const sum = (t: 'OLD' | 'NEW', f: (b: BookReading) => number) =>
    bookRows.filter(b => b.testament === t).reduce((acc, b) => acc + f(b), 0);
  const oldTotal = sum('OLD', b => b.chapterCount), newTotal = sum('NEW', b => b.chapterCount);
  const oldRead = sum('OLD', b => b.readCount), newRead = sum('NEW', b => b.readCount);

  return {
    totalChapters: oldTotal + newTotal, readCount: oldRead + newRead,
    oldTotalChapters: oldTotal, oldReadCount: oldRead, newTotalChapters: newTotal, newReadCount: newRead,
    lastReadAt, books: bookRows,
  };
}

async function upsertMarks(uid: string, bookId: number, chapters: number[]): Promise<void> {
  if (chapters.length === 0) return;
  const now = new Date().toISOString();
  // 이미 읽은 장은 그대로 둔다(처음 읽은 시각 유지) — 멱등.
  check(await supabase.from('reading_marks')
    .upsert(chapters.map(chapter => ({ user_id: uid, book_id: bookId, chapter, read_at: now })),
      { onConflict: 'user_id,book_id,chapter', ignoreDuplicates: true }));
}

export async function markChapterRead(bookKey: string | number, chapter: number): Promise<ReadingProgress> {
  const uid = await requireUserId();
  const book = await bookFor(bookKey);
  requireChapter(book, chapter);
  await upsertMarks(uid, book.id, [chapter]);
  return getReadingProgress();
}

export async function unmarkChapterRead(bookKey: string | number, chapter: number): Promise<ReadingProgress> {
  await requireUserId();
  const book = await bookFor(bookKey);
  requireChapter(book, chapter);
  check(await supabase.from('reading_marks').delete().eq('book_id', book.id).eq('chapter', chapter));
  return getReadingProgress();
}

/** 여러 장 한 번에. 없는 장 번호는 거부하지 않고 걸러낸다(손가락으로 끈 목록이라 경계값이 섞일 수 있다). */
export async function setChaptersRead(bookKey: string | number, chapters: number[], read: boolean): Promise<ReadingProgress> {
  const uid = await requireUserId();
  const book = await bookFor(bookKey);
  const valid = [...new Set(chapters)].filter(c => Number.isInteger(c) && c >= 1 && c <= book.chapterCount);
  if (valid.length > 0) {
    if (read) await upsertMarks(uid, book.id, valid);
    else check(await supabase.from('reading_marks').delete().eq('book_id', book.id).in('chapter', valid));
  }
  return getReadingProgress();
}

export async function markBookRead(bookKey: string | number): Promise<ReadingProgress> {
  const uid = await requireUserId();
  const book = await bookFor(bookKey);
  await upsertMarks(uid, book.id, Array.from({ length: book.chapterCount }, (_, i) => i + 1));
  return getReadingProgress();
}

export async function unmarkBookRead(bookKey: string | number): Promise<ReadingProgress> {
  await requireUserId();
  const book = await bookFor(bookKey);
  check(await supabase.from('reading_marks').delete().eq('book_id', book.id));
  return getReadingProgress();
}

export async function resetReadingProgress(): Promise<ReadingProgress> {
  const uid = await requireUserId();
  check(await supabase.from('reading_marks').delete().eq('user_id', uid));
  return getReadingProgress();
}

/* ─────────────────── 형광펜 ─────────────────── */

interface HighlightRow { book_id: number; chapter: number; verse: number; color: HighlightColor; updated_at: string }

function toHighlight(row: HighlightRow, book: BibleBook, text: string | null): VerseHighlight {
  return {
    bookId: book.id, bookName: book.name, bookAbbr: book.abbr,
    chapter: row.chapter, verse: row.verse, color: row.color,
    reference: `${book.name} ${row.chapter}장 ${row.verse}절`,
    text, updatedAt: row.updated_at,
  };
}

export async function getChapterHighlights(bookKey: string | number, chapter: number): Promise<VerseHighlight[]> {
  await requireUserId();
  const book = await bookFor(bookKey);
  const rows = check(await supabase.from('highlights').select('book_id,chapter,verse,color,updated_at')
    .eq('book_id', book.id).eq('chapter', chapter)) as HighlightRow[];
  return rows.map(r => toHighlight(r, book, null));
}

/** 모아보기 — 본문까지 담는다. 칠한 권의 파일만 불러온다. */
export async function getAllHighlights(): Promise<VerseHighlight[]> {
  await requireUserId();
  const [books, rows] = await Promise.all([
    loadBooks(),
    selectAll<HighlightRow>('highlights', 'book_id,chapter,verse,color,updated_at'),
  ]);
  const bookIds = [...new Set(rows.map(r => r.book_id))];
  const texts = new Map((await Promise.all(bookIds.map(id => loadBook(id)))).map(b => [b.id, b]));
  // 서버 시절 순서(최근 칠한 것부터)
  rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return rows.flatMap(r => {
    const book = books[r.book_id - 1];
    if (!book) return [];
    const text = texts.get(r.book_id)?.chapters.find(c => c.n === r.chapter)?.verses.find(v => v.n === r.verse)?.t ?? null;
    return [toHighlight(r, book, text)];
  });
}

export async function setHighlight(bookKey: string | number, chapter: number, verse: number, color: HighlightColor): Promise<VerseHighlight> {
  const uid = await requireUserId();
  const book = await bookFor(bookKey);
  requireChapter(book, chapter);
  const json = await loadBook(book.id);
  if (!json.chapters.find(c => c.n === chapter)?.verses.some(v => v.n === verse)) {
    throw chapterNotFound(`${book.name} ${chapter}장 ${verse}절은 없습니다.`);
  }
  if (!HIGHLIGHT_COLORS.includes(color)) {
    throw invalidInput('색은 YELLOW · GREEN · BLUE · PINK · PURPLE 중 하나여야 합니다.');
  }
  const row = check(await supabase.from('highlights')
    .upsert({ user_id: uid, book_id: book.id, chapter, verse, color, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,book_id,chapter,verse' })
    .select('book_id,chapter,verse,color,updated_at').single()) as HighlightRow;
  return toHighlight(row, book, null);
}

export async function eraseHighlight(bookKey: string | number, chapter: number, verse: number): Promise<void> {
  await requireUserId();
  const book = await bookFor(bookKey);
  check(await supabase.from('highlights').delete().eq('book_id', book.id).eq('chapter', chapter).eq('verse', verse));
}

/* ─────────────────── 통독 계획 ───────────────────
 * 날짜별 배정을 저장하지 않고 계산한다(시작일·기간·범위가 같으면 언제나 같은 답).
 * 나눗셈은 floor(i*n/d) — 나머지를 마지막 날에 몰지 않고 고르게 흩는다. */

const DAY_MS = 86_400_000;
const isoToUtc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const utcToIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** 기기 기준 오늘(YYYY-MM-DD). */
function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const INACTIVE: ReadingPlan = {
  active: false, startDate: null, endDate: null, days: 0, scope: null, totalChapters: 0,
  dayNumber: 0, scheduled: 0, read: 0, behind: 0, today: null, viewing: null,
};

interface Slot { book: BibleBook; chapter: number }

function slotsFor(books: BibleBook[], scope: PlanScope): Slot[] {
  const slots: Slot[] = [];
  for (const book of books) {
    if (scope === 'OLD' && book.id > 39) continue;
    if (scope === 'NEW' && book.id < 40) continue;
    for (let c = 1; c <= book.chapterCount; c++) slots.push({ book, chapter: c });
  }
  return slots;
}

const boundary = (total: number, days: number, dayIndex: number) => Math.floor((dayIndex * total) / days);
const key = (bookId: number, chapter: number) => bookId * 1000 + chapter;

function dayOf(start: string, days: number, slots: Slot[], readKeys: Set<number>, dayNumber: number): PlanDay {
  const items: PlanItem[] = slots.slice(boundary(slots.length, days, dayNumber - 1), boundary(slots.length, days, dayNumber))
    .map(s => ({
      bookId: s.book.id, bookName: s.book.name, bookAbbr: s.book.abbr, chapter: s.chapter,
      reference: `${s.book.name} ${s.chapter}장`, read: readKeys.has(key(s.book.id, s.chapter)),
    }));
  return {
    dayNumber, date: utcToIso(isoToUtc(start) + (dayNumber - 1) * DAY_MS),
    allRead: items.length > 0 && items.every(i => i.read), items,
  };
}

interface PlanRow { start_date: string; days: number; scope: PlanScope }

export async function getReadingPlan(viewDay?: number): Promise<ReadingPlan> {
  await requireUserId();
  const plan = check(await supabase.from('reading_plans').select('start_date,days,scope').maybeSingle()) as PlanRow | null;
  if (!plan) return INACTIVE;

  const [books, marks] = await Promise.all([loadBooks(), selectAll<MarkRow>('reading_marks', 'book_id,chapter')]);
  const slots = slotsFor(books, plan.scope);
  const readKeys = new Set(marks.map(m => key(m.book_id, m.chapter)));

  const today = todayIso();
  const dayNumber = today < plan.start_date ? 0 : Math.round((isoToUtc(today) - isoToUtc(plan.start_date)) / DAY_MS) + 1;
  const scheduled = dayNumber <= 0 ? 0 : dayNumber >= plan.days ? slots.length : boundary(slots.length, plan.days, dayNumber);
  const read = slots.filter(s => readKeys.has(key(s.book.id, s.chapter))).length;

  return {
    active: true,
    startDate: plan.start_date,
    endDate: utcToIso(isoToUtc(plan.start_date) + (plan.days - 1) * DAY_MS),
    days: plan.days,
    scope: plan.scope,
    totalChapters: slots.length,
    dayNumber,
    scheduled,
    read,
    behind: Math.max(0, scheduled - read),
    today: dayNumber >= 1 && dayNumber <= plan.days ? dayOf(plan.start_date, plan.days, slots, readKeys, dayNumber) : null,
    viewing: viewDay && viewDay >= 1 && viewDay <= plan.days ? dayOf(plan.start_date, plan.days, slots, readKeys, viewDay) : null,
  };
}

const SCOPE_LABEL: Record<PlanScope, string> = { ALL: '성경 전체', OLD: '구약', NEW: '신약' };

export async function setReadingPlan(days: number, scope: PlanScope, startDate?: string): Promise<ReadingPlan> {
  const uid = await requireUserId();
  if (!(scope in SCOPE_LABEL)) throw invalidInput('범위는 ALL · OLD · NEW 중 하나여야 합니다.');
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw invalidInput('기간은 1~3650일이어야 합니다.');
  const total = slotsFor(await loadBooks(), scope).length;
  if (days > total) {
    throw invalidInput(`기간이 너무 깁니다. ${SCOPE_LABEL[scope]} 은(는) ${total}장이라 최대 ${total}일까지 가능해요.`);
  }
  check(await supabase.from('reading_plans').upsert(
    { user_id: uid, start_date: startDate || todayIso(), days, scope, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' }));
  return getReadingPlan();
}

export async function clearReadingPlan(): Promise<ReadingPlan> {
  const uid = await requireUserId();
  check(await supabase.from('reading_plans').delete().eq('user_id', uid));
  return INACTIVE;
}
