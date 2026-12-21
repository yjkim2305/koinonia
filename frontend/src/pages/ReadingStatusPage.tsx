import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getBooks, progressPercent, todayIso } from '../api/bible';
import { getErrorMessage } from '../api/client';
import { getReadingStatus } from '../api/readingStatus';
import { buildGroupPlan } from '../lib/groupReading';
import { ALL_DEPTS, groupByDept } from '../lib/members';
import {
  FIRST_WEEK, LAST_WEEK, addDays, agoLabel, memberReading, monthOf, periodLabel, reachedLabel, weekOf,
  type MemberReading, type PeriodProgress,
} from '../lib/readingStatus';
import { CARE_DEPTS } from '../lib/titles';

const TOTAL_CHAPTERS = 1189;

function PeriodCell({ label, p }: { label: string; p: PeriodProgress }) {
  const percent = progressPercent(p.read, p.total);
  return (
    <div className={`rs-period${p.done ? ' done' : ''}`}>
      <div className="rs-period-head">
        <span>{label}</span>
        <b>{p.total === 0 ? '—' : p.done ? '다 읽음 ✓' : `${p.read}/${p.total}장`}</b>
      </div>
      <div className="rs-bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
    </div>
  );
}

function PaceBadge({ m }: { m: MemberReading }) {
  if (!m.row.active) return <span className="rs-badge off">첫 로그인 전</span>;
  if (m.pace === 'BEFORE') return <span className="rs-badge off">시작 전</span>;
  if (m.pace === 'OK') return <span className="rs-badge ok">잘 따라와요</span>;
  return <span className="rs-badge late">{m.behind}장 밀림</span>;
}

/**
 * 성경읽기 현황 — 회장, 1부·2부·3부로 묶어 회원마다
 * 성경을 어디까지 읽었는지, 기관읽기표를 따라오는지, 고른 주·그 달 읽기를 다 읽었는지 본다.
 * 읽은 기록은 회원이 성경·기관읽기표에서 읽음 표시한 것이다.
 */
export default function ReadingStatusPage() {
  const today = todayIso();
  const [dept, setDept] = useState(ALL_DEPTS);
  const thisWeek = weekOf(today).from;
  const clampWeek = (from: string) => (from < FIRST_WEEK ? FIRST_WEEK : from > LAST_WEEK ? LAST_WEEK : from);
  const [weekFrom, setWeekFrom] = useState(() => clampWeek(thisWeek));

  const books = useQuery({ queryKey: ['bible', 'books'], queryFn: getBooks, staleTime: Infinity });
  const status = useQuery({ queryKey: ['bible', 'status'], queryFn: getReadingStatus, staleTime: 0, refetchOnWindowFocus: true });
  const plan = useMemo(() => (books.data ? buildGroupPlan(books.data) : []), [books.data]);

  const isThisWeek = weekFrom === thisWeek;
  const week = weekOf(weekFrom);
  // 이번 주면 오늘이 든 달, 지난 주면 그 주 토요일이 든 달을 본다
  const month = monthOf(isThisWeek ? today : week.to);
  const monthNo = Number(month.from.slice(5, 7));

  const rows = books.data && status.data ? status.data.map(r => memberReading(r, plan, books.data, today, week, month)) : [];
  const groups = groupByDept(rows.map(m => ({ ...m, dept: m.row.dept, position: m.row.position })), dept);

  const error = books.error ?? status.error;
  return (
    <div className="members-page reading-status">
      <div className="page-hero">
        <div>
          <h1>성경읽기 현황</h1>
          <p>회원이 성경·기관읽기표에서 읽음 표시한 것으로 세요.</p>
        </div>
        <Link className="btn btn-secondary" to="/bible/group">기관읽기표 →</Link>
      </div>

      <div className="segment" role="group" aria-label="부">
        {[ALL_DEPTS, ...CARE_DEPTS].map(name => <button key={name} type="button" aria-pressed={dept === name} onClick={() => setDept(name)}>{name}</button>)}
      </div>

      <div className="card rs-week">
        <button className="btn btn-sm btn-secondary" disabled={weekFrom <= FIRST_WEEK} onClick={() => setWeekFrom(clampWeek(addDays(weekFrom, -7)))} aria-label="이전 주">‹</button>
        <div className="rs-week-title">
          {isThisWeek && <b>이번 주</b>} {periodLabel(week)} · {monthNo}월
          {!isThisWeek && <button type="button" className="group-cal-today-btn" onClick={() => setWeekFrom(clampWeek(thisWeek))}>이번 주</button>}
        </div>
        <button className="btn btn-sm btn-secondary" disabled={weekFrom >= clampWeek(thisWeek)} onClick={() => setWeekFrom(clampWeek(addDays(weekFrom, 7)))} aria-label="다음 주">›</button>
      </div>

      {error && <div className="alert alert-error" role="alert">{getErrorMessage(error)}</div>}
      {!error && (books.isPending || status.isPending) && <div className="muted">불러오는 중...</div>}
      {status.isSuccess && groups.length === 0 && <div className="list-card block"><div className="list-empty">볼 수 있는 회원이 없어요.</div></div>}

      {groups.map(g => {
        const weekDone = g.members.filter(m => m.week.done).length;
        const behind = g.members.filter(m => m.pace === 'BEHIND').length;
        return (
          <section key={g.name} className="block">
            <div className="block-head">
              <h2 className="section-title">{g.name}</h2>
              <span className="contact-count">
                {isThisWeek ? '이번 주' : '그 주'} 다 읽음 {weekDone}/{g.members.length}명{behind > 0 && ` · 밀림 ${behind}명`}
              </span>
            </div>
            <div className="list-card">
              {g.members.map(m => (
                <div key={m.row.id} className="rs-item">
                  <div className="rs-head">
                    <span className="contact-name">{m.row.name}</span>
                    {m.row.position && <span className="contact-position">{m.row.position}</span>}
                    <PaceBadge m={m} />
                  </div>
                  <div className="rs-line">
                    <span>통독 <b>{progressPercent(m.readCount, TOTAL_CHAPTERS)}%</b> ({m.readCount}장)</span>
                    <span>최근 {m.lastLabel ? <>{m.lastLabel} <span className="muted">{agoLabel(m.row.last_read_at, today)}</span></> : '기록 없음'}</span>
                  </div>
                  <div className="rs-line">
                    {m.reachedDay
                      ? <span>기관읽기 <b>{reachedLabel(m.reachedDay)}</b>까지 다 읽음</span>
                      : <span className="muted">기관읽기 첫날 분량을 아직 다 못 읽었어요</span>}
                  </div>
                  <div className="rs-periods">
                    <PeriodCell label={isThisWeek ? '이번 주' : '그 주'} p={m.week} />
                    <PeriodCell label={`${monthNo}월`} p={m.month} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
