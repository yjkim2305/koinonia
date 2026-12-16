import { useState } from 'react';
import { Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { canDues } from '../api/auth';
import { getErrorMessage } from '../api/client';
import {
  deleteSpecialEntry, getSpecialAccountNumber, getSpecialBoard, saveSpecialAccount, saveSpecialEntry, saveSpecialPledges,
  type SpecialBoard, type SpecialDeposit, type SpecialExpense, type SpecialMember,
} from '../api/special';
import AccountCard from '../components/AccountCard';
import { FormActions, MoneyInput, TermNav } from '../components/DuesForm';
import SpecialMemberCard from '../components/SpecialMember';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import { useDuesMutation } from '../hooks/useDuesMutation';
import { sum, termOf, termRange, won } from '../lib/dues';
import { shortDate, todayIso } from '../lib/weekly';

const RECENT = 10; // 내역은 처음에 이만큼만 보인다
const paidBy = (deposits: SpecialDeposit[], id: number) => sum(deposits.filter(d => d.memberId === id));

/** 작정, 납부, 사용, 남은 돈 */
function Summary({ board }: { board: SpecialBoard }) {
  const pledged = board.members.reduce((t, m) => t + (m.pledge ?? 0), 0);
  const paid = sum(board.deposits);
  const used = sum(board.expenses);
  const ratio = pledged ? Math.min(1, paid / pledged) * 100 : 0;
  const percent = Math.floor(ratio);
  return (
    <section className="list-card">
      <div className="dues-budget">
        <span className="dues-label">작정한 금액</span>
        <strong className="dues-hero">{won(pledged)}</strong>
        <div className="dues-meter" role="meter" aria-label="작정 대비 납부" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{ width: `${ratio}%` }} />
        </div>
        <span className="dues-label">{pledged ? `${percent}% 납부했어요.` : '회원별 작정액을 적으면 납부 비율이 나와요.'}</span>
      </div>
      <dl className="dues-totals">
        <div><dt>납부</dt><dd>{won(paid)}</dd></div>
        <div><dt>사용</dt><dd>{used > 0 && '−'}{won(used)}</dd></div>
        <div><dt>남은 돈</dt><dd>{won(board.carry + paid - used)}</dd></div>
      </dl>
      {board.carry !== 0 && <p className="dues-carry">남은 돈에는 지난 회기에서 넘어온 {won(board.carry)}이 들어 있어요.</p>}
    </section>
  );
}

/** 모든 회원의 작정액을 한 번에 적는다. 바꾼 사람만 저장한다. */
function PledgeTable({ members, term, onClose }: { members: SpecialMember[]; term: number; onClose: () => void }) {
  const [edits, setEdits] = useState<Record<number, number>>({});
  const save = useDuesMutation(saveSpecialPledges);
  const valueOf = (m: SpecialMember) => edits[m.id] ?? m.pledge ?? 0;
  const rows = members.filter(m => valueOf(m) !== (m.pledge ?? 0)).map(m => ({ memberId: m.id, amount: valueOf(m) }));
  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); save.mutate({ term, rows }, { onSuccess: onClose }); }}>
      <span className="dues-label">{term}년 회기에 내기로 한 전체 금액(원)이에요. 비우면 작정을 지워요.</span>
      {members.map(m => (
        <div key={m.id} className="form-group dues-pledge">
          <label htmlFor={`s-pledge-${m.id}`}>{m.name}</label>
          <MoneyInput id={`s-pledge-${m.id}`} placeholder="작정 전" value={valueOf(m)} onChange={n => setEdits({ ...edits, [m.id]: n })} />
        </div>
      ))}
      <span className="dues-label">합계 <b>{won(members.reduce((t, m) => t + valueOf(m), 0))}</b></span>
      <FormActions pending={save.isPending} disabled={!rows.length} error={save.error} onCancel={onClose} />
    </form>
  );
}

