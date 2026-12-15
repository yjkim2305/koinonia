import type { ReactNode } from 'react';
import { WEEKDAYS, weekLabel, weekOfMonth, weekday, type Birthday, type Weekly, type WeeklyEvent } from '../lib/weekly';
import './WeeklyPoster.css';

const ORG = '52남전도회';
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** '2026-12-13' · '12-13' → '12.13' */
const dot = (date: string) => date.slice(-5).replace('-', '.');

const ICONS = {
  cross: <path d="M12 3v18M7 8h10" />,
  place: <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  time: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  events: <><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M8 14h2M14 14h2M8 17h2" /></>,
  duty: <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z" />,
  dishes: <><circle cx="12" cy="13" r="7.5" /><circle cx="12" cy="13" r="3.5" /><path d="M8 3.5c.6.8.6 1.7 0 2.5M12 2.5c.6.8.6 1.7 0 2.5M16 3.5c.6.8.6 1.7 0 2.5" /></>,
  livingbox: <><path d="M3.5 8.5 12 4l8.5 4.5v9L12 22l-8.5-4.5z" /><path d="M3.5 8.5 12 13l8.5-4.5M12 13v9" /></>,
  meal: <><path d="M6 3v7a2 2 0 0 0 4 0V3M8 10v11" /><path d="M17 21V3c-2 1.5-3 4-3 7v3h3" /></>,
  bread: <><path d="M5 11.5A3.5 3.5 0 0 1 7 5h10a3.5 3.5 0 0 1 2 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19z" /><path d="M10 9.5v2M14 9.5v2" /></>,
  birthdays: <><path d="M4 21h16M5 21v-8.5a1.5 1.5 0 0 1 1.5-1.5h11a1.5 1.5 0 0 1 1.5 1.5V21" /><path d="M5 15.5c1.2 1 2.3 1 3.5 0s2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0" /><path d="M12 11V8M12 5.5c.9-.8.9-1.7 0-2.5-.9.8-.9 1.7 0 2.5z" /></>,
};
type IconKey = keyof typeof ICONS;

