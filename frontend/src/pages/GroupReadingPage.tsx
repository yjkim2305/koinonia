import { useMemo, useRef, useState, type TouchEvent } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getBooks, getReadingProgress, setChaptersRead, todayIso, type ReadingProgress } from '../api/bible';
import { getErrorMessage } from '../api/client';
import {
  GROUP_PLAN_END, GROUP_PLAN_START, buildGroupPlan, segmentLabel, toIso, type PlanDay,
} from '../lib/groupReading';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function monthKey(iso: string): string {
  return iso.slice(0, 7); // YYYY-MM
}

function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return toIso(d).slice(0, 7);
}

/** 그 달 달력 칸 — 일요일부터 시작, 앞뒤 빈 칸은 null. */
function monthCells(key: string): (string | null)[] {
  const [y, m] = key.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = Array(first.getDay()).fill(null);
  for (let d = 1; d <= last; d++) cells.push(toIso(new Date(y, m - 1, d)));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** 읽은 장 표시는 개인 읽기표와 같은 기록을 쓴다 — 어느 쪽에서 표시해도 같이 바뀐다. */
function isDayRead(day: PlanDay, progress: ReadingProgress | undefined): boolean {
  if (!progress || day.chapters.length === 0) return false;
  const read = new Map(progress.books.map(b => [b.abbr, new Set(b.readChapters)]));
  return day.chapters.every(c => read.get(c.abbr)?.has(c.chapter));
}

/**
 * 기관 성경읽기표 — 2026.12.21 ~ 2027.11.6, 신약 → 구약 순서.
 * 날짜마다 읽을 범위를 달력에 적어 둔다.
 */
export default function GroupReadingPage() {
  const qc = useQueryClient();
  const today = todayIso();
  const { data: books, error } = useQuery({ queryKey: ['bible', 'books'], queryFn: getBooks, staleTime: Infinity });
  const { data: progress } = useQuery({ queryKey: ['bible', 'reading'], queryFn: getReadingProgress });

  const plan = useMemo(() => (books ? buildGroupPlan(books) : []), [books]);
  const byDate = useMemo(() => new Map(plan.map(d => [d.date, d])), [plan]);

  const firstMonth = monthKey(GROUP_PLAN_START);
  const lastMonth = monthKey(GROUP_PLAN_END);
  const clamp = (key: string) => (key < firstMonth ? firstMonth : key > lastMonth ? lastMonth : key);
  const [month, setMonth] = useState(() => clamp(monthKey(today)));
  const [selected, setSelected] = useState<string>(() =>
    (today < GROUP_PLAN_START ? GROUP_PLAN_START : today > GROUP_PLAN_END ? GROUP_PLAN_END : today));

  const markMutation = useMutation({
    mutationFn: async ({ day, read }: { day: PlanDay; read: boolean }) => {
      const byBook = new Map<string, number[]>();
      day.chapters.forEach(c => byBook.set(c.abbr, [...(byBook.get(c.abbr) ?? []), c.chapter]));
      let updated: ReadingProgress | undefined;
      for (const [abbr, chapters] of byBook) updated = await setChaptersRead(abbr, chapters, read);
      return updated;
    },
    onSuccess: (updated) => { if (updated) qc.setQueryData(['bible', 'reading'], updated); },
  });

  const detailRef = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const goMonth = (delta: number) => setMonth(cur => clamp(shiftMonth(cur, delta)));

  /** 폰에서는 상세 카드가 달력 아래로 밀려 있다 — 고르면 보이는 데까지만 살짝 내려 준다. */
  const selectDay = (iso: string) => {
    setSelected(iso);
    requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  };

  const goToday = () => {
    setMonth(clamp(monthKey(today)));
    if (today >= GROUP_PLAN_START && today <= GROUP_PLAN_END) setSelected(today);
  };

  /** 좌우로 밀어 달을 넘긴다. 세로 스크롤과 헷갈리지 않게 가로로 확실히 민 것만 받는다. */
  const onTouchStart = (e: TouchEvent) => {
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) goMonth(dx < 0 ? 1 : -1);
  };

  if (error) return <div className="alert alert-error">{getErrorMessage(error)}</div>;
  if (!books) return <div className="empty-state">불러오는 중…</div>;

  const doneCount = progress ? plan.filter(d => isDayRead(d, progress)).length : 0;
  const todayPlan = byDate.get(today);
  const selectedDay = byDate.get(selected);
  const selectedRead = selectedDay ? isDayRead(selectedDay, progress) : false;
  const [y, m] = month.split('-').map(Number);

  return (
    <div className="bible-page">
      <div className="page-hero">
        <div>
          <h1>기관읽기표</h1>
          <p>2026.12.21 ~ 2027.11.6 · 마태복음부터 신약, 이어서 구약을 읽어요.</p>
        </div>
        <Link className="btn btn-secondary" to="/bible">성경 읽기 →</Link>
      </div>

      <div className="card group-reading-summary">
        <div>
          <div className="group-reading-summary-label">
            {todayPlan ? `오늘 · ${todayPlan.dayNumber}일째` : today < GROUP_PLAN_START ? '12월 21일 시작' : '읽기표 기간 끝'}
          </div>
          <div className="group-reading-summary-main">
            {todayPlan ? todayPlan.segments.map(s => segmentLabel(s, true)).join(', ') : `총 ${plan.length}일`}
          </div>
        </div>
        <div className="group-reading-summary-count">
          <strong>{doneCount}</strong> / {plan.length}일
        </div>
      </div>

      <div className="card group-cal" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="group-cal-head">
          <button className="btn btn-sm btn-secondary" disabled={month <= firstMonth}
            onClick={() => goMonth(-1)} aria-label="이전 달">‹</button>
          <div className="group-cal-title">
            {y}년 {m}월
            {month !== clamp(monthKey(today)) && (
              <button type="button" className="group-cal-today-btn" onClick={goToday}>오늘</button>
            )}
          </div>
          <button className="btn btn-sm btn-secondary" disabled={month >= lastMonth}
            onClick={() => goMonth(1)} aria-label="다음 달">›</button>
        </div>

        <div className="group-cal-grid">
          {WEEKDAYS.map((w, i) => (
            <div key={w} className={`group-cal-weekday${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}`}>{w}</div>
          ))}
          {monthCells(month).map((iso, i) => {
            if (!iso) return <div key={`e${i}`} className="group-cal-cell empty" />;
            const day = byDate.get(iso);
            const read = day ? isDayRead(day, progress) : false;
            const cls = [
              'group-cal-cell',
              !day && 'off',
              iso === today && 'today',
              iso === selected && 'selected',
              read && 'read',
              i % 7 === 0 && 'sun',
            ].filter(Boolean).join(' ');
            return (
              <button key={iso} type="button" className={cls} disabled={!day} onClick={() => selectDay(iso)}>
                <span className="group-cal-date">{Number(iso.slice(8))}{read && <span className="group-cal-check">✓</span>}</span>
                {day && (
                  <span className="group-cal-range">
                    {day.segments.map(s => (
                      <span key={s.abbr + s.from} className="group-cal-seg">
                        <b>{s.abbr}</b> <span>{s.from === s.to ? s.from : `${s.from}-${s.to}`}</span>
                      </span>
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {selectedDay && (
        <div ref={detailRef} className="card group-day">
          <div className="group-day-head">
            <div>
              <div className="group-day-date">
                {Number(selected.slice(5, 7))}월 {Number(selected.slice(8))}일 ({WEEKDAYS[new Date(`${selected}T00:00`).getDay()]}) · {selectedDay.dayNumber}일째
              </div>
              <div className="group-day-count">{selectedDay.chapters.length}장</div>
            </div>
            <button className={`btn btn-sm ${selectedRead ? 'btn-secondary' : 'btn-primary'}`}
              disabled={markMutation.isPending}
              onClick={() => markMutation.mutate({ day: selectedDay, read: !selectedRead })}>
              {selectedRead ? '읽음 취소' : '다 읽었어요'}
            </button>
          </div>
          <div className="group-day-links">
            {selectedDay.segments.map(s => (
              <Link key={s.abbr + s.from} className="rank-chip group-day-link"
                to={`/bible/${encodeURIComponent(s.abbr)}/${s.from}`}>
                {segmentLabel(s, true)}
              </Link>
            ))}
          </div>
          {markMutation.error && (
            <div className="alert alert-error" style={{ marginTop: 10 }}>{getErrorMessage(markMutation.error)}</div>
          )}
        </div>
      )}
    </div>
  );
}
