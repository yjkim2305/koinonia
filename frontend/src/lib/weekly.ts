/**
 * 주간 공지 데이터와 순번 계산.
 * 식조·리빙박스·빵배부는 날짜가 아니라 "지난 주간 공지의 다음 순서"로 정한다(쉰 주가 있어도 순서가 안 밀린다).
 * 날짜는 전부 'YYYY-MM-DD' 문자열, 생일은 연도 없이 'MM-DD'.
 */

export interface WeeklyEvent { date: string; title: string; place: string; time: string; desc: string }
export interface Birthday { name: string; date: string }

/** notices.weekly 에 저장되는 모양. 빈 값이면 포스터에서 그 칸이 빠진다. */
export interface Weekly {
  events: WeeklyEvent[];
  duty: WeeklyEvent[];
  meal: { team: string; members: string[] };
  dishes: string;
  livingbox: { now: string; next: string };
  bread: { now: string; next: string };
  birthdays: { this: Birthday[]; next: Birthday[] };
}

export interface MealTeam { team: string; members: string[]; leader?: string } // leader = 식조장 이름(members 중 한 명)

export interface Roster {
  mealTeams: MealTeam[];
  livingbox: string[];
  birthdays: Birthday[];
}

export const EMPTY_ROSTER: Roster = { mealTeams: [], livingbox: [], birthdays: [] };
export const BREAD_ORDER = ['2부', '1,3부'];
export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// 시간대에 흔들리지 않게 UTC 로만 계산한다.
const toUtc = (iso: string) => new Date(`${iso}T00:00:00Z`);

export function addDays(iso: string, days: number): string {
  const d = toUtc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const weekday = (iso: string) => toUtc(iso).getUTCDay();
export const daysBetween = (from: string, to: string) => Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);

/** 그 날짜가 속한 주(주일~토)의 주일. */
export const sundayOf = (iso: string) => addDays(iso, -weekday(iso));

/** 기기 시간대의 오늘. */
export const todayIso = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** '2026-12-13' → '12.13' */
export const shortDate = (iso: string) => iso.slice(5).replace('-', '.');

/** 오늘이 주일이면 오늘, 아니면 다가오는 주일. */
export function upcomingSunday(now = new Date()): string {
  const today = todayIso(now);
  return weekday(today) === 0 ? today : addDays(sundayOf(today), 7);
}

/** 그 달의 몇째 주인지(주일에 주가 바뀐다). 2026-12-06 → 2 */
export function weekOfMonth(iso: string): number {
  const first = weekday(`${iso.slice(0, 8)}01`);
  return Math.ceil((Number(iso.slice(8)) + first) / 7);
}

const ORDINALS = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째'];
const monthWeek = (iso: string) => `${Number(iso.slice(5, 7))}월 ${ORDINALS[weekOfMonth(iso) - 1]} 주`;
export const weekLabel = (iso: string) => `${iso.slice(0, 4)}년 ${monthWeek(iso)}`;
export const weeklyTitle = (iso: string) => `주간 공지 · ${monthWeek(iso)}`;

/** 순서표에서 다음 사람. 지금 값이 순서표에 없으면(처음·명단에서 빠짐) fallback. */
export function nextIn(order: string[], current: string | undefined, fallback = order[0] ?? ''): string {
  const i = current ? order.indexOf(current) : -1;
  return i < 0 ? fallback : order[(i + 1) % order.length];
}

export function birthdaysInWeek(all: Birthday[], sunday: string): Birthday[] {
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i).slice(5))
    .flatMap(md => all.filter(b => b.date === md));
}

/** 명단과 회원관리의 생일을 합친다. 같은 사람이 둘 다 있으면 회원관리 것을 쓴다. */
export function mergeBirthdays(roster: Birthday[], members: Birthday[]): Birthday[] {
  const key = (b: Birthday) => b.name.replace(/\s/g, '');
  const known = new Set(members.map(key));
  return [...roster.filter(b => !known.has(key(b))), ...members];
}

/** 화면에 보일 조원 이름. 식조장에는 "(식조장)"을 붙인다. */
export const labeledMembers = (t: MealTeam | undefined): string[] =>
  t?.members.map(m => m === t.leader ? `${m}(식조장)` : m) ?? [];

