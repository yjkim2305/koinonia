import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { can } from '../api/auth';
import { getErrorMessage } from '../api/client';
import { deleteLedgerEntry, getLedger, saveLedgerEntry, saveLedgerOpening, type Flow, type Ledger, type LedgerEntry } from '../api/ledger';
import { FormActions, MoneyInput, TermNav } from '../components/DuesForm';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import { useDuesMutation } from '../hooks/useDuesMutation';
import { sum, TERM_MONTHS, termOf, termRange, won } from '../lib/dues';
import { shortDate, todayIso } from '../lib/weekly';

const FLOWS: { flow: Flow; label: string }[] = [{ flow: 'expense', label: '지출' }, { flow: 'income', label: '수입' }];
const monthOf = (iso: string) => Number(iso.slice(5, 7));
const total = (entries: readonly LedgerEntry[], flow: Flow) => sum(entries.filter(e => e.flow === flow));
const net = (entries: readonly LedgerEntry[]) => total(entries, 'income') - total(entries, 'expense');

/** 장부 한 줄을 적는 칸. 새로 적을 때는 저장해도 열려 있어 이어서 적는다. */
function EntryForm({ entry, term, month, contents, onSaved, onClose }: {
  entry: LedgerEntry | null; term: number; month: number; contents: string[]; onSaved: (date: string) => void; onClose: () => void;
}) {
  const dialog = useDialog();
  const range = termRange(term);
  const today = todayIso();
  const firstDay = `${month === 12 ? term - 1 : term}-${String(month).padStart(2, '0')}-01`;
  const [flow, setFlow] = useState<Flow>(entry?.flow ?? 'expense');
  const [content, setContent] = useState(entry?.content ?? '');
  const [amount, setAmount] = useState(entry?.amount ?? 0);
  const [date, setDate] = useState(entry?.date ?? (today.slice(0, 7) === firstDay.slice(0, 7) ? today : firstDay));
  const save = useDuesMutation(saveLedgerEntry);
  const remove = useDuesMutation(deleteLedgerEntry);

  const submit = () => save.mutate({ id: entry?.id ?? null, input: { date, content, flow, amount } }, {
    onSuccess: () => {
      onSaved(date);
      if (entry) return onClose();
      setContent('');
      setAmount(0);
    },
  });
  const confirmRemove = async (target: LedgerEntry) => {
    const message = `${shortDate(target.date)} ${target.content} ${won(target.amount)} 줄을 지울까요? 되돌릴 수 없어요.`;
    if (await dialog.confirm({ title: '장부 삭제', message, confirmText: '삭제', danger: true })) remove.mutate(target.id, { onSuccess: onClose });
  };

  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); submit(); }}>
      <div className="segment" role="group" aria-label="수입 또는 지출">
        {FLOWS.map(f => <button key={f.flow} type="button" aria-pressed={flow === f.flow} onClick={() => setFlow(f.flow)}>{f.label}</button>)}
      </div>
      <div className="form-group">
        <label htmlFor="l-content">내용</label>
        <input id="l-content" type="text" list="l-contents" value={content} maxLength={60} onChange={e => setContent(e.target.value)} autoComplete="off" required />
        <datalist id="l-contents">{contents.map(c => <option key={c} value={c} />)}</datalist>
      </div>
      <div className="dues-pair">
        <div className="form-group">
          <label htmlFor="l-amount">금액 (원)</label>
          <MoneyInput id="l-amount" value={amount} onChange={setAmount} placeholder="0" />
        </div>
        <div className="form-group">
          <label htmlFor="l-date">날짜</label>
          <input id="l-date" type="date" value={date} min={range.from} max={range.to} onChange={e => setDate(e.target.value)} required />
        </div>
      </div>
      <FormActions pending={save.isPending || remove.isPending} disabled={!amount || !content.trim()} error={save.error ?? remove.error} onCancel={onClose}
        onDelete={entry ? () => void confirmRemove(entry) : undefined} />
    </form>
  );
}

/** 전년이월. 지우면 지난 회기 장부의 남은 금액을 그대로 이어 온다. */
function OpeningForm({ ledger, term, onClose }: { ledger: Ledger; term: number; onClose: () => void }) {
  const [amount, setAmount] = useState(Math.max(0, ledger.opening));
  const save = useDuesMutation(saveLedgerOpening);
  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); save.mutate({ term, amount }, { onSuccess: onClose }); }}>
      <div className="form-group">
        <label htmlFor="l-opening">전년이월 (원)</label>
        <MoneyInput id="l-opening" value={amount} onChange={setAmount} autoFocus placeholder="0" />
      </div>
      <span className="dues-label">{ledger.openingFixed ? '삭제하면 지난 회기 장부의 남은 금액을 이어 와요.' : '지금은 지난 회기 장부에서 이어 온 금액이에요. 실제 통장과 다르면 고쳐 주세요.'}</span>
      <FormActions pending={save.isPending} error={save.error} onCancel={onClose}
        onDelete={ledger.openingFixed ? () => save.mutate({ term, amount: null }, { onSuccess: onClose }) : undefined} />
    </form>
  );
}

