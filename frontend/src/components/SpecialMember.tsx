import { useState } from 'react';
import type { SpecialDeposit, SpecialMember } from '../api/special';
import { sum, won } from '../lib/dues';
import { shortDate } from '../lib/weekly';

function badgeOf(pledge: number, paid: number): { cls: string; text: string } {
  if (!pledge) return { cls: '', text: '작정 전' };
  if (paid >= pledge) return { cls: 'ok', text: '완납' };
  return paid ? { cls: '', text: `${Math.floor((paid / pledge) * 100)}% 납부` } : { cls: 'late', text: '납부 전' };
}

/** 한 사람의 특별회비: 작정, 납부, 남은 금액. 누르면 입금한 날이 펼쳐진다. 특별회비 화면과 홈이 같이 쓴다. */
export default function SpecialMemberCard({ member: m, deposits }: { member: SpecialMember; deposits: SpecialDeposit[] }) {
  const [open, setOpen] = useState(false);
  const mine = deposits.filter(d => d.memberId === m.id);
  const paid = sum(mine);
  const pledge = m.pledge ?? 0;
  const badge = badgeOf(pledge, paid);
  return (
    <div>
      <button type="button" className="dues-person" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="dues-person-head"><b>{m.name}</b><span className={`dues-badge ${badge.cls}`}>{badge.text}</span></span>
        {pledge > 0 && <span className="dues-meter special-meter" aria-hidden="true"><span style={{ width: `${Math.min(1, paid / pledge) * 100}%` }} /></span>}
        <span className="special-sums">
          <span>작정<b>{pledge ? won(pledge) : '-'}</b></span>
          <span>납부<b>{won(paid)}</b></span>
          <span>남은 금액<b>{pledge ? won(Math.max(0, pledge - paid)) : '-'}</b></span>
        </span>
      </button>
      {open && (
        <div className="dues-detail">
          <div className="dues-paylog">
            <span className="dues-label">입금한 날</span>
            {mine.length === 0 && <span className="dues-label">이 회기에 입금한 내역이 없어요.</span>}
            {mine.map(d => <div key={d.id}><span>{shortDate(d.date)}</span><b>{won(d.amount)}</b></div>)}
          </div>
        </div>
      )}
    </div>
  );
}