/** 주간 공지에 적힌 식조장 이름. 없으면 ''. */
export const mealLeaderOf = (w: Weekly): string =>
  w.meal.members.find(m => m.endsWith('(식조장)'))?.replace('(식조장)', '').trim() ?? '';

/** 새 주간 공지의 초기값: 순번은 지난 공지 다음, 생일자는 명단에서. 행사는 비워 둔다. */
export function buildWeekly(sunday: string, previous: Weekly | null, roster: Roster): Weekly {
  const team = nextIn(roster.mealTeams.map(t => t.team), previous?.meal.team);
  const box = nextIn(roster.livingbox, previous?.livingbox.now);
  const bread = nextIn(BREAD_ORDER, previous?.bread.now);
  return {
    events: [],
    duty: [],
    meal: { team, members: labeledMembers(roster.mealTeams.find(t => t.team === team)) },
    dishes: team && `식조 ${team}`,
    livingbox: { now: box, next: nextIn(roster.livingbox, box, '') },
    bread: { now: bread, next: nextIn(BREAD_ORDER, bread) },
    birthdays: {
      this: birthdaysInWeek(roster.birthdays, sunday),
      next: birthdaysInWeek(roster.birthdays, addDays(sunday, 7)),
    },
  };
}

export const shiftEvents = (events: WeeklyEvent[], days: number) =>
  events.map(e => ({ ...e, date: e.date && addDays(e.date, days) }));

/** 제목이나 날짜가 없는 줄은 버리고 날짜순으로. 같은 날은 적은 순서를 지킨다(sort 는 안정 정렬). */
export function cleanEvents(events: WeeklyEvent[]): WeeklyEvent[] {
  return events
    .map(e => ({ date: e.date, title: e.title.trim(), place: e.place.trim(), time: e.time.trim(), desc: e.desc.trim() }))
    .filter(e => e.title && e.date)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/* ───────────── 글 상자 ↔ 명단 ───────────── */

export const splitNames = (text: string) => text.split(/[,·\n]/).map(s => s.trim()).filter(Boolean);

/** 윤년(2000)으로 검사해야 2월 29일도 통과한다. */
export function isMonthDay(md: string): boolean {
  const d = toUtc(`2000-${md}`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(5, 10) === md;
}

/** "김철수 12/09" 한 줄에 한 명. 형식이 틀린 줄은 badLine 으로 알린다. */
export function parseBirthdays(text: string): { items: Birthday[]; badLine: string | null } {
  const items: Birthday[] = [];
  for (const line of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const m = /^(.+?)\s+(\d{1,2})[/.-](\d{1,2})$/.exec(line);
    const date = m ? `${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
    if (!m || !isMonthDay(date)) return { items, badLine: line };
    items.push({ name: m[1], date });
  }
  return { items, badLine: null };
}
export const formatBirthdays = (items: Birthday[]) => items.map(b => `${b.name} ${b.date.replace('-', '/')}`).join('\n');

/** "1조: 김철수(식조장), 이영희" 한 줄에 한 조. 식조장은 조마다 한 명까지. */
const LEADER_MARK = /\s*\(\s*(식조장|조장)\s*\)$/;
export function parseTeams(text: string): { items: Roster['mealTeams']; badLine: string | null } {
  const items: Roster['mealTeams'] = [];
  for (const line of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const m = /^([^:]+):(.*)$/.exec(line);
    if (!m) return { items, badLine: line };
    const names = splitNames(m[2]);
    const members = names.map(n => n.replace(LEADER_MARK, ''));
    const leaders = members.filter((_, i) => LEADER_MARK.test(names[i]));
    if (leaders.length > 1 || members.includes('')) return { items, badLine: line };
    items.push({ team: m[1].trim(), members, ...(leaders.length && { leader: leaders[0] }) });
  }
  return { items, badLine: null };
}
export const formatTeams = (teams: MealTeam[]) => teams.map(t => `${t.team}: ${labeledMembers(t).join(', ')}`).join('\n');
