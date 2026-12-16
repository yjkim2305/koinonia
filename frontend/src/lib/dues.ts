import type { DepositKind, DuesDeposit } from '../api/dues';
import { todayIso } from './weekly';

/** 회기는 12월에 시작해 다음 해 11월에 끝난다. 이름은 끝나는 해: 2027년 회기 = 2026.12 ~ 2027.11. DB 의 dues_board() 와 같다. */
export const termOf = (iso: string) => Number(iso.slice(0, 4)) + (iso.slice(5, 7) === '12' ? 1 : 0);
/** 작정을 받는 회기. 11월부터는 다음 회기. DB 의 pledge_submit() 과 같다. */
export const pledgeTerm = (iso = todayIso()) => Number(iso.slice(0, 4)) + (Number(iso.slice(5, 7)) >= 11 ? 1 : 0);
export const TERM_MONTHS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
export const termRange = (term: number) => ({ from: `${term - 1}-12-01`, to: `${term}-11-30` });

export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
/** 그래프 위 짧은 표시: 160000 → 16만, 125000 → 12.5만 */
export const shortWon = (n: number) => (n < 10000 ? n.toLocaleString('ko-KR') : `${Number((n / 10000).toFixed(1)).toLocaleString('ko-KR')}만`);
export const sum = (rows: readonly { amount: number }[]) => rows.reduce((total, r) => total + r.amount, 0);

/** 회기의 열두 달에 걷은 금액. TERM_MONTHS 순서. */
export const monthlyTotals = (deposits: { date: string; amount: number }[]) =>
  TERM_MONTHS.map(m => sum(deposits.filter(d => Number(d.date.slice(5, 7)) === m)));

/** 한 사람의 한 달. deposited: 그 달에 입금한 금액, filled: 그 달 몫으로 채워진 금액, late: 다음 달 이후에 채움. */
export interface MemberMonth { month: number; deposited: number; filled: number; late: boolean }

/**
 * 한 사람의 열두 달. 입금은 먼저 입금한 달 몫으로 치고, 남으면 앞에 빈 달을 오래된 순으로, 그래도 남으면 다음 달로 넘긴다.
 * 그래서 1월을 건너뛰고 2월에 한 달 치만 내면 1월이 빈 달로 남는다.
 */
export function memberMonths(deposits: { date: string; amount: number }[], monthly: number): MemberMonth[] {
  const months = monthlyTotals(deposits).map((deposited, i) => ({ month: TERM_MONTHS[i], deposited, filled: 0, late: false }));
  let left = 0;
  months.forEach((own, i) => {
    left += own.deposited;
    for (const m of [own, ...months.slice(0, i)]) {
      const take = Math.min(left, monthly - m.filled);
      if (take <= 0) continue;
      m.filled += take;
      left -= take;
      if (m !== own) m.late = true;
    }
  });
  return months;
}

export const KINDS: { kind: DepositKind; label: string }[] = [
  { kind: 'DUES', label: '회비' },
  { kind: 'FIRST_HALF', label: '상반기 감사예물' },
  { kind: 'SECOND_HALF', label: '하반기 감사예물' },
];
export const OFFERINGS = KINDS.slice(1);
export const kindLabel = (kind: DepositKind) => KINDS.find(k => k.kind === kind)!.label;
export const ofKind = (deposits: DuesDeposit[], kind: DepositKind) => deposits.filter(d => d.kind === kind);

/** 이번 달(지난·다음 회기면 null)과 이미 지난 달 수 */
export function termProgress(term: number): { month: number | null; due: number } {
  const today = todayIso();
  const current = termOf(today);
  if (term !== current) return { month: null, due: term < current ? 12 : 0 };
  const month = Number(today.slice(5, 7));
  return { month, due: TERM_MONTHS.indexOf(month) };
}

/** 월 작정이 있는 회원과 그 입금. 기관회비와 특별회비가 같이 쓴다. */
export interface Pledger { id: number; name: string; monthly: number | null }
export interface Payment { id: number; memberId: number | null; date: string; amount: number }
export interface MemberDues { member: Pledger; deposits: Payment[]; paid: number; months: MemberMonth[]; behind: MemberMonth[]; owed: number }

/** all: 회비 입금만(다른 종류는 빼고 넘긴다). due: 이미 지난 달 수. 그 안에서 덜 찬 달이 밀린 달이다. */
export function memberDues(member: Pledger, all: Payment[], due: number): MemberDues {
  const deposits = all.filter(d => d.memberId === member.id);
  const monthly = member.monthly ?? 0;
  const months = monthly ? memberMonths(deposits, monthly) : [];
  const behind = months.slice(0, due).filter(x => x.filled < monthly);
  return { member, deposits, paid: sum(deposits), months, behind, owed: behind.reduce((t, x) => t + monthly - x.filled, 0) };
}