function MemberList({ board, term }: { board: SpecialBoard; term: number }) {
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState('all');
  const pledged = board.members.filter(m => m.pledge);
  const unpaid = pledged.filter(m => paidBy(board.deposits, m.id) < m.pledge!);
  const shown = filter === 'all' ? board.members : filter === 'pledged' ? pledged : unpaid;
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">회원별 작정·납부</h2>
        {board.canEdit && board.members.length > 0 && !editing && <button type="button" className="prayer-copy" onClick={() => setEditing(true)}>작정액 입력</button>}
      </div>
      {editing && <div className="list-card dues-pledges"><PledgeTable members={board.members} term={term} onClose={() => setEditing(false)} /></div>}
      {pledged.length > 0 && (
        <select className="dues-filter" aria-label="볼 회원" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">모든 회원 ({board.members.length}명)</option>
          <option value="pledged">작정한 회원 ({pledged.length}명)</option>
          <option value="unpaid">다 안 낸 회원 ({unpaid.length}명)</option>
        </select>
      )}
      <div className="list-card">
        {shown.length === 0 && <div className="list-empty">{board.members.length ? '해당하는 회원이 없어요.' : '아직 등록된 회원이 없어요.'}</div>}
        {shown.map(m => <SpecialMemberCard key={m.id} member={m} deposits={board.deposits} />)}
      </div>
    </section>
  );
}

type Entry = SpecialDeposit | SpecialExpense;
type Kind = 'deposits' | 'expenses';

/** 입금 또는 사용 한 건을 적는 칸. 새로 적을 때는 저장해도 열려 있어 이어서 적는다. */
function EntryForm({ entry, kind, board, term, onClose }: { entry: Entry | null; kind: Kind; board: SpecialBoard; term: number; onClose: () => void }) {
  const dialog = useDialog();
  const range = termRange(term);
  const today = todayIso();
  const deposit = entry && 'memberId' in entry ? entry : null;
  const gone = !!deposit && deposit.memberId === null; // 회원 명단에서 지워진 사람의 입금
  const [memberId, setMemberId] = useState(deposit?.memberId ?? 0);
  const [place, setPlace] = useState(entry && 'place' in entry ? entry.place : '');
  const [amount, setAmount] = useState(entry?.amount ?? 0);
  const [date, setDate] = useState(entry?.date ?? (termOf(today) === term ? today : range.from));
  const [note, setNote] = useState(entry?.note ?? '');
  const save = useDuesMutation(saveSpecialEntry);
  const remove = useDuesMutation(deleteSpecialEntry);
  const member = board.members.find(m => m.id === memberId);
  const paid = paidBy(board.deposits, memberId);

  const submit = () => {
    const common = { date, amount, note: note.trim() };
    save.mutate({
      id: entry?.id ?? null,
      entry: kind === 'deposits'
        ? { table: 'special_deposits', row: { ...common, member_id: memberId || undefined } }
        : { table: 'special_expenses', row: { ...common, place: place.trim() } },
    }, {
      onSuccess: () => {
        if (entry) return onClose();
        setMemberId(0);
        setPlace('');
        setAmount(0);
        setNote('');
      },
    });
  };
  const confirmRemove = async (target: Entry) => {
    const message = `${shortDate(target.date)} ${'place' in target ? target.place : target.name} ${won(target.amount)} 내역을 지울까요? 되돌릴 수 없어요.`;
    if (await dialog.confirm({ title: '내역 삭제', message, confirmText: '삭제', danger: true })) remove.mutate({ table: `special_${kind}`, id: target.id }, { onSuccess: onClose });
  };

  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); submit(); }}>
      {kind === 'deposits' ? (
        <div className="form-group">
          <label htmlFor="s-member">회원</label>
          <select id="s-member" value={memberId || ''} onChange={e => setMemberId(Number(e.target.value))} required={!gone}>
            <option value="">{gone ? `${deposit.name} (명단에 없음)` : '골라 주세요'}</option>
            {board.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          {!entry && member && (
            <ul className="dues-already" aria-label="지금까지 작정과 납부">
              <li><span>작정</span><b>{member.pledge ? won(member.pledge) : '작정 전'}</b></li>
              <li><span>지금까지 납부</span><b className={paid ? 'done' : undefined}>{won(paid)}</b></li>
              {!!member.pledge && <li><span>남은 금액</span><b>{won(Math.max(0, member.pledge - paid))}</b></li>}
            </ul>
          )}
        </div>
      ) : (
        <div className="form-group">
          <label htmlFor="s-place">사용한 기관</label>
          <input id="s-place" type="text" list="s-places" value={place} maxLength={40} onChange={e => setPlace(e.target.value)} autoComplete="off" required />
          <datalist id="s-places">{[...new Set(board.expenses.map(e => e.place))].map(x => <option key={x} value={x} />)}</datalist>
        </div>
      )}
      <div className="dues-pair">
        <div className="form-group">
          <label htmlFor={`s-amount-${kind}`}>금액 (원)</label>
          <MoneyInput id={`s-amount-${kind}`} value={amount} onChange={setAmount} placeholder="0" />
        </div>
        <div className="form-group">
          <label htmlFor={`s-date-${kind}`}>날짜</label>
          <input id={`s-date-${kind}`} type="date" value={date} min={range.from} max={range.to} onChange={e => setDate(e.target.value)} required />
        </div>
      </div>
      <div className="form-group">
        <label htmlFor={`s-note-${kind}`}>{kind === 'deposits' ? '메모 (선택)' : '사용 내용 (선택)'}</label>
        <input id={`s-note-${kind}`} type="text" value={note} maxLength={100} onChange={e => setNote(e.target.value)} autoComplete="off" />
      </div>
      <FormActions pending={save.isPending || remove.isPending} disabled={!amount || (kind === 'expenses' && !place.trim())} error={save.error ?? remove.error} onCancel={onClose}
        onDelete={entry ? () => void confirmRemove(entry) : undefined} />
    </form>
  );
}

