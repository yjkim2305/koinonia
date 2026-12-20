import type { BibleBook } from '../api/bible';

/**
 * 기관 성경읽기표 — 모두가 같은 날 같은 곳을 읽는 고정 계획.
 *
 * 신약(마태복음~요한계시록)을 먼저, 이어서 구약(창세기~말라기)을 읽는다.
 * 기간 안의 날마다 장 수를 고르게 나눈다(하루 3~4장).
 */
export const GROUP_PLAN_START = '2026-12-21';
export const GROUP_PLAN_END = '2027-11-06';

export interface PlanChapter {
  abbr: string;
  name: string;
  chapter: number;
}

export interface PlanSegment {
  abbr: string;
  name: string;
  from: number;
  to: number;
}

export interface PlanDay {
  date: string; // YYYY-MM-DD
  dayNumber: number; // 1부터
  chapters: PlanChapter[];
  segments: PlanSegment[];
}

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toIso(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** 신약 먼저, 그다음 구약 — 권 순서대로 모든 장을 한 줄로 편다. */
function orderedChapters(books: BibleBook[]): PlanChapter[] {
  const sorted = [...books].sort((a, b) => a.id - b.id);
  const ordered = [...sorted.filter(b => b.testament === 'NEW'), ...sorted.filter(b => b.testament === 'OLD')];
  return ordered.flatMap(b =>
    Array.from({ length: b.chapterCount }, (_, i) => ({ abbr: b.abbr, name: b.name, chapter: i + 1 })));
}

/** 같은 권의 연속된 장을 한 묶음으로. */
function toSegments(chapters: PlanChapter[]): PlanSegment[] {
  const segments: PlanSegment[] = [];
  for (const c of chapters) {
    const last = segments[segments.length - 1];
    if (last && last.abbr === c.abbr && last.to + 1 === c.chapter) last.to = c.chapter;
    else segments.push({ abbr: c.abbr, name: c.name, from: c.chapter, to: c.chapter });
  }
  return segments;
}

export function buildGroupPlan(books: BibleBook[]): PlanDay[] {
  const chapters = orderedChapters(books);
  const start = parseIso(GROUP_PLAN_START);
  const end = parseIso(GROUP_PLAN_END);
  const dates: string[] = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) dates.push(toIso(d));

  const total = chapters.length;
  const days = dates.length;
  return dates.map((date, i) => {
    const slice = chapters.slice(Math.floor((i * total) / days), Math.floor(((i + 1) * total) / days));
    return { date, dayNumber: i + 1, chapters: slice, segments: toSegments(slice) };
  });
}

/** "마 1-4", "마 28 · 막 1-2" */
export function segmentLabel(s: PlanSegment, useName = false): string {
  const book = useName ? s.name : s.abbr;
  return s.from === s.to ? `${book} ${s.from}` : `${book} ${s.from}-${s.to}`;
}

/**
 * 성경 화면에 띄울 날 — 기간 중이면 오늘, 시작 전이면 첫날(미리 보기), 끝났으면 없음.
 */
export function bannerDay(plan: PlanDay[], today: string): { day: PlanDay; upcoming: boolean } | null {
  if (plan.length === 0 || today > GROUP_PLAN_END) return null;
  if (today < GROUP_PLAN_START) return { day: plan[0], upcoming: true };
  const day = plan.find(d => d.date === today);
  return day ? { day, upcoming: false } : null;
}
