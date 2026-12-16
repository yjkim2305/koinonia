import type { Member, Prayer } from '../api/members';
import { CARE_DEPTS, PRESIDENT } from './titles';
import { isMonthDay } from './weekly';

export const NO_DEPT = '미배정';
/** 회원관리와 기도제목이 같이 쓰는 부분 */
type Listed = Pick<Member, 'dept' | 'position'>;
const deptOf = (m: Listed) => m.dept ?? NO_DEPT;
export const digits = (s: string) => s.replace(/\D/g, '');

/** "12/09", "1209", "1980.12.9", "19801209" → 'MM-DD' 또는 'YYYY-MM-DD'. 비었으면 null, 틀리면 undefined. */
export function parseBirthday(text: string): string | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = /^((?:19|20)\d\d)?(\d\d)(\d\d)$/.exec(t) ?? /^(?:((?:19|20)\d\d)[/.-])?(\d{1,2})[/.-](\d{1,2})$/.exec(t);
  const md = m && `${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if (!m || !md || !isMonthDay(md)) return undefined;
  return m[1] ? `${m[1]}-${md}` : md;
}

/** 다음 생일까지 남은 날. 오늘이면 0. 2월 29일생은 평년에 3월 1일로 센다. */
export function daysToBirthday(birthday: string, today: string): number {
  const [y, m, d] = today.split('-').map(Number);
  const [bm, bd] = birthday.slice(-5).split('-').map(Number);
  const now = Date.UTC(y, m - 1, d);
  const next = Date.UTC(y, bm - 1, bd);
  return Math.round(((next < now ? Date.UTC(y + 1, bm - 1, bd) : next) - now) / 86400000);
}

/** 이름·직분·부·주소·메모와 전화번호(- 없이도)에서 찾는다. */
export function matchMember(m: Member, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const text = [m.name, m.position, deptOf(m), m.phone, m.address, m.note].join('\n').toLowerCase();
  return text.includes(q) || (/^[\d\s-]+$/.test(q) && digits(q) !== '' && digits(m.phone).includes(digits(q)));
}

/** 직분은 "총무, 부장" 처럼 여러 개일 수 있다. '섬김부장'·'부회장'은 다른 직분이므로 낱말이 똑같을 때만 센다. */
const hasTitle = (m: Listed, title: string) => m.position.split(/[,\s]+/).includes(title);
const rank = (m: Listed) => (hasTitle(m, '부장') ? 0 : hasTitle(m, '차장') ? 1 : 2);

/** 부장·차장은 부가 권한과 이어져 있어 관리 화면에서만 바꾼다(DB 도 막는다). */
export const isDeptLocked = (m: Member) => !!m.profile_id && rank(m) < 2;

export const ALL_DEPTS = '전체';

/** 회장, 1부·2부·3부, 미배정 순서로 묶고 부 안에서는 부장, 차장, 나머지(받은 순서) 순. 부를 고르면 그 부만. 빈 묶음은 뺀다. */
export function groupByDept<T extends Listed>(members: T[], dept: string) {
  const president = (m: T) => dept === ALL_DEPTS && hasTitle(m, PRESIDENT);
  return [
    { name: PRESIDENT, members: members.filter(president) },
    ...[...CARE_DEPTS, NO_DEPT].filter(name => dept === ALL_DEPTS || dept === name).map(name => ({
      name, members: members.filter(m => deptOf(m) === name && !president(m)).sort((a, b) => rank(a) - rank(b)),
    })),
  ].filter(g => g.members.length > 0);
}

/** 기도제목은 한 줄에 하나씩 저장한다. 직접 적은 "1." 같은 번호는 화면이 붙이므로 뗀다. */
export const splitPrayers = (text: string) =>
  text.split('\n').map(line => line.trim().replace(/^\d{1,2}[.)]\s*(?!\d)/, '')).filter(Boolean);

/** 카톡에 붙여 넣을 부별 기도제목. 적은 사람만 넣는다. */
export const prayersText = (dept: string, members: Prayer[]) =>
  [`🙏 ${dept} 기도제목`, ...members.filter(m => m.prayer).map(m => `▪ ${m.name}\n${splitPrayers(m.prayer).map((t, i) => `${i + 1}. ${t}`).join('\n')}`)].join('\n\n');