/** 사용한 기관별 합계. 많이 쓴 순서. */
function PlaceTotals({ expenses }: { expenses: SpecialExpense[] }) {
  const totals = [...new Set(expenses.map(e => e.place))]
    .map(place => ({ place, rows: expenses.filter(e => e.place === place) }))
    .sort((a, b) => sum(b.rows) - sum(a.rows));
  return (
    <table className="list-card dues-offerings special-places">
      <thead><tr><th scope="col">기관</th><th scope="col">건수</th><th scope="col">사용 금액</th></tr></thead>
      <tbody>
        {totals.map(({ place, rows }) => <tr key={place}><th scope="row">{place}</th><td>{rows.length}건</td><td><b>{won(sum(rows))}</b></td></tr>)}
      </tbody>
    </table>
  );
}

function EntryList({ title, kind, board, term }: { title: string; kind: Kind; board: SpecialBoard; term: number }) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [all, setAll] = useState(false);
  const entries: Entry[] = board[kind];
  const shown = all ? entries : entries.slice(0, RECENT);
  const form = (entry: Entry | null) => <EntryForm key={entry?.id ?? 'new'} entry={entry} kind={kind} board={board} term={term} onClose={() => setEditing(null)} />;
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">{title}</h2>
        {board.canEdit && editing !== 'new' && <button type="button" className="prayer-copy" aria-label={`${title} 추가`} onClick={() => setEditing('new')}>+ 추가</button>}
      </div>
      {kind === 'expenses' && entries.length > 0 && <PlaceTotals expenses={board.expenses} />}
      <div className="list-card">
        {editing === 'new' && form(null)}
        {entries.length === 0 && editing !== 'new' && <div className="list-empty">이 회기 {title}이 없어요.</div>}
        {shown.map(e => editing === e.id ? form(e) : (
          <button key={e.id} type="button" className="dues-entry" onClick={() => setEditing(e.id)}>
            <span className="dues-date">{shortDate(e.date)}</span>
            <span className="dues-who">{'place' in e ? e.place : e.name}{e.note && <span className="dues-label">{e.note}</span>}</span>
            <b>{won(e.amount)}</b>
          </button>
        ))}
        {entries.length > shown.length && <button type="button" className="dues-more" onClick={() => setAll(true)}>전체 {entries.length}건 보기</button>}
      </div>
    </section>
  );
}

/** 특별회비: 작정·납부와 기관별 사용 내역. 관리자·회장·회계만 보고 적는다(DB 가 다시 막는다). */
export default function SpecialPage() {
  const { user } = useAuth();
  const allowed = canDues(user);
  const [term, setTerm] = useState(termOf(todayIso()));
  const board = useQuery({ queryKey: ['dues', 'special', term], queryFn: () => getSpecialBoard(term), staleTime: 0, refetchOnWindowFocus: true, enabled: allowed });
  const b = board.data;

  if (!allowed) return <Navigate to="/" replace />;

  return (
    <div className="dues-page">
      <div className="page-hero"><h1>특별회비</h1></div>
      <TermNav term={term} onChange={setTerm} />
      {board.isError && <div className="alert alert-error" role="alert">{getErrorMessage(board.error)}</div>}
      {board.isPending && <div className="muted">불러오는 중...</div>}
      {b && (
        <div key={term}>
          <Summary board={b} />
          <AccountCard account={b.account} canEdit={b.canEdit} getNumber={getSpecialAccountNumber} saveAccount={saveSpecialAccount} />
          <EntryList title="사용 내역" kind="expenses" board={b} term={term} />
          <MemberList board={b} term={term} />
          <EntryList title="입금 내역" kind="deposits" board={b} term={term} />
        </div>
      )}
    </div>
  );
}