function MonthLedger({ ledger, term, month, onMonth, canEdit }: { ledger: Ledger; term: number; month: number; onMonth: (month: number) => void; canEdit: boolean }) {
  const [editing, setEditing] = useState<number | 'new' | 'opening' | null>(null);
  const index = TERM_MONTHS.indexOf(month);
  const before = ledger.entries.filter(e => TERM_MONTHS.indexOf(monthOf(e.date)) < index);
  const entries = ledger.entries.filter(e => monthOf(e.date) === month);
  const carry = ledger.opening + net(before);
  const rows = entries.map((e, i) => ({ e, balance: carry + net(entries.slice(0, i + 1)) }));
  const contents = [...new Set(ledger.entries.map(e => e.content))];
  const close = () => setEditing(null);
  const form = (entry: LedgerEntry | null) => (
    <EntryForm key={entry?.id ?? 'new'} entry={entry} term={term} month={month} contents={contents} onSaved={date => onMonth(monthOf(date))} onClose={close} />
  );
  const carryBody = (
    <>
      <span className="ledger-no">1<span>{month}.1</span></span>
      <span className="dues-who">{index ? '전월이월' : '전년이월'}</span>
      <b>{won(carry)}</b>
    </>
  );

  return (
    <>
      <div className="ledger-months" role="group" aria-label="장부 달">
        {TERM_MONTHS.map(m => (
          <button key={m} type="button" aria-pressed={m === month} onClick={() => { close(); onMonth(m); }}>{m}월</button>
        ))}
      </div>

      <section className="list-card">
        <div className="dues-budget">
          <span className="dues-label">{month}월 남은 금액</span>
          <strong className="dues-hero">{won(carry + net(entries))}</strong>
        </div>
        <dl className="dues-totals">
          <div><dt>{index ? '전월이월' : '전년이월'}</dt><dd>{won(carry)}</dd></div>
          <div><dt>수입</dt><dd>{won(total(entries, 'income'))}</dd></div>
          <div><dt>지출</dt><dd>{won(total(entries, 'expense'))}</dd></div>
        </dl>
      </section>

      <section className="block">
        <div className="block-head">
          <h2 className="section-title">{month}월 장부</h2>
          {canEdit && editing !== 'new' && <button type="button" className="prayer-copy" aria-label="장부 추가" onClick={() => setEditing('new')}>+ 추가</button>}
        </div>
        <div className="list-card">
          {editing === 'new' && form(null)}
          {editing === 'opening' ? <OpeningForm ledger={ledger} term={term} onClose={close} />
            : index || !canEdit ? <div className="dues-entry">{carryBody}</div>
              : <button type="button" className="dues-entry" onClick={() => setEditing('opening')}>{carryBody}</button>}
          {rows.map(({ e, balance }, i) => editing === e.id ? form(e) : (
            <button key={e.id} type="button" className="dues-entry" disabled={!canEdit} onClick={() => setEditing(e.id)}>
              <span className="ledger-no">{i + 2}<span>{month}.{Number(e.date.slice(8))}</span></span>
              <span className="dues-who">{e.content}</span>
              <span className="ledger-amount">
                <b className={e.flow}>{e.flow === 'income' ? '+' : '−'}{won(e.amount)}</b>
                <span>남은 {won(balance)}</span>
              </span>
            </button>
          ))}
          {entries.length === 0 && editing !== 'new' && <div className="list-empty">{month}월에 적은 내역이 없어요.</div>}
        </div>
        <table className="list-card dues-offerings ledger-sums">
          <thead><tr><th scope="col">합계</th><th scope="col">수입</th><th scope="col">지출</th></tr></thead>
          <tbody>
            {([['월계', entries], ['누계', [...before, ...entries]]] as const).map(([label, list]) => (
              <tr key={label}><th scope="row">{label}</th><td><b>{won(total(list, 'income'))}</b></td><td><b>{won(total(list, 'expense'))}</b></td></tr>
            ))}
          </tbody>
        </table>
        <p className="block-hint">{canEdit && '줄을 누르면 고치거나 지울 수 있어요. '}누계는 12월부터 더한 금액이고 이월금은 빼고 세요. 기관회비 화면의 입금 내역은 장부에 자동으로 들어오지 않으니 따로 적어 주세요.</p>
      </section>
    </>
  );
}

/** 회계 장부: 달마다 수입·지출과 남은 금액. 권한은 기관회비와 같다(DB 가 다시 막는다). */
export default function LedgerPage() {
  const { user } = useAuth();
  const allowed = can(user, 'DUES_VIEW');
  const canEdit = can(user, 'DUES');
  const today = todayIso();
  const [term, setTerm] = useState(termOf(today));
  const [month, setMonth] = useState(monthOf(today));
  const ledger = useQuery({ queryKey: ['dues', 'ledger', term], queryFn: () => getLedger(term), staleTime: 0, enabled: allowed });

  if (!allowed) return <Navigate to="/" replace />;

  return (
    <div className="dues-page">
      <div className="page-hero"><h1>회계 장부</h1></div>
      <Link to="/dues" className="ledger-back">‹ 기관회비</Link>
      <TermNav term={term} onChange={setTerm} />
      {ledger.isError && <div className="alert alert-error" role="alert">{getErrorMessage(ledger.error)}</div>}
      {ledger.isPending && <div className="muted">불러오는 중...</div>}
      {ledger.data && <MonthLedger key={term} ledger={ledger.data} term={term} month={month} onMonth={setMonth} canEdit={canEdit} />}
    </div>
  );
}
