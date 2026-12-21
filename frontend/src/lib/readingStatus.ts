import type { BibleBook } from '../api/bible';
import type { ReadingStatusRow } from '../api/readingStatus';
import { GROUP_PLAN_END, GROUP_PLAN_START, segmentLabel, toIso, type PlanChapter, type PlanDay } from './groupReading';

/*
 * 성경읽기 현황 계산. 기관읽기표(buildGroupPlan)와 회원의 읽은 장을 맞대어 본다.
 * 읽은 장은 권 번호 × 1000 + 장으로 온다(DB reading_status()).
 */

export const chapterCode = (bookId: number, chapter: number) => bookId * 1000 + chapter;

export interface Period {
  from: string; // YYYY-MM-DD, 포함
  to: string;   // 포함
}

export interface PeriodProgress {
  total: number; // 그 기간 읽기표의 장 수. 0 이면 그 기간에 읽을 것이 없다
  read: number;
  done: boolean;
}

export type PaceState = 'BEFORE' | 'OK' | 'BEHIND';

export interface MemberReading {
  row: ReadingStatusRow;
  /** 성경 전체에서 읽은 장 수 */
  readCount: number;
  /** 최근에 읽은 장. "마태복음 5장" */
  lastLabel: string | null;
  /** 기관읽기표: 첫날부터 빠짐없이 다 읽은 마지막 날. 하루도 못 채웠으면 null */
  reachedDay: PlanDay | null;
  /** 오늘까지 읽었어야 하는 장 수와 그중 안 읽은 장 수 */
  due: number;
  behind: number;
  pace: PaceState;
  week: PeriodProgress;
  month: PeriodProgress;
}

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, days: number): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() + days);
  return toIso(d);
}

/** 그 날이 든 주 — 기관읽기표 달력처럼 일요일부터 토요일까지. */
export function weekOf(iso: string): Period {
  const from = addDays(iso, -parseIso(iso).getDay());
  return { from, to: addDays(from, 6) };
}

export function monthOf(iso: string): Period {
  const d = parseIso(iso);
  return { from: toIso(new Date(d.getFullYear(), d.getMonth(), 1)), to: toIso(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
}

/** 읽기표 기간과 겹치는 주만 고를 수 있다. */
export const FIRST_WEEK = weekOf(GROUP_PLAN_START).from;
export const LAST_WEEK = weekOf(GROUP_PLAN_END).from;

/** "12/20(일) ~ 12/26(토)" 대신 짧게 "12/20 ~ 12/26" */
export function periodLabel(p: Period): string {
  const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8))}`;
  return `${md(p.from)} ~ ${md(p.to)}`;
}

function chaptersIn(plan: PlanDay[], p: Period): PlanChapter[] {
  return plan.filter(d => d.date >= p.from && d.date <= p.to).flatMap(d => d.chapters);
}

/**
 * 한 사람의 현황.
 * @param today 기관 진도(밀린 장)를 셀 기준일
 * @param week·month 다 읽었는지 볼 기간
 */
export function memberReading(row: ReadingStatusRow, plan: PlanDay[], books: BibleBook[], today: string, week: Period, month: Period): MemberReading {
  const read = new Set(row.chapters);
  const idOf = new Map(books.map(b => [b.abbr, b.id]));
  const isRead = (c: PlanChapter) => read.has(chapterCode(idOf.get(c.abbr) ?? 0, c.chapter));
  const progress = (chapters: PlanChapter[]): PeriodProgress => {
    const n = chapters.filter(isRead).length;
    return { total: chapters.length, read: n, done: chapters.length > 0 && n === chapters.length };
  };

  const dueChapters = plan.filter(d => d.date <= today).flatMap(d => d.chapters);
  const behind = dueChapters.filter(c => !isRead(c)).length;
  const firstMissing = plan.findIndex(d => !d.chapters.every(isRead));
  const reachedIndex = firstMissing === -1 ? plan.length - 1 : firstMissing - 1;

  let lastLabel: string | null = null;
  if (row.last_chapter) {
    const book = books[Math.floor(row.last_chapter / 1000) - 1];
    if (book) lastLabel = `${book.name} ${row.last_chapter % 1000}장`;
  }

  return {
    row,
    readCount: read.size,
    lastLabel,
    reachedDay: reachedIndex >= 0 ? plan[reachedIndex] : null,
    due: dueChapters.length,
    behind,
    pace: dueChapters.length === 0 ? 'BEFORE' : behind === 0 ? 'OK' : 'BEHIND',
    week: progress(chaptersIn(plan, week)),
    month: progress(chaptersIn(plan, month)),
  };
}

/** "12/23 · 막 1-3" — 기관읽기표에서 어디까지 따라왔는지. */
export function reachedLabel(day: PlanDay): string {
  return `${Number(day.date.slice(5, 7))}/${Number(day.date.slice(8))} · ${day.segments.map(s => segmentLabel(s)).join(', ')}`;
}

/** 최근 읽은 때. 오늘·어제·N일 전, 한 달이 넘으면 날짜. */
export function agoLabel(at: string | null, today: string): string {
  if (!at) return '';
  const day = toIso(new Date(at));
  const days = Math.round((parseIso(today).getTime() - parseIso(day).getTime()) / 86_400_000);
  if (days <= 0) return '오늘';
  if (days === 1) return '어제';
  if (days < 31) return `${days}일 전`;
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
}