function Svg({ name }: { name: IconKey }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function No({ n }: { n: number }) {
  return <span className="n en">{String(n).padStart(2, '0')}</span>;
}

function Heading({ icon, tone = '', n, title, extra }: { icon: IconKey; tone?: string; n: number; title: string; extra?: ReactNode }) {
  return <div className="sh"><span className={`ic ${tone}`}><Svg name={icon} /></span><No n={n} /><h3>{title}</h3>{extra}</div>;
}

/** 같은 날짜는 한 줄로 묶고 1·2·3 번호를 붙인다. */
function EventRows({ events }: { events: WeeklyEvent[] }) {
  const groups: WeeklyEvent[][] = [];
  for (const e of events) {
    const last = groups.at(-1);
    if (last && last[0].date === e.date) last.push(e);
    else groups.push([e]);
  }
  return groups.map((rows, g) => {
    const wd = weekday(rows[0].date);
    const multi = rows.length > 1;
    return (
      <div className="row" key={g}>
        <div className="d">
          <span className="md en">{dot(rows[0].date)}</span>
          <span className={`wd ${wd === 0 || wd === 6 ? 'weekend' : ''}`}>{wd === 0 ? '주일' : WEEKDAYS[wd]}</span>
        </div>
        <div className="items">
          {rows.map((e, i) => (
            <div key={i}>
              <div className="tl">
                {multi && <span className="no en">{i + 1}</span>}
                <div className="t">{e.title}</div>
                {(e.place || e.time) && (
                  <div className="meta">
                    {e.place && <span className="mi"><Svg name="place" /><span className="lb">장소</span><span>{e.place}</span></span>}
                    {e.time && <span className="mi time"><Svg name="time" /><span className="lb">시간</span><span>{e.time}</span></span>}
                  </div>
                )}
              </div>
              {e.desc && <div className={`desc ${multi ? 'indent' : ''}`}>{e.desc}</div>}
            </div>
          ))}
        </div>
      </div>
    );
  });
}

function Card({ icon, tone = '', n, title, children }: { icon: IconKey; tone?: string; n: number; title: string; children: ReactNode }) {
  return (
    <div className={`c ${tone}`}>
      <span className={`ic ${tone}`}><Svg name={icon} /></span>
      <div className="hl"><No n={n} /><span className="k">{title}</span></div>
      {children}
    </div>
  );
}

/** "3조" → 큰 숫자 3 + 조. 그런 모양이 아니면 글자 그대로. */
function BigNumber({ value, unit }: { value: string; unit: string }) {
  const num = value.endsWith(unit) ? value.slice(0, -unit.length).trim() : '';
  return (
    <div className="team">
      {/^[\d,]+$/.test(num)
        ? <><span className="num en">{num}</span><span className="jo">{unit}</span></>
        : <span className="raw">{value}</span>}
    </div>
  );
}

function People({ items }: { items: Birthday[] }) {
  if (items.length === 0) return <div className="none">없음</div>;
  return items.map((p, i) => <div className="p" key={i}><span className="nm">{p.name}</span><span className="dt en">{dot(p.date)}</span></div>);
}

/**
 * 주간 공지 포스터. 화면에서는 폭에 맞춰 줄고, 이미지로 저장할 때는 1080px 폭(className="export")으로 그린다.
 * 내용이 없는 칸은 빠지고 번호가 당겨진다.
 */
export default function WeeklyPoster({ date, weekly, className = '' }: { date: string; weekly: Weekly; className?: string }) {
  const { events, duty, dishes, livingbox, meal, bread, birthdays } = weekly;
  const visible: [string, boolean][] = [
    ['events', events.length > 0], ['duty', duty.length > 0], ['dishes', !!dishes], ['livingbox', !!livingbox.now],
    ['meal', !!meal.team], ['bread', !!bread.now], ['birthdays', birthdays.this.length + birthdays.next.length > 0],
  ];
  const shown = visible.filter(([, on]) => on).map(([key]) => key);
  const n = (key: string) => shown.indexOf(key) + 1;
  const cards = ['dishes', 'livingbox', 'meal', 'bread'].filter(k => shown.includes(k)).length;

  return (
    <div className={`poster-wrap ${className}`}>
      <div className="poster">
        <div className="top">
          <div className="org"><Svg name="cross" />{ORG}</div>
          <div className="tag en">WEEKLY NOTICE</div>
        </div>
        <div className="hero">
          <div className="left">
            <div className="eyebrow">{weekLabel(date)}</div>
            <div className="title">주간 공지</div>
          </div>
          <div className="right">
            <div className="dlabel en">SUNDAY · 주일</div>
            <div className="dnum en">{dot(date)}</div>
          </div>
        </div>

        {events.length > 0 && <section><Heading icon="events" n={n('events')} title="주요행사" /><EventRows events={events} /></section>}
        {duty.length > 0 && <section><Heading icon="duty" n={n('duty')} title="주요충성" /><EventRows events={duty} /></section>}

        {cards > 0 && (
          <section className={`roster cols-${cards === 4 ? 2 : cards}`}>
            {dishes && (
              <Card icon="dishes" n={n('dishes')} title="설거지 당번">
                <span className="tk">다음 설거지</span><div className="names">{dishes}</div>
              </Card>
            )}
            {livingbox.now && (
              <Card icon="livingbox" n={n('livingbox')} title="리빙박스 정리">
                <span className="tk">지금 순번</span><div className="names">{livingbox.now}</div>
                {livingbox.next && <div className="turn-next"><span className="tk">다음 순번</span><div className="nx">{livingbox.next}</div></div>}
              </Card>
            )}
            {meal.team && (
              <Card icon="meal" tone="gold" n={n('meal')} title="식조">
                <span className="tk">다음 식조</span><BigNumber value={meal.team} unit="조" />
                {meal.members.length > 0 && <div className="sub">{meal.members.join(' · ')}</div>}
              </Card>
            )}
            {bread.now && (
              <Card icon="bread" tone="warm" n={n('bread')} title="빵배부">
                <span className="tk">지금 빵배부</span><BigNumber value={bread.now} unit="부" />
                {bread.next && <div className="sub">다음 주 · {bread.next}</div>}
              </Card>
            )}
          </section>
        )}

        {shown.includes('birthdays') && (
          <section>
            <Heading icon="birthdays" tone="warm" n={n('birthdays')} title="생일자" extra={<span className="hb en">HAPPY BIRTHDAY</span>} />
            <div className="bgrid">
              <div className="bthis"><div className="bh"><span className="k">금주</span><span className="e en">THIS WEEK</span></div><People items={birthdays.this} /></div>
              <div className="bnext"><div className="bh"><span className="k">다음주</span><span className="e en">NEXT WEEK</span></div><People items={birthdays.next} /></div>
            </div>
          </section>
        )}

        <div className="foot en">
          <span>WEEKLY NOTICE</span>
          <span>{date.slice(0, 4)} · {MONTHS[Number(date.slice(5, 7)) - 1]} · WEEK {weekOfMonth(date)}</span>
        </div>
      </div>
    </div>
  );
}
