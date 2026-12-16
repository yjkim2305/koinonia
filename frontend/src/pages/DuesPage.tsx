import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getErrorMessage } from '../api/client';
import {
  deleteEntry, getDuesBoard, saveDuesAccount, saveEntry, savePledge,
  type DuesAccount, type DuesBoard, type DuesDeposit, type DuesMember, type DuesTransfer,
} from '../api/dues';
import { useDialog } from '../contexts/dialog';
import { monthlyTotals, monthsCovered, shortWon, sum, TERM_MONTHS, termOf, termRange, won } from '../lib/dues';
import { ALL_DEPTS, groupByDept } from '../lib/members';
import { CARE_DEPTS } from '../lib/titles';
import { shortDate, todayIso } from '../lib/weekly';
import { copyText } from '../utils/share';

const RECENT = 10; // 내역은 처음에 이만큼만 보인다

function useDuesMutation<T>(fn: (v: T) => Promise<void>) {
  const qc = useQueryClient();
  // 실패해도 새로 받는다 — 다른 사람이 먼저 바꿨을 수 있다
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['dues'] }) });
}

/** 금액 칸. 숫자만 받아 쉼표를 찍어 보여준다. 0 은 빈칸. */
function MoneyInput({ id, value, onChange, autoFocus }: { id: string; value: number; onChange: (n: number) => void; autoFocus?: boolean }) {
  return (
    <input id={id} type="text" inputMode="numeric" autoComplete="off" autoFocus={autoFocus} placeholder="20,000"
      value={value ? value.toLocaleString('ko-KR') : ''} onChange={e => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 9)))} />
  );
}

function FormActions({ pending, disabled, error, onCancel, onDelete }: {
  pending: boolean; disabled?: boolean; error: unknown; onCancel: () => void; onDelete?: () => void;
}) {
  return (
    <>
      {!!error && <div className="field-error" role="alert">{getErrorMessage(error)}</div>}
      <div className="prayer-editor-actions">
        {onDelete && <button type="button" className="prayer-delete" disabled={pending} onClick={onDelete}>삭제</button>}
        <button type="button" className="btn btn-secondary" disabled={pending} onClick={onCancel}>닫기</button>
        <button type="submit" className="btn btn-primary" disabled={pending || disabled}>{pending ? '저장 중...' : '저장'}</button>
      </div>
    </>
  );
}

function AccountForm({ account, onClose }: { account: DuesAccount | null; onClose: () => void }) {
  const [v, setV] = useState<DuesAccount>(account ?? { bank: '', number: '', holder: '' });
  const save = useDuesMutation(saveDuesAccount);
  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); save.mutate(v, { onSuccess: onClose }); }}>
      <div className="form-group">
        <label htmlFor="d-number">계좌번호</label>
        <input id="d-number" type="text" value={v.number} maxLength={30} placeholder="숫자와 - 만" onChange={e => setV({ ...v, number: e.target.value })} autoComplete="off" required />
      </div>
      <div className="dues-pair">
        <div className="form-group">
          <label htmlFor="d-bank">은행</label>
          <input id="d-bank" type="text" value={v.bank} maxLength={20} onChange={e => setV({ ...v, bank: e.target.value })} autoComplete="off" required />
        </div>
        <div className="form-group">
          <label htmlFor="d-holder">예금주</label>
          <input id="d-holder" type="text" value={v.holder} maxLength={20} onChange={e => setV({ ...v, holder: e.target.value })} autoComplete="off" required />
        </div>
      </div>
      <FormActions pending={save.isPending} error={save.error} onCancel={onClose} />
    </form>
  );
}

function AccountCard({ board }: { board: DuesBoard }) {
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const a = board.account;
  const copy = async (text: string) => {
    setCopied(await copyText(text) ? '복사됨 ✓' : '복사 실패');
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">입금 통장</h2>
        {board.canEdit && !editing && <button type="button" className="prayer-copy" onClick={() => setEditing(true)}>{a ? '수정' : '등록'}</button>}
      </div>
      <div className="list-card">
        {editing ? <AccountForm account={a} onClose={() => setEditing(false)} /> : a ? (
          <div className="dues-account">
            <div><strong>{a.number}</strong><span>{a.bank} · {a.holder}</span></div>
            <button type="button" className="btn btn-secondary" onClick={() => void copy(a.number)}>{copied ?? '계좌번호 복사'}</button>
          </div>
        ) : <div className="list-empty">아직 등록한 통장이 없어요.</div>}
      </div>
    </section>
  );
}

