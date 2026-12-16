import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMemberBirthdays, getPreviousWeekly, getRoster, saveNotice, type Notice, type PreviousWeekly } from '../api/notices';
import { getErrorMessage } from '../api/client';
import Modal from '../components/Modal';
import RosterForm from '../components/RosterForm';
import WeeklyPoster from '../components/WeeklyPoster';
import {
  BREAD_ORDER, buildWeekly, cleanEvents, daysBetween, formatBirthdays, mergeBirthdays, nextIn, parseBirthdays, shiftEvents, splitNames,
  sundayOf, upcomingSunday, weeklyTitle, type Roster, type Weekly, type WeeklyEvent, labeledMembers,
} from '../lib/weekly';

type EventLists = Pick<Weekly, 'events' | 'duty'>;

function EventEditor({ title, events, sunday, onChange }: {
  title: string; events: WeeklyEvent[]; sunday: string; onChange: (events: WeeklyEvent[]) => void;
}) {
  const set = (i: number, patch: Partial<WeeklyEvent>) => onChange(events.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const add = () => onChange([...events, { date: events.at(-1)?.date || sunday, title: '', place: '', time: '', desc: '' }]);
  return (
    <section className="form-card weekly-section">
      <div className="section-title">{title}</div>
      {events.map((e, i) => (
        <div className="weekly-event" key={i} role="group" aria-label={`${title} ${i + 1}`}>
          <input className="we-date" type="date" aria-label="날짜" value={e.date} onChange={ev => set(i, { date: ev.target.value })} required />
          <input className="we-title" type="text" aria-label="제목" placeholder="제목" maxLength={40} value={e.title} onChange={ev => set(i, { title: ev.target.value })} required />
          <input className="we-place" type="text" aria-label="장소" placeholder="장소" maxLength={60} value={e.place} onChange={ev => set(i, { place: ev.target.value })} />
          <input className="we-time" type="text" aria-label="시간" placeholder="시간" maxLength={60} value={e.time} onChange={ev => set(i, { time: ev.target.value })} />
          <input className="we-desc" type="text" aria-label="설명" placeholder="설명 (선택)" maxLength={200} value={e.desc} onChange={ev => set(i, { desc: ev.target.value })} />
          <button type="button" className="we-del btn btn-sm btn-secondary" onClick={() => onChange(events.filter((_, j) => j !== i))}>빼기</button>
        </div>
      ))}
      <button type="button" className="btn btn-sm btn-secondary" onClick={add}>+ 추가</button>
    </section>
  );
}

/** 명단·지난 공지를 다 받은 뒤의 입력 화면. 날짜가 바뀌면 부모가 key 로 새로 마운트해 순번을 다시 계산한다. */
function Editor({ notice, date, initial, previous, roster, onDate, onClose }: {
  notice: Notice | null;
  date: string;
  initial: Weekly;
  previous: PreviousWeekly | null;
  roster: Roster;
  onDate: (date: string, events: EventLists) => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [w, setW] = useState(initial);
  const [members, setMembers] = useState(() => initial.meal.members.join(', '));
  const [bdThis, setBdThis] = useState(() => formatBirthdays(initial.birthdays.this));
  const [bdNext, setBdNext] = useState(() => formatBirthdays(initial.birthdays.next));
  const [pinned, setPinned] = useState(notice?.pinned ?? false);
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: (weekly: Weekly) => saveNotice(notice?.id ?? null, { title: weeklyTitle(date), body: '', pinned, weekly, week_date: date }),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['notices'] }), qc.invalidateQueries({ queryKey: ['previous-weekly'] })]);
      onClose();
    },
    onError: e => setError(getErrorMessage(e)),
  });

  const thisWeek = parseBirthdays(bdThis);
  const nextWeek = parseBirthdays(bdNext);
  const result: Weekly = {
    ...w,
    events: cleanEvents(w.events),
    duty: cleanEvents(w.duty),
    meal: { team: w.meal.team.trim(), members: splitNames(members) },
    birthdays: { this: thisWeek.items, next: nextWeek.items },
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = thisWeek.badLine ?? nextWeek.badLine;
    if (bad) { setError(`생일 "${bad}" 줄을 "이름 12/09" 처럼 써 주세요.`); return; }
    setError('');
    save.mutate(result);
  };

  const setTeam = (team: string) => {
    setW({ ...w, meal: { ...w.meal, team }, dishes: team && `식조 ${team}` });
    const found = roster.mealTeams.find(t => t.team === team);
    if (found || !team) setMembers(labeledMembers(found).join(', '));
  };
  const loadPrevious = () => {
    if (!previous) return;
    const days = daysBetween(previous.week_date, date);
    setW({ ...w, events: shiftEvents(previous.weekly.events, days), duty: shiftEvents(previous.weekly.duty, days) });
  };
  const hasEvents = w.events.length > 0 || w.duty.length > 0;

  return (
    <form onSubmit={handleSubmit}>
      <section className="form-card weekly-section weekly-date">
        <div className="form-group">
          <label htmlFor="w-date">주일 날짜</label>
          <input id="w-date" type="date" value={date} disabled={!!notice} required
            onChange={e => { if (e.target.value) onDate(sundayOf(e.target.value), w); }} />
        </div>
        {!notice && previous && !hasEvents && (
          <button type="button" className="btn btn-secondary" onClick={loadPrevious}>지난 공지 행사 불러오기</button>
        )}
      </section>

      <EventEditor title="주요행사" events={w.events} sunday={date} onChange={events => setW({ ...w, events })} />
      <EventEditor title="주요충성" events={w.duty} sunday={date} onChange={duty => setW({ ...w, duty })} />

      <section className="form-card weekly-section">
        <div className="section-title">당번 · 생일자</div>
        {!notice && <p className="muted weekly-hint">당번은 지난 공지 다음 순서로, 생일자는 주일 날짜에 맞춰 채웠어요. 다르면 고쳐 주세요. 비우면 포스터에서 빠져요.</p>}
        <div className="weekly-grid">
          <div className="form-group">
            <label htmlFor="w-team">다음 식조</label>
            <input id="w-team" list="w-teams" value={w.meal.team} maxLength={20} onChange={e => setTeam(e.target.value)} />
            <datalist id="w-teams">{roster.mealTeams.map(t => <option key={t.team} value={t.team} />)}</datalist>
          </div>
          <div className="form-group">
            <label htmlFor="w-members">식조 조원</label>
            <input id="w-members" type="text" value={members} maxLength={200} onChange={e => setMembers(e.target.value)} />
          </div>
          <div className="form-group">
            <label htmlFor="w-dishes">다음 설거지</label>
            <input id="w-dishes" type="text" value={w.dishes} maxLength={40} onChange={e => setW({ ...w, dishes: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="w-bread">지금 빵배부</label>
            <select id="w-bread" value={w.bread.now}
              onChange={e => setW({ ...w, bread: { now: e.target.value, next: nextIn(BREAD_ORDER, e.target.value, '') } })}>
              <option value="">없음</option>
              {BREAD_ORDER.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="w-box">리빙박스 지금 순번</label>
            <input id="w-box" list="w-boxes" value={w.livingbox.now} maxLength={40}
              onChange={e => setW({ ...w, livingbox: { now: e.target.value, next: nextIn(roster.livingbox, e.target.value, w.livingbox.next) } })} />
            <datalist id="w-boxes">{roster.livingbox.map(n => <option key={n} value={n} />)}</datalist>
          </div>
          <div className="form-group">
            <label htmlFor="w-box-next">리빙박스 다음 순번</label>
            <input id="w-box-next" type="text" value={w.livingbox.next} maxLength={40}
              onChange={e => setW({ ...w, livingbox: { ...w.livingbox, next: e.target.value } })} />
          </div>
          <div className="form-group">
            <label htmlFor="w-bd-this">금주 생일자</label>
            <textarea id="w-bd-this" className="member-input" rows={2} value={bdThis} placeholder="이름 12/09" onChange={e => setBdThis(e.target.value)} />
          </div>
          <div className="form-group">
            <label htmlFor="w-bd-next">다음주 생일자</label>
            <textarea id="w-bd-next" className="member-input" rows={2} value={bdNext} placeholder="이름 12/16" onChange={e => setBdNext(e.target.value)} />
          </div>
        </div>
      </section>

      <div className="section-title">미리보기</div>
      <div className="weekly-preview"><WeeklyPoster date={date} weekly={result} /></div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="weekly-actions">
        <label className="auth-remember">
          <input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} />
          <span>맨 위에 고정</span>
        </label>
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? '저장 중...' : '저장'}</button>
      </div>
    </form>
  );
}

/** 주간 공지 쓰기(notice 없음)·고치기. 순번은 지난 공지와 명단으로 자동 계산한다. */
export default function WeeklyNoticeForm({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  const [date, setDate] = useState(() => notice?.week_date ?? upcomingSunday());
  // 날짜를 바꿔도 이미 적은 행사는 같은 요일로 옮겨 남긴다.
  const [draft, setDraft] = useState<EventLists | null>(null);
  const [rosterOpen, setRosterOpen] = useState(false);
  const roster = useQuery({ queryKey: ['roster'], queryFn: getRoster, gcTime: 0 }); // 식조장도 편성을 바꾸므로 열 때마다 새로 받는다
  const birthdays = useQuery({ queryKey: ['member-birthdays'], queryFn: getMemberBirthdays, gcTime: 0, enabled: !notice });
  const previous = useQuery({ queryKey: ['previous-weekly', date], queryFn: () => getPreviousWeekly(date) });
  const failed = roster.error ?? previous.error;

  // 회원관리 생일을 못 받아도 공지는 쓸 수 있게 명단의 생일만으로 채운다
  const loading = !roster.data || previous.data === undefined || (!notice && birthdays.isPending);

  const changeDate = (next: string, current: EventLists) => {
    const days = daysBetween(date, next);
    setDraft({ events: shiftEvents(current.events, days), duty: shiftEvents(current.duty, days) });
    setDate(next);
  };

  return (
    <div className="notices-page">
      <div className="page-hero notices-head">
        <h1>{notice ? '주간 공지 수정' : '주간 공지 쓰기'}</h1>
        <button type="button" className="btn btn-secondary" disabled={!roster.data} onClick={() => setRosterOpen(true)}>명단 관리</button>
      </div>
      {failed && (
        <>
          <div className="alert alert-error" role="alert">{getErrorMessage(failed)}</div>
          <button type="button" className="btn btn-secondary" onClick={onClose}>돌아가기</button>
        </>
      )}
      {birthdays.isError && <div className="alert alert-error" role="alert">회원관리의 생일을 불러오지 못해 명단 관리에 적은 생일만 채웠어요.</div>}
      {!failed && loading && <div className="muted">불러오는 중...</div>}
      {!failed && !loading && roster.data && previous.data !== undefined && (
        <Editor
          key={date}
          notice={notice}
          date={date}
          initial={notice?.weekly ?? { ...buildWeekly(date, previous.data?.weekly ?? null, {
            ...roster.data, birthdays: mergeBirthdays(roster.data.birthdays, birthdays.data ?? []),
          }), ...draft }}
          previous={previous.data}
          roster={roster.data}
          onDate={changeDate}
          onClose={onClose}
        />
      )}
      <Modal open={rosterOpen} title="명단 관리" onClose={() => setRosterOpen(false)}>
        {roster.data && <RosterForm roster={roster.data} onClose={() => setRosterOpen(false)} />}
      </Modal>
    </div>
  );
}
