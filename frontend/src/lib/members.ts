import type { Member } from '../api/members';
import { CARE_DEPTS } from './titles';

export const NO_DEPT = '미배정';
export const DEPT_GROUPS = [...CARE_DEPTS, NO_DEPT];
export const deptOf = (m: Member) => m.dept ?? NO_DEPT;
export const digits = (s: string) => s.replace(/\D/g, '');

/** 다음 생일까지 남은 날. 오늘이면 0. 2월 29일생은 평년에 3월 1일로 센다. */
export function daysToBirthday(birthday: string, today: string): number {
  const [y, m, d] = today.split('-').map(Number);
  const [, bm, bd] = birthday.split('-').map(Number);
  const now = Date.UTC(y, m - 1, d);
  const next = Date.UTC(y, bm - 1, bd);
  return Math.round(((next < now ? Date.UTC(y + 1, bm - 1, bd) : next) - now) / 86400000);
}

/** 이름·직분·부·주소·비고·기도제목과 전화번호(- 없이도)에서 찾는다. */
export function matchMember(m: Member, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const text = [m.name, m.position, deptOf(m), m.phone, m.address, m.note, ...m.prayers.map(p => p.content)].join('\n').toLowerCase();
  return text.includes(q) || (/^[\d\s-]+$/.test(q) && digits(q) !== '' && digits(m.phone).includes(digits(q)));
}

const numbered = (m: Member) => m.prayers.map((p, i) => `${i + 1}. ${p.content}`);

/** 카톡에 붙여 넣을 부별 기도제목. */
export function prayersText(dept: string, members: Member[]): string {
  const written = members.filter(m => m.prayers.length > 0);
  const empty = members.filter(m => m.prayers.length === 0).map(m => m.name);
  return [
    `🙏 ${dept} 기도제목`,
    ...written.map(m => [`▪ ${m.name}${m.position && ` (${m.position})`}`, ...numbered(m)].join('\n')),
    ...(empty.length ? [`(준비 중: ${empty.join(', ')})`] : []),
  ].join('\n\n');
}

export function memberText(m: Member): string {
  return [
    `${m.name} (${[deptOf(m), m.position].filter(Boolean).join(' ')})`,
    m.phone && `전화 ${m.phone}`,
    m.address && `주소 ${m.address}`,
    m.birthday && `생일 ${m.birthday}`,
    m.note && `비고 ${m.note}`,
    m.prayers.length > 0 && ['', '🙏 기도제목', ...numbered(m)].join('\n'),
  ].filter(Boolean).join('\n');
}
