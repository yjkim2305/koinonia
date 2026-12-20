import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getBooks, getReadingProgress, todayIso } from '../api/bible';
import { bannerDay, buildGroupPlan, segmentLabel, type PlanChapter } from './groupReading';

export interface GroupToday {
  /** 읽을 범위 ("마태복음 4-7") */
  label: string;
  /** 기간 시작 전 — 첫날을 미리 보여주는 중 */
  upcoming: boolean;
  dateLabel: string;
  chapters: PlanChapter[];
  readCount: number;
  allRead: boolean;
  /** 지금 보는 장이 그날 범위의 몇 번째인지(0부터). 범위 밖이면 -1 */
  index: number;
  /** 그날 범위에서 아직 안 읽은 첫 장 (다 읽었으면 첫 장) */
  firstUnread: PlanChapter;
  /** 범위 안에서 지금 장 다음 장. 마지막이거나 범위 밖이면 null — 계 22 → 창 1 처럼 권 순서가 끊겨도 이어 준다 */
  nextInRange: PlanChapter | null;
}

/**
 * 성경 화면용 기관읽기표 오늘치. 읽음 기록은 개인 읽기표와 같은 캐시를 본다.
 */
export function useGroupToday(current: { abbr: string; chapter: number } | null): GroupToday | null {
  const { data: books } = useQuery({ queryKey: ['bible', 'books'], queryFn: getBooks, staleTime: Infinity });
  const { data: progress } = useQuery({ queryKey: ['bible', 'reading'], queryFn: getReadingProgress });
  const plan = useMemo(() => (books ? buildGroupPlan(books) : []), [books]);
  const target = bannerDay(plan, todayIso());
  if (!target) return null;

  const { day, upcoming } = target;
  const read = new Map(progress?.books.map(b => [b.abbr, new Set(b.readChapters)]) ?? []);
  const isRead = (c: PlanChapter) => !!read.get(c.abbr)?.has(c.chapter);
  const readCount = day.chapters.filter(isRead).length;
  const index = current ? day.chapters.findIndex(c => c.abbr === current.abbr && c.chapter === current.chapter) : -1;
  const [, m, d] = day.date.split('-').map(Number);

  return {
    label: day.segments.map(s => segmentLabel(s, true)).join(', '),
    upcoming,
    dateLabel: `${m}/${d}`,
    chapters: day.chapters,
    readCount,
    allRead: readCount === day.chapters.length,
    index,
    firstUnread: day.chapters.find(c => !isRead(c)) ?? day.chapters[0],
    nextInRange: index >= 0 && index < day.chapters.length - 1 ? day.chapters[index + 1] : null,
  };
}
