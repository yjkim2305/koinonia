import type { Member } from '../api/members';
import { CARE_DEPTS } from './titles';

const NO_DEPT = '미배정';
const deptOf = (m: Member) => m.dept ?? NO_DEPT;
export const digits = (s: string) => s.replace(/\D/g, '');

/** 다음 생일까지 남은 날. 오늘이면 0. 2월 29일생은 평년에 3월 1일로 센다. */
export function daysToBirthday(birthday: string, today: string): number {
  const [y, m, d] = today.split('-').map(Number);
  const [, bm, bd] = birthday.split('-').map(Number);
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

/** 1부·2부·3부·미배정 순서로 묶는다. 사람이 없는 부는 뺀다. */
export const groupByDept = (members: Member[]) =>
  [...CARE_DEPTS, NO_DEPT].map(name => ({ name, members: members.filter(m => deptOf(m) === name) })).filter(g => g.members.length > 0);

/** 카톡에 붙여 넣을 부별 기도제목. 적은 사람만 넣는다. */
export const prayersText = (dept: string, members: Member[]) =>
  [`🙏 ${dept} 기도제목`, ...members.filter(m => m.prayer).map(m => `▪ ${m.name}\n${m.prayer}`)].join('\n\n');
