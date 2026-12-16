/** 회기는 12월에 시작해 다음 해 11월에 끝난다. 이름은 끝나는 해: 2027년 회기 = 2026.12 ~ 2027.11. DB 의 dues_board() 와 같다. */
export const termOf = (iso: string) => Number(iso.slice(0, 4)) + (iso.slice(5, 7) === '12' ? 1 : 0);
export const TERM_MONTHS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
export const termRange = (term: number) => ({ from: `${term - 1}-12-01`, to: `${term}-11-30` });

export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
/** 그래프 위 짧은 표시: 160000 → 16만, 125000 → 12.5만 */
export const shortWon = (n: number) => (n < 10000 ? n.toLocaleString('ko-KR') : `${Number((n / 10000).toFixed(1)).toLocaleString('ko-KR')}만`);
export const sum = (rows: { amount: number }[]) => rows.reduce((total, r) => total + r.amount, 0);

/** 회기의 열두 달에 걷은 금액. TERM_MONTHS 순서. */
export const monthlyTotals = (deposits: { date: string; amount: number }[]) =>
  TERM_MONTHS.map(m => sum(deposits.filter(d => Number(d.date.slice(5, 7)) === m)));

/** 낸 금액이 몇 달 치인지. 12 에서 자르고, 덜 찬 달은 소수로 남긴다. */
export const monthsCovered = (paid: number, monthly: number) => Math.min(12, paid / monthly);
