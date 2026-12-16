import { useState } from 'react';
import { Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { can } from '../api/auth';
import { getErrorMessage } from '../api/client';
import {
  deleteSpecialEntry, getSpecialAccountNumber, getSpecialBoard, saveSpecialAccount, saveSpecialEntry, saveSpecialPledges,
  type SpecialBoard, type SpecialDeposit, type SpecialExpense, type SpecialKind,
} from '../api/special';
import AccountCard from '../components/AccountCard';
import { FormActions, MoneyInput, TermNav } from '../components/DuesForm';
import MemberList from '../components/MemberList';
import PledgeLink from '../components/PledgeLink';
import NamePicker from '../components/NamePicker';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import { useDuesMutation } from '../hooks/useDuesMutation';
import { sum, termOf, termRange, won } from '../lib/dues';
import { shortDate, todayIso } from '../lib/weekly';

const RECENT = 5; // 내역은 처음에 이만큼만 보인다
const KINDS: { kind: SpecialKind; label: string }[] = [{ kind: 'SPECIAL', label: '특별회비' }, { kind: 'OTHER', label: '다른 용도' }];
const ofKind = (deposits: SpecialDeposit[], kind: SpecialKind) => deposits.filter(d => d.kind === kind);

/** 작정 대비 납부, 다른 용도 입금, 사용, 남은 돈. 비율은 특별회비 입금만 센다. */
function Summary({ board }: { board: SpecialBoard }) {
  const pledged = board.members.reduce((t, m) => t + (m.monthly ?? 0), 0) * 12;
  const paid = sum(ofKind(board.deposits, 'SPECIAL'));
  const all = sum(board.deposits);
  const used = sum(board.expenses);
  const ratio = pledged ? Math.min(1, paid / pledged) * 100 : 0;
  const percent = Math.floor(ratio);
  return (
    <section className="list-card">
      <div className="dues-budget">
        <span className="dues-label">1년 작정 금액 (월 작정액 × 12개월)</span>
        <strong className="dues-hero">{won(pledged)}</strong>
        <div className="dues-meter" role="meter" aria-label="작정 대비 납부" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{ width: `${ratio}%` }} />
        </div>
        <dl className="dues-kinds">
          <div><dt>특별회비</dt><dd>{pledged > 0 && <span>{percent}%</span>}{won(paid)}</dd></div>
          <div><dt>다른 용도 입금</dt><dd>{won(all - paid)}</dd></div>
        </dl>
      </div>
      <dl className="dues-totals">
        <div><dt>모두 입금</dt><dd>{won(all)}</dd></div>
        <div><dt>사용</dt><dd>{used > 0 && '−'}{won(used)}</dd></div>
        <div><dt>남은 돈</dt><dd>{won(board.carry + all - used)}</dd></div>
      </dl>
      {board.carry !== 0 && <p className="dues-carry">남은 돈에는 지난 회기에서 넘어온 {won(board.carry)}이 들어 있어요.</p>}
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
  const [name, setName] = useState(board.members.find(m => m.id === deposit?.memberId)?.name ?? deposit?.name ?? '');
  const [type, setType] = useState<SpecialKind>(deposit?.kind ?? 'SPECIAL');
  const [place, setPlace] = useState(entry && 'place' in entry ? entry.place : '');
  const [amount, setAmount] = useState(entry?.amount ?? 0);
  const [date, setDate] = useState(entry?.date ?? (termOf(today) === term ? today : range.from));
  const [note, setNote] = useState(entry?.note ?? '');
  const save = useDuesMutation(saveSpecialEntry);
  const remove = useDuesMutation(deleteSpecialEntry);
  const member = board.members.find(m => m.name === name.trim()); // 명단에 없으면 적은 이름 그대로 저장한다
  const paid = sum(ofKind(board.deposits, 'SPECIAL').filter(d => d.memberId === member?.id && d.date.slice(0, 7) === date.slice(0, 7)));
  const ready = !!amount && (kind === 'expenses' ? !!place.trim() : !!name.trim() && (type === 'SPECIAL' || !!note.trim()));

  const pick = (nextName: string, nextType: SpecialKind) => {
    setName(nextName);
    setType(nextType);
    if (!entry) setAmount(nextType === 'SPECIAL' ? board.members.find(m => m.name === nextName.trim())?.monthly ?? 0 : 0); // 특별회비는 보통 작정액만큼 낸다
  };

  const submit = () => {
    const common = { date, amount, note: note.trim() };
    save.mutate({
      id: entry?.id ?? null,
      entry: kind === 'deposits'
        ? { table: 'special_deposits', row: { ...common, kind: type, member_id: member?.id ?? null, name: name.trim() } }
        : { table: 'special_expenses', row: { ...common, place: place.trim() } },
    }, {
      onSuccess: () => {
        if (entry) return onClose();
        setName('');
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
        <>
          <div className="segment" role="group" aria-label="입금 종류">
            {KINDS.map(k => <button key={k.kind} type="button" aria-pressed={type === k.kind} onClick={() => pick(name, k.kind)}>{k.label}</button>)}
          </div>
          <div className="form-group">
            <label htmlFor="s-name">낸 사람</label>
            <NamePicker id="s-name" names={board.members.map(m => m.name)} value={name} onChange={n => pick(n, type)} />
            {!entry && member && type === 'SPECIAL' && (
              <ul className="dues-already" aria-label="작정과 이 달 입금">
                <li><span>월 작정</span><b>{member.monthly ? won(member.monthly) : '작정 전'}</b></li>
                <li><span>{Number(date.slice(5, 7))}월 입금한 특별회비</span><b className={paid ? 'done' : undefined}>{paid ? `✓ ${won(paid)}` : '아직'}</b></li>
              </ul>
            )}
          </div>
        </>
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
        <label htmlFor={`s-note-${kind}`}>{kind === 'expenses' ? '사용 내용 (선택)' : type === 'OTHER' ? '용도' : '메모 (선택)'}</label>
        <input id={`s-note-${kind}`} type="text" value={note} maxLength={100} onChange={e => setNote(e.target.value)} autoComplete="off" />
      </div>
      <FormActions pending={save.isPending || remove.isPending} disabled={!ready} error={save.error ?? remove.error} onCancel={onClose}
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
            <span className="dues-who">{'place' in e ? e.place : e.name}{'kind' in e && <span className="dues-label">{KINDS.find(k => k.kind === e.kind)?.label}</span>}{e.note && <span className="dues-label">{e.note}</span>}</span>
            <b>{won(e.amount)}</b>
          </button>
        ))}
        {entries.length > shown.length && <button type="button" className="dues-more" onClick={() => setAll(true)}>전체 {entries.length}건 보기</button>}
      </div>
    </section>
  );
}

/** 특별회비: 작정·납부와 기관별 사용 내역. 보기·관리 권한이 따로다(DB 가 다시 막는다). */
export default function SpecialPage() {
  const { user } = useAuth();
  const allowed = can(user, 'SPECIAL_VIEW');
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
          <EntryList title="사용 내역" kind="expenses" board={b} term={term} />
          <EntryList title="입금 내역" kind="deposits" board={b} term={term} />
          <AccountCard account={b.account} canEdit={b.canEdit} getNumber={getSpecialAccountNumber} saveAccount={saveSpecialAccount} />
          <PledgeLink />
          <MemberList title="월별 특별회비 납부 현황" members={b.members} deposits={ofKind(b.deposits, 'SPECIAL')} term={term} canEdit={b.canEdit} savePledges={saveSpecialPledges} />
        </div>
      )}
    </div>
  );
}