/** 예산 대비 걷은 금액과 통장 잔액 */
function Summary({ board }: { board: DuesBoard }) {
  const budget = board.members.reduce((t, m) => t + (m.monthly ?? 0), 0) * 12;
  const paid = sum(board.deposits);
  const sent = sum(board.transfers);
  const ratio = budget ? Math.min(1, paid / budget) * 100 : 0;
  const percent = Math.floor(ratio);
  return (
    <section className="list-card">
      <div className="dues-budget">
        <span className="dues-label">1년 예상 예산 (작정액 × 12개월)</span>
        <strong className="dues-hero">{won(budget)}</strong>
        <div className="dues-meter" role="meter" aria-label="예산 대비 걷은 금액" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{ width: `${ratio}%` }} />
        </div>
        <span className="dues-label">
          {!budget ? '회원별 작정액을 적으면 예산이 계산돼요.' : paid < budget ? `${percent}% 걷힘 · 남은 ${won(budget - paid)}` : '예산을 다 채웠어요.'}
        </span>
      </div>
      <dl className="dues-totals">
        <div><dt>걷은 금액</dt><dd>{won(paid)}</dd></div>
        <div><dt>연합회 송금</dt><dd>{sent > 0 && '−'}{won(sent)}</dd></div>
        <div><dt>통장 보관 중</dt><dd>{won(board.carry + paid - sent)}</dd></div>
      </dl>
      {board.carry !== 0 && <p className="dues-carry">통장 보관 중에는 지난 회기에서 넘어온 {won(board.carry)}이 들어 있어요.</p>}
    </section>
  );
}

/** 월별 걷은 금액. 막대를 누르면 그 달의 정확한 금액이 나온다. month 는 이번 달(지난 회기를 볼 때는 null). */
function MonthlyChart({ deposits, month }: { deposits: DuesDeposit[]; month: number | null }) {
  const [picked, setPicked] = useState(month);
  const totals = monthlyTotals(deposits);
  const max = Math.max(...totals, 1);
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">월별 걷은 금액</h2>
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

function PledgeForm({ member, term, onClose }: { member: DuesMember; term: number; onClose: () => void }) {
  const [monthly, setMonthly] = useState(member.monthly ?? 0);
  const save = useDuesMutation(savePledge);
  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); save.mutate({ term, memberId: member.id, monthly }, { onSuccess: onClose }); }}>
      <div className="form-group">
        <label htmlFor="d-pledge">{member.name} 월 작정액 (원)</label>
        <MoneyInput id="d-pledge" value={monthly} onChange={setMonthly} autoFocus />
      </div>
      {!!member.monthly && !monthly && <span className="dues-label">비워서 저장하면 작정을 지워요.</span>}
      <FormActions pending={save.isPending} disabled={monthly === (member.monthly ?? 0)} error={save.error} onCancel={onClose} />
    </form>
  );
}

/** 한 사람의 작정과 납부. 열두 칸은 열두 달이고 낸 만큼 앞에서부터 찬다. */
function MemberStatus({ member: m, paid, month }: { member: DuesMember; paid: number; month: number | null }) {
  const covered = m.monthly ? monthsCovered(paid, m.monthly) : 0;
  return (
    <>
      <span className="dues-member-head">
        <span className="contact-name">{m.name}</span>
        <span className="dues-label">{m.monthly ? `월 ${won(m.monthly)}` : '작정 전'}</span>
        <b>{won(paid)}</b>
      </span>
      {!!m.monthly && (
        <>
          <span className="dues-strip" aria-hidden="true">
            {TERM_MONTHS.map((x, i) => <span key={x} className={x === month ? 'now' : undefined}><span style={{ width: `${Math.max(0, Math.min(1, covered - i)) * 100}%` }} /></span>)}
          </span>
          <span className="dues-label">{Math.floor(covered)}개월분 냄 · 1년 작정 {won(m.monthly * 12)}</span>
        </>
      )}
    </>
  );
}

function MemberList({ board, term, month }: { board: DuesBoard; term: number; month: number | null }) {
  const [dept, setDept] = useState(ALL_DEPTS);
  const [editing, setEditing] = useState<number | null>(null);
  const members = groupByDept(board.members, dept).flatMap(g => g.members);
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">회원별 납부 현황</h2>
        <span className="dues-label">작정 {board.members.filter(m => m.monthly).length}/{board.members.length}명</span>
      </div>
      <div className="segment" role="group" aria-label="부">
        {[ALL_DEPTS, ...CARE_DEPTS].map(name => <button key={name} type="button" aria-pressed={dept === name} onClick={() => setDept(name)}>{name}</button>)}
      </div>
      <div className="list-card dues-members">
        {members.length === 0 && <div className="list-empty">아직 등록된 회원이 없어요.</div>}
        {members.map(m => {
          if (editing === m.id) return <PledgeForm key={m.id} member={m} term={term} onClose={() => setEditing(null)} />;
          const status = <MemberStatus member={m} paid={sum(board.deposits.filter(d => d.memberId === m.id))} month={month} />;
          return board.canEdit
            ? <button key={m.id} type="button" className="dues-member" onClick={() => setEditing(m.id)}>{status}</button>
            : <div key={m.id} className="dues-member">{status}</div>;
        })}
      </div>
      <p className="block-hint">
        열두 칸은 12월부터 11월까지고, 낸 만큼 앞에서부터 차요.{month !== null && ' 테두리가 있는 칸이 이번 달이에요.'}{board.canEdit && ' 회원을 누르면 작정액을 적을 수 있어요.'}
      </p>
    </section>
  );
}

