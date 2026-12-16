import { useState } from 'react';
import { useDuesMutation } from '../hooks/useDuesMutation';
import { memberDues, TERM_MONTHS, termProgress, won, type Payment, type Pledger } from '../lib/dues';
import { FormActions, MoneyInput } from './DuesForm';
import MemberCard from './MemberDues';

type SavePledges = (v: { term: number; rows: { memberId: number; monthly: number }[] }) => Promise<void>;

function PledgeForm({ member, term, savePledges, onClose }: { member: Pledger; term: number; savePledges: SavePledges; onClose: () => void }) {
  const [monthly, setMonthly] = useState(member.monthly ?? 0);
  const save = useDuesMutation(savePledges);
  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); save.mutate({ term, rows: [{ memberId: member.id, monthly }] }, { onSuccess: onClose }); }}>
      <div className="form-group">
        <label htmlFor="d-pledge">{member.name} 월 작정액 (원)</label>
        <MoneyInput id="d-pledge" value={monthly} onChange={setMonthly} autoFocus />
      </div>
      {!!member.monthly && !monthly && <span className="dues-label">비워서 저장하면 작정을 지워요.</span>}
      <FormActions pending={save.isPending} disabled={monthly === (member.monthly ?? 0)} error={save.error} onCancel={onClose} />
    </form>
  );
}

/** 모든 회원의 월 작정액을 한 번에 적는다. 바꾼 사람만 저장한다. */
function PledgeTable({ members, term, savePledges, onClose }: { members: Pledger[]; term: number; savePledges: SavePledges; onClose: () => void }) {
  const [edits, setEdits] = useState<Record<number, number>>({});
  const save = useDuesMutation(savePledges);
  const valueOf = (m: Pledger) => edits[m.id] ?? m.monthly ?? 0;
  const rows = members.filter(m => valueOf(m) !== (m.monthly ?? 0)).map(m => ({ memberId: m.id, monthly: valueOf(m) }));
  const total = members.reduce((t, m) => t + valueOf(m), 0);
  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); save.mutate({ term, rows }, { onSuccess: onClose }); }}>
      <span className="dues-label">{term}년 회기에 한 달마다 내기로 한 금액(원)이에요. 비우면 작정을 지워요.</span>
      {members.map(m => (
        <div key={m.id} className="form-group dues-pledge">
          <label htmlFor={`d-pledge-${m.id}`}>{m.name}</label>
          <MoneyInput id={`d-pledge-${m.id}`} placeholder="작정 전" value={valueOf(m)} onChange={n => setEdits({ ...edits, [m.id]: n })} />
        </div>
      ))}
      <span className="dues-label">합계 <b>월 {won(total)}</b> · 1년 {won(total * 12)}</span>
      <FormActions pending={save.isPending} disabled={!rows.length} error={save.error} onCancel={onClose} />
    </form>
  );
}

/** 회원별 납부 현황. 기관회비와 특별회비가 같이 쓴다. deposits 는 회비 입금만 넘긴다. 접힌 줄에 열두 달과 안 낸 달이 보이고, 누르면 그 사람의 상세가 펼쳐진다. */
export default function MemberList({ title, members, deposits, term, canEdit, savePledges }: {
  title: string; members: Pledger[]; deposits: Payment[]; term: number; canEdit: boolean; savePledges: SavePledges;
}) {
  const [editing, setEditing] = useState<number | 'all' | null>(null);
  const [filter, setFilter] = useState('all'); // 'all' | 'late' | 달(그 달을 안 낸 사람)
  const { month, due } = termProgress(term);
  const rows = members.map(m => memberDues(m, deposits, due));
  const pledged = rows.filter(d => d.member.monthly);
  const unpaid = (m: number) => pledged.filter(d => d.months[TERM_MONTHS.indexOf(m)].filled < d.member.monthly!);
  const late = rows.filter(d => d.behind.length);
  const shown = filter === 'all' ? rows : filter === 'late' ? late : unpaid(Number(filter));
  const started = TERM_MONTHS.slice(0, month !== null ? due + 1 : due);
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">{title}</h2>
        {canEdit && rows.length > 0 && editing !== 'all'
          ? <button type="button" className="prayer-copy" onClick={() => setEditing('all')}>작정액 입력</button>
          : <span className="dues-label">작정 {pledged.length}/{rows.length}명</span>}
      </div>
      {editing === 'all' && <div className="list-card dues-pledges"><PledgeTable members={members} term={term} savePledges={savePledges} onClose={() => setEditing(null)} /></div>}
      {pledged.length > 0 && started.length > 0 && (
        <select className="dues-filter" aria-label="볼 회원" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">모든 회원 ({rows.length}명)</option>
          <option value="late">밀린 회원 ({late.length}명)</option>
          {started.map(m => <option key={m} value={m}>{m}월 다 안 낸 회원 ({unpaid(m).length}명)</option>)}
        </select>
      )}
      <div className="list-card">
        {shown.length === 0 && <div className="list-empty">{rows.length ? '해당하는 회원이 없어요.' : '아직 등록된 회원이 없어요.'}</div>}
        {shown.map(d => {
          const m = d.member;
          if (editing === m.id) return <PledgeForm key={m.id} member={m} term={term} savePledges={savePledges} onClose={() => setEditing(null)} />;
          return <MemberCard key={m.id} d={d} month={month} due={due} onEdit={canEdit ? () => setEditing(m.id) : undefined} />;
        })}
      </div>
      <div className="dues-legend">
        <span><i className="dues-cell full" />냄</span>
        <span><i className="dues-cell part" />일부만</span>
        <span><i className="dues-cell late" />안 냄</span>
        <span><i className="dues-cell" />아직</span>
        {month !== null && <span><i className="dues-cell now" />이번 달</span>}
      </div>
      <p className="block-hint">이름을 누르면 달마다 낸 금액과 날짜가 나와요. 입금은 그 달 회비로 먼저 치고, 더 낸 돈은 안 낸 달부터 채운 뒤 다음 달로 넘겨요.</p>
    </section>
  );
}
