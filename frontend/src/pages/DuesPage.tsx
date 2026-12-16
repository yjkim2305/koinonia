import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { can } from '../api/auth';
import { getErrorMessage } from '../api/client';
import {
  deleteEntry, getDuesAccountNumber, getDuesBoard, saveDuesAccount, saveEntry, savePledges,
  type DuesBoard, type DepositKind, type DuesDeposit, type DuesMember, type DuesTransfer,
} from '../api/dues';
import AccountCard from '../components/AccountCard';
import { FormActions, MoneyInput, TermNav } from '../components/DuesForm';
import Icon from '../components/Icons';
import MemberList from '../components/MemberList';
import PledgeLink from '../components/PledgeLink';
import NamePicker from '../components/NamePicker';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import { useDuesMutation } from '../hooks/useDuesMutation';
import {
  KINDS, kindLabel, monthlyTotals, OFFERINGS, ofKind, shortWon, sum, TERM_MONTHS, termOf, termProgress, termRange, won,
} from '../lib/dues';
import { shortDate, todayIso } from '../lib/weekly';

const RECENT = 5; // 내역은 처음에 이만큼만 보인다

/** 예산 대비 걷은 회비, 감사예물, 통장 잔액. 예산은 회비만 잡는다. */
function Summary({ board }: { board: DuesBoard }) {
  const budget = board.members.reduce((t, m) => t + (m.monthly ?? 0), 0) * 12;
  const paid = sum(board.deposits);
  const dues = sum(ofKind(board.deposits, 'DUES'));
  const sent = sum(board.transfers);
  const ratio = budget ? Math.min(1, dues / budget) * 100 : 0;
  const percent = Math.floor(ratio);
  return (
    <section className="list-card">
      <div className="dues-budget">
        <span className="dues-label">1년 예상 예산 (회비 작정액 × 12개월)</span>
        <strong className="dues-hero">{won(budget)}</strong>
        <div className="dues-meter" role="meter" aria-label="예산 대비 걷은 회비" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{ width: `${ratio}%` }} />
        </div>
        <span className="dues-label">
          {!budget ? '회원별 작정액을 적으면 예산이 계산돼요.' : dues < budget ? `회비 예산까지 ${won(budget - dues)} 남았어요.` : '회비 예산을 다 채웠어요.'}
        </span>
        <dl className="dues-kinds">
          <div><dt>회비</dt><dd>{budget > 0 && <span>{percent}%</span>}{won(dues)}</dd></div>
          {OFFERINGS.map(({ kind, label }) => {
            const rows = ofKind(board.deposits, kind);
            return <div key={kind}><dt>{label}</dt><dd><span>{new Set(rows.map(d => d.memberId ?? d.name)).size}명</span>{won(sum(rows))}</dd></div>;
          })}
        </dl>
      </div>
      <dl className="dues-totals">
        <div><dt>모두 걷은 금액</dt><dd>{won(paid)}</dd></div>
        <div><dt>연합회 송금</dt><dd>{sent > 0 && '−'}{won(sent)}</dd></div>
        <div><dt>통장 보관 중</dt><dd>{won(board.carry + paid - sent)}</dd></div>
      </dl>
      {board.carry !== 0 && <p className="dues-carry">통장 보관 중에는 지난 회기에서 넘어온 {won(board.carry)}이 들어 있어요.</p>}
    </section>
  );
}