type Entry = DuesDeposit | DuesTransfer;

/** 입금·송금 한 건을 적는 칸. members 가 있으면 입금이다. 새로 적을 때는 저장해도 열려 있어 이어서 적는다. */
function EntryForm({ entry, members, term, onClose }: { entry: Entry | null; members?: DuesMember[]; term: number; onClose: () => void }) {
  const dialog = useDialog();
  const kind = members ? 'deposits' : 'transfers';
  const range = termRange(term);
  const today = todayIso();
  const deposit = entry && 'memberId' in entry ? entry : null;
  const gone = !!deposit && deposit.memberId === null; // 회원 명단에서 지워진 사람의 입금
  const [memberId, setMemberId] = useState(deposit?.memberId ?? 0);
  const [amount, setAmount] = useState(entry?.amount ?? 0);
  const [date, setDate] = useState(entry?.date ?? (termOf(today) === term ? today : range.from));
  const [note, setNote] = useState(entry?.note ?? '');
  const save = useDuesMutation(saveEntry);
  const remove = useDuesMutation(deleteEntry);

  const pickMember = (id: number) => {
    setMemberId(id);
    if (!entry) setAmount(members?.find(m => m.id === id)?.monthly ?? 0); // 보통 작정액만큼 낸다
  };
  const submit = () => save.mutate({ kind, id: entry?.id ?? null, input: { date, amount, note, memberId: memberId || undefined } }, {
    onSuccess: () => {
      if (entry) return onClose();
      setMemberId(0);
      setAmount(0);
      setNote('');
    },
  });
  const confirmRemove = async (target: Entry) => {
    const message = `${shortDate(target.date)} ${deposit?.name ?? '송금'} ${won(target.amount)} 내역을 지울까요? 되돌릴 수 없어요.`;
    if (await dialog.confirm({ title: '내역 삭제', message, confirmText: '삭제', danger: true })) remove.mutate({ kind, id: target.id }, { onSuccess: onClose });
  };

  return (
    <form className="dues-form" onSubmit={e => { e.preventDefault(); submit(); }}>
      {members && (
        <div className="form-group">
          <label htmlFor="d-member">회원</label>
          <select id="d-member" value={memberId || ''} onChange={e => pickMember(Number(e.target.value))} required={!gone}>
            <option value="">{gone ? `${deposit.name} (명단에 없음)` : '골라 주세요'}</option>
            {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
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
      <FormActions pending={save.isPending || remove.isPending} disabled={!amount} error={save.error ?? remove.error} onCancel={onClose}
        onDelete={entry ? () => void confirmRemove(entry) : undefined} />
    </form>
  );
}

function EntryList({ title, entries, members, term, canEdit }: {
  title: string; entries: Entry[]; members?: DuesMember[]; term: number; canEdit: boolean;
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
        {editing === 'new' && <EntryForm entry={null} members={members} term={term} onClose={close} />}
        {entries.length === 0 && editing !== 'new' && <div className="list-empty">이 회기 {title}이 없어요.</div>}
        {shown.map(e => {
          if (editing === e.id) return <EntryForm key={e.id} entry={e} members={members} term={term} onClose={close} />;
          const body = (
            <>
              <span className="dues-date">{shortDate(e.date)}</span>
              <span className="dues-who">{'name' in e ? e.name : '연합 남전도회'}{e.note && <span className="dues-label">{e.note}</span>}</span>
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

/** 회비: 작정액·입금·연합회 송금. 회원 모두가 보고, 회계가 적는다(canEdit 은 DB 가 정하고 RLS 가 다시 막는다). */
export default function DuesPage() {
  const today = todayIso();
  const current = termOf(today);
  const [term, setTerm] = useState(current);
  const board = useQuery({ queryKey: ['dues', term], queryFn: () => getDuesBoard(term), staleTime: 0, refetchOnWindowFocus: true });
  const month = term === current ? Number(today.slice(5, 7)) : null;
  const b = board.data;

  return (
    <div className="dues-page">
      <div className="page-hero"><h1>회비</h1></div>
      <div className="dues-term">
        <button type="button" aria-label="지난 회기" onClick={() => setTerm(term - 1)}>‹</button>
        <span><b>{term}년 회기</b>{term - 1}.12 ~ {term}.11</span>
        <button type="button" aria-label="다음 회기" disabled={term > current} onClick={() => setTerm(term + 1)}>›</button>
      </div>

      {board.isError && <div className="alert alert-error" role="alert">{getErrorMessage(board.error)}</div>}
      {board.isPending && <div className="muted">불러오는 중...</div>}

      {b && (
        <div key={term}>
          <Summary board={b} />
          <AccountCard board={b} />
          <MonthlyChart deposits={b.deposits} month={month} />
          <MemberList board={b} term={term} month={month} />
          <EntryList title="입금 내역" entries={b.deposits} members={b.members} term={term} canEdit={b.canEdit} />
          <EntryList title="연합회 송금 내역" entries={b.transfers} term={term} canEdit={b.canEdit} />
        </div>
      )}
    </div>
  );
}
