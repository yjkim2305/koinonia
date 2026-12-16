import { useState } from 'react';
import { shortWon, TERM_MONTHS, won, type MemberDues, type MemberMonth } from '../lib/dues';
import { shortDate } from '../lib/weekly';

/** 한 달의 상태. 색만으로 알리지 않게 글자도 같이 준다. */
function monthState(x: MemberMonth, monthly: number, past: boolean): { cls: string; text: string } {
  if (x.filled >= monthly) return { cls: 'full', text: x.late ? '늦게 냄' : x.deposited ? '냄' : '미리 냄' };
  if (x.filled > 0) return { cls: past ? 'part late' : 'part', text: '일부만' };
  return past ? { cls: 'late', text: '안 냄' } : { cls: '', text: '아직' };
}

/** 이름 옆 한마디: 밀렸는지, 이번 달을 냈는지 */
function MemberBadge({ d, month }: { d: MemberDues; month: number | null }) {
  const { monthly } = d.member;
  if (!monthly) return <span className="dues-badge">작정 전</span>;
  if (d.behind.length) return <span className="dues-badge late">{d.behind.length}달 밀림</span>;
  if (month === null) return d.months.every(x => x.filled >= monthly) ? <span className="dues-badge ok">모두 냄</span> : null;
  return d.months[TERM_MONTHS.indexOf(month)].filled >= monthly
    ? <span className="dues-badge ok">이번 달 냄</span>
    : <span className="dues-badge">이번 달 아직</span>;
}

/** 이름을 누르면 펼쳐지는 개인 상세: 얼마나 잘 냈는지, 달마다 상태, 입금한 날짜 */
function MemberDetail({ d, month, due, onEdit }: { d: MemberDues; month: number | null; due: number; onEdit?: () => void }) {
  const monthly = d.member.monthly ?? 0;
  const onTime = d.months.slice(0, due).filter(x => x.filled >= monthly && !x.late).length;
  return (
    <div className="dues-detail">
      {monthly > 0 && (
        <>
          {due > 0 && (
            <dl className="dues-totals">
              <div><dt>제때 낸 달</dt><dd>{due}달 중 {onTime}달</dd></div>
              <div><dt>낸 금액</dt><dd>{won(d.paid)}</dd></div>
              <div><dt>밀린 금액</dt><dd>{won(d.owed)}</dd></div>
            </dl>
          )}
          <ul className="dues-tiles">
            {d.months.map((x, i) => {
              const state = monthState(x, monthly, i < due);
              return (
                <li key={x.month} className={`dues-tile ${state.cls}${x.month === month ? ' now' : ''}`}>
                  <span>{x.month}월</span><b>{state.text}</b><span>{x.deposited ? `${shortWon(x.deposited)} 입금` : '입금 없음'}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div className="dues-paylog">
        <span className="dues-label">회비 입금한 날</span>
        {d.deposits.length === 0 && <span className="dues-label">이 회기에 입금한 회비가 없어요.</span>}
        {d.deposits.map(x => <div key={x.id}><span>{shortDate(x.date)}</span><b>{won(x.amount)}</b></div>)}
      </div>
      {onEdit && <button type="button" className="btn btn-secondary" onClick={onEdit}>작정액 {monthly ? '고치기' : '입력'}</button>}
    </div>
  );
}

/** 한 사람의 납부 현황. 접힌 줄에 열두 달과 안 낸 달이 보이고, 누르면 상세가 펼쳐진다. 회비 화면과 홈이 같이 쓴다. */
export default function MemberCard({ d, month, due, onEdit }: { d: MemberDues; month: number | null; due: number; onEdit?: () => void }) {
  const [open, setOpen] = useState(false);
  const m = d.member;
  return (
    <div>
      <button type="button" className="dues-person" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="dues-person-head">
          <b>{m.name}</b>
          <MemberBadge d={d} month={month} />
          <span className="dues-label">{m.monthly ? `월 ${shortWon(m.monthly)} · ` : ''}낸 금액 {shortWon(d.paid)}</span>
        </span>
        {!!m.monthly && (
          <span className="dues-strip" aria-hidden="true">
            {d.months.map((x, i) => (
              <span key={x.month} className={`dues-cell ${monthState(x, m.monthly!, i < due).cls}${x.month === month ? ' now' : ''}`}>{x.month}</span>
            ))}
          </span>
        )}
        {d.behind.length > 0 && (
          <span className="dues-behind">안 낸 달 <b>{d.behind.map(x => `${x.month}월${x.filled ? '(일부만 냄)' : ''}`).join(', ')}</b> · {won(d.owed)} 밀림</span>
        )}
      </button>
      {open && <MemberDetail d={d} month={month} due={due} onEdit={onEdit} />}
    </div>
  );
}