/** 월별 걷은 회비. 막대를 누르면 그 달의 정확한 금액이 나온다. month 는 이번 달(지난 회기를 볼 때는 null). */
function MonthlyChart({ deposits, month }: { deposits: DuesDeposit[]; month: number | null }) {
  const [picked, setPicked] = useState(month);
  const totals = monthlyTotals(deposits);
  const max = Math.max(...totals, 1);
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">월별 걷은 회비</h2>
        {picked !== null && <span className="dues-label">{picked}월 <b>{won(totals[TERM_MONTHS.indexOf(picked)])}</b></span>}
      </div>
      <div className="list-card dues-chart">
        {TERM_MONTHS.map((m, i) => (
          <button key={m} type="button" className="dues-col" aria-pressed={picked === m} aria-label={`${m}월 ${won(totals[i])}`} title={`${m}월 ${won(totals[i])}`} onClick={() => setPicked(m)}>
            <span className="dues-plot">
              {totals[i] > 0 && <><span className="dues-value">{shortWon(totals[i])}</span><span className="dues-bar" style={{ height: `${(totals[i] / max) * 100}%` }} /></>}
            </span>
            <span className="dues-month">{m}월</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** 입금을 적을 때 고른 회원이 이미 낸 것: 그 달 회비, 상·하반기 감사예물. 두 번 적는 것을 막는다. */
function PaidAlready({ deposits, date }: { deposits: DuesDeposit[]; date: string }) {
  const month = Number(date.slice(5, 7));
  return (
    <ul className="dues-already" aria-label="이미 등록한 입금">
      {KINDS.map(({ kind, label }) => {
        const paid = sum(ofKind(deposits, kind).filter(d => kind !== 'DUES' || d.date.slice(0, 7) === date.slice(0, 7)));
        return <li key={kind}><span>{kind === 'DUES' ? `${month}월 입금한 회비` : label}</span><b className={paid ? 'done' : undefined}>{paid ? `✓ ${won(paid)}` : '아직'}</b></li>;
      })}
    </ul>
  );
}

type Entry = DuesDeposit | DuesTransfer;

/** 입금·송금 한 건을 적는 칸. members 가 있으면 입금이다. 새로 적을 때는 저장해도 열려 있어 이어서 적는다. */
function EntryForm({ entry, members, deposits = [], term, onClose }: { entry: Entry | null; members?: DuesMember[]; deposits?: DuesDeposit[]; term: number; onClose: () => void }) {
  const dialog = useDialog();
  const table = members ? 'deposits' : 'transfers';
  const range = termRange(term);
  const today = todayIso();
  const deposit = entry && 'memberId' in entry ? entry : null;
  const [name, setName] = useState(members?.find(m => m.id === deposit?.memberId)?.name ?? deposit?.name ?? '');
  const [kind, setKind] = useState<DepositKind>(deposit?.kind ?? 'DUES');
  const [amount, setAmount] = useState(entry?.amount ?? 0);
  const [date, setDate] = useState(entry?.date ?? (termOf(today) === term ? today : range.from));
  const [note, setNote] = useState(entry?.note ?? '');
  const save = useDuesMutation(saveEntry);
  const remove = useDuesMutation(deleteEntry);

  const member = members?.find(m => m.name === name.trim()); // 명단에 없으면 적은 이름 그대로 저장한다
  const pick = (nextName: string, k: DepositKind) => {
    setName(nextName);
    setKind(k);
    if (!entry) setAmount(k === 'DUES' ? members?.find(m => m.name === nextName.trim())?.monthly ?? 0 : 0); // 회비는 보통 작정액만큼 낸다
  };
  const submit = () => save.mutate({ kind: table, id: entry?.id ?? null, input: { date, amount, note, ...(members && (member ? { memberId: member.id } : { memberId: null, name: name.trim() })), kind: kind === (deposit?.kind ?? 'DUES') ? undefined : kind } }, {
    onSuccess: () => {
      if (entry) return onClose();
      setName('');
      setAmount(0);
      setNote('');
    },
  });
  const confirmRemove = async (target: Entry) => {
    const message = `${shortDate(target.date)} ${deposit ? `${deposit.name} ${kindLabel(deposit.kind)}` : '송금'} ${won(target.amount)} 내역을 지울까요? 되돌릴 수 없어요.`;
    if (await dialog.confirm({ title: '내역 삭제', message, confirmText: '삭제', danger: true })) remove.mutate({ kind: table, id: target.id }, { onSuccess: onClose });
  };

  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); submit(); }}>
      {members && (
        <div className="segment" role="group" aria-label="입금 종류">
          {KINDS.map(k => <button key={k.kind} type="button" aria-pressed={kind === k.kind} onClick={() => pick(name, k.kind)}>{k.label}</button>)}
        </div>
      )}
      {members && (
        <div className="form-group">
          <label htmlFor="d-member">낸 사람</label>
          <NamePicker id="d-member" names={members.map(m => m.name)} value={name} onChange={n => pick(n, kind)} />
          {!entry && member && <PaidAlready deposits={deposits.filter(d => d.memberId === member.id)} date={date} />}
        </div>
      )}
      <div className="dues-pair">
        <div className="form-group">
          <label htmlFor="d-amount">금액 (원)</label>
          <MoneyInput id="d-amount" value={amount} onChange={setAmount} />
        </div>
        <div className="form-group">
          <label htmlFor="d-date">날짜</label>
          <input id="d-date" type="date" value={date} min={range.from} max={range.to} onChange={e => setDate(e.target.value)} required />
        </div>
      </div>
      <div className="form-group">
        <label htmlFor="d-note">메모 (선택)</label>
        <input id="d-note" type="text" value={note} maxLength={100} onChange={e => setNote(e.target.value)} autoComplete="off" />
      </div>
      <FormActions pending={save.isPending || remove.isPending} disabled={!amount || (!!members && !name.trim())} error={save.error ?? remove.error} onCancel={onClose}
        onDelete={entry ? () => void confirmRemove(entry) : undefined} />
    </form>
  );
}

function EntryList({ title, entries, members, deposits, term, canEdit }: {
  title: string; entries: Entry[]; members?: DuesMember[]; deposits?: DuesDeposit[]; term: number; canEdit: boolean;
}) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [all, setAll] = useState(false);
  const shown = all ? entries : entries.slice(0, RECENT);
  const close = () => setEditing(null);
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">{title}</h2>
        {canEdit && editing !== 'new' && <button type="button" className="prayer-copy" aria-label={`${title} 추가`} onClick={() => setEditing('new')}>+ 추가</button>}
      </div>
      <div className="list-card">
        {editing === 'new' && <EntryForm entry={null} members={members} deposits={deposits} term={term} onClose={close} />}
        {entries.length === 0 && editing !== 'new' && <div className="list-empty">이 회기 {title}이 없어요.</div>}
        {shown.map(e => {
          if (editing === e.id) return <EntryForm key={e.id} entry={e} members={members} term={term} onClose={close} />;
          const body = (
            <>
              <span className="dues-date">{shortDate(e.date)}</span>
              <span className="dues-who">{'name' in e ? e.name : '연합 남전도회'}{'kind' in e && <span className="dues-label">{kindLabel(e.kind)}</span>}{e.note && <span className="dues-label">{e.note}</span>}</span>
              <b>{won(e.amount)}</b>
            </>
          );
          return canEdit
            ? <button key={e.id} type="button" className="dues-entry" onClick={() => setEditing(e.id)}>{body}</button>
            : <div key={e.id} className="dues-entry">{body}</div>;
        })}
        {entries.length > shown.length && <button type="button" className="dues-more" onClick={() => setAll(true)}>전체 {entries.length}건 보기</button>}
      </div>
    </section>
  );
}

/** 회비: 작정액·입금·연합회 송금. 보기·관리 권한이 따로다(DB 가 다시 막는다). */
export default function DuesPage() {
  const { user } = useAuth();
  const allowed = can(user, 'DUES_VIEW');
  const current = termOf(todayIso());
  const [term, setTerm] = useState(current);
  const board = useQuery({ queryKey: ['dues', term], queryFn: () => getDuesBoard(term), staleTime: 0, refetchOnWindowFocus: true, enabled: allowed });
  const { month } = termProgress(term);
  const b = board.data;

  if (!allowed) return <Navigate to="/" replace />;

  return (
    <div className="dues-page">
      <div className="page-hero"><h1>기관회비</h1></div>
      <TermNav term={term} onChange={setTerm} />
      <Link to="/dues/ledger" className="list-card dues-ledger-link"><Icon name="book" size={20} /><b>회계 장부</b><span className="dues-label">달마다 수입·지출</span><Icon name="chevron" size={16} /></Link>

      {board.isError && <div className="alert alert-error" role="alert">{getErrorMessage(board.error)}</div>}
      {board.isPending && <div className="muted">불러오는 중...</div>}

      {b && (
        <div key={term}>
          <Summary board={b} />
          <AccountCard account={b.account} canEdit={b.canEdit} getNumber={getDuesAccountNumber} saveAccount={saveDuesAccount} />
          <EntryList title="입금 내역" entries={b.deposits} members={b.members} deposits={b.deposits} term={term} canEdit={b.canEdit} />
          <EntryList title="연합회 송금 내역" entries={b.transfers} term={term} canEdit={b.canEdit} />
          <MonthlyChart deposits={ofKind(b.deposits, 'DUES')} month={month} />
          <PledgeLink />
          <MemberList title="월별 회비 납부 현황" members={b.members} deposits={ofKind(b.deposits, 'DUES')} term={term} canEdit={b.canEdit} savePledges={savePledges} />
        </div>
      )}
    </div>
  );
}
