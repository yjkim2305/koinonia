import { useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { canDues } from '../api/auth';
import { getErrorMessage } from '../api/client';
import {
  deleteEntry, getDuesAccountNumber, getDuesBoard, saveDuesAccount, saveEntry, savePledge, savePledges,
  type DuesAccount, type DuesAccountInput, type DuesBoard, type DepositKind, type DuesDeposit, type DuesMember, type DuesTransfer,
} from '../api/dues';
import MemberCard from '../components/MemberDues';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import {
  KINDS, kindLabel, memberDues, monthlyTotals, OFFERINGS, ofKind, shortWon, sum, TERM_MONTHS, termOf, termProgress, termRange, won,
} from '../lib/dues';
import { shortDate, todayIso } from '../lib/weekly';
import { copyText } from '../utils/share';

const RECENT = 10; // 내역은 처음에 이만큼만 보인다
const REVEAL_MS = 30_000; // 전체 계좌번호를 띄워 두는 시간

function useDuesMutation<T>(fn: (v: T) => Promise<void>) {
  const qc = useQueryClient();
  // 실패해도 새로 받는다 — 다른 사람이 먼저 바꿨을 수 있다
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['dues'] }) });
}

/** 금액 칸. 숫자만 받아 쉼표를 찍어 보여준다. 0 은 빈칸. */
function MoneyInput({ id, value, onChange, autoFocus, placeholder = '20,000' }: { id: string; value: number; onChange: (n: number) => void; autoFocus?: boolean; placeholder?: string }) {
  return (
    <input id={id} type="text" inputMode="numeric" autoComplete="off" autoFocus={autoFocus} placeholder={placeholder}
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
  const [v, setV] = useState<DuesAccountInput>({ bank: account?.bank ?? '', number: '', holder: account?.holder ?? '', password: '' });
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
      <div className="form-group">
        <label htmlFor="d-password">내 비밀번호 (본인 확인)</label>
        <input id="d-password" type="password" value={v.password} maxLength={100} onChange={e => setV({ ...v, password: e.target.value })} autoComplete="current-password" required />
      </div>
      <span className="dues-label">누가 언제 바꿨는지 기록이 남아요.</span>
      <FormActions pending={save.isPending} error={save.error} onCancel={onClose} />
    </form>
  );
}

function AccountCard({ board }: { board: DuesBoard }) {
  const [editing, setEditing] = useState(false);
  const a = board.account;
  // 번호는 누를 때만 받아 이 화면에만 잠깐 둔다
  const reveal = useMutation({ mutationFn: getDuesAccountNumber, gcTime: 0 });
  const [copied, setCopied] = useState<string | null>(null);
  const { data: number, reset } = reveal;
  useEffect(() => {
    if (!number) return;
    const timer = setTimeout(reset, REVEAL_MS);
    return () => clearTimeout(timer);
  }, [number, reset]);
  const copy = async (text: string) => {
    setCopied(await copyText(text) ? '복사됨 ✓' : '복사 실패');
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">입금 통장</h2>
        {board.canEdit && !editing && <button type="button" className="prayer-copy" onClick={() => { reset(); setEditing(true); }}>{a ? '수정' : '등록'}</button>}
      </div>
      <div className="list-card">
        {editing ? <AccountForm account={a} onClose={() => setEditing(false)} /> : a ? (
          <div className="dues-account">
            <div><strong>{number ?? a.masked}</strong><span>{a.bank} · {a.holder}</span></div>
            <button type="button" className="btn btn-secondary" disabled={reveal.isPending} onClick={() => (number ? void copy(number) : reveal.mutate())}>
              {number ? copied ?? '계좌번호 복사' : reveal.isPending ? '불러오는 중...' : '번호 보기'}
            </button>
            {reveal.isError && <span className="field-error" role="alert">{getErrorMessage(reveal.error)}</span>}
          </div>
        ) : <div className="list-empty">아직 등록한 통장이 없어요.</div>}
      </div>
    </section>
  );
}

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

/** 모든 회원의 월 작정액을 한 번에 적는다. 바꾼 사람만 저장한다. */
function PledgeTable({ members, term, onClose }: { members: DuesMember[]; term: number; onClose: () => void }) {
  const [edits, setEdits] = useState<Record<number, number>>({});
  const save = useDuesMutation(savePledges);
  const valueOf = (m: DuesMember) => edits[m.id] ?? m.monthly ?? 0;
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

/** 회원별 납부 현황. 접힌 줄에 열두 달과 안 낸 달이 보이고, 누르면 그 사람의 상세가 펼쳐진다. */
function MemberList({ board, term }: { board: DuesBoard; term: number }) {
  const [editing, setEditing] = useState<number | 'all' | null>(null);
  const [filter, setFilter] = useState('all'); // 'all' | 'late' | 달(그 달을 안 낸 사람)
  const { month, due } = termProgress(term);
  const rows = board.members.map(m => memberDues(m, board.deposits, due));
  const pledged = rows.filter(d => d.member.monthly);
  const unpaid = (m: number) => pledged.filter(d => d.months[TERM_MONTHS.indexOf(m)].filled < d.member.monthly!);
  const late = rows.filter(d => d.behind.length);
  const shown = filter === 'all' ? rows : filter === 'late' ? late : unpaid(Number(filter));
  const started = TERM_MONTHS.slice(0, month !== null ? due + 1 : due);
  return (
    <section className="block">
      <div className="block-head">
        <h2 className="section-title">월별 회비 납부 현황</h2>
        {board.canEdit && rows.length > 0 && editing !== 'all'
          ? <button type="button" className="prayer-copy" onClick={() => setEditing('all')}>작정액 입력</button>
          : <span className="dues-label">작정 {pledged.length}/{rows.length}명</span>}
      </div>
      {editing === 'all' && <div className="list-card dues-pledges"><PledgeTable members={board.members} term={term} onClose={() => setEditing(null)} /></div>}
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
          if (editing === m.id) return <PledgeForm key={m.id} member={m} term={term} onClose={() => setEditing(null)} />;
          return <MemberCard key={m.id} d={d} month={month} due={due} onEdit={board.canEdit ? () => setEditing(m.id) : undefined} />;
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

/** 회원마다 상·하반기 감사예물을 얼마 냈는지 한 줄씩 */
function OfferingList({ board }: { board: DuesBoard }) {
  return (
    <section className="block">
      <div className="block-head"><h2 className="section-title">감사예물</h2></div>
      <table className="list-card dues-offerings">
        <thead><tr><th scope="col">회원</th><th scope="col">상반기</th><th scope="col">하반기</th></tr></thead>
        <tbody>
          {board.members.map(m => (
            <tr key={m.id}>
              <th scope="row">{m.name}</th>
              {OFFERINGS.map(({ kind }) => {
                const paid = sum(ofKind(board.deposits, kind).filter(d => d.memberId === m.id));
                return <td key={kind}>{paid ? <b>{won(paid)}</b> : '아직'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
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
  const gone = !!deposit && deposit.memberId === null; // 회원 명단에서 지워진 사람의 입금
  const [memberId, setMemberId] = useState(deposit?.memberId ?? 0);
  const [kind, setKind] = useState<DepositKind>(deposit?.kind ?? 'DUES');
  const [amount, setAmount] = useState(entry?.amount ?? 0);
  const [date, setDate] = useState(entry?.date ?? (termOf(today) === term ? today : range.from));
  const [note, setNote] = useState(entry?.note ?? '');
  const save = useDuesMutation(saveEntry);
  const remove = useDuesMutation(deleteEntry);

  const pick = (id: number, k: DepositKind) => {
    setMemberId(id);
    setKind(k);
    if (!entry) setAmount(k === 'DUES' ? members?.find(m => m.id === id)?.monthly ?? 0 : 0); // 회비는 보통 작정액만큼 낸다
  };
  const submit = () => save.mutate({ kind: table, id: entry?.id ?? null, input: { date, amount, note, memberId: memberId || undefined, kind: kind === (deposit?.kind ?? 'DUES') ? undefined : kind } }, {
    onSuccess: () => {
      if (entry) return onClose();
      setMemberId(0);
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
          {KINDS.map(k => <button key={k.kind} type="button" aria-pressed={kind === k.kind} onClick={() => pick(memberId, k.kind)}>{k.label}</button>)}
        </div>
      )}
      {members && (
        <div className="form-group">
          <label htmlFor="d-member">회원</label>
          <select id="d-member" value={memberId || ''} onChange={e => pick(Number(e.target.value), kind)} required={!gone}>
            <option value="">{gone ? `${deposit.name} (명단에 없음)` : '골라 주세요'}</option>
            {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          {!entry && memberId > 0 && <PaidAlready deposits={deposits.filter(d => d.memberId === memberId)} date={date} />}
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

/** 회비: 작정액·입금·연합회 송금. 관리자·회장·회계만 보고 적는다(DB 가 다시 막는다). */
export default function DuesPage() {
  const { user } = useAuth();
  const allowed = canDues(user);
  const current = termOf(todayIso());
  const [term, setTerm] = useState(current);
  const board = useQuery({ queryKey: ['dues', term], queryFn: () => getDuesBoard(term), staleTime: 0, refetchOnWindowFocus: true, enabled: allowed });
  const { month } = termProgress(term);
  const b = board.data;

  if (!allowed) return <Navigate to="/" replace />;

  return (
    <div className="dues-page">
      <div className="page-hero"><h1>기관회비</h1></div>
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
          <MonthlyChart deposits={ofKind(b.deposits, 'DUES')} month={month} />
          <MemberList board={b} term={term} />
          <OfferingList board={b} />
          <EntryList title="입금 내역" entries={b.deposits} members={b.members} deposits={b.deposits} term={term} canEdit={b.canEdit} />
          <EntryList title="연합회 송금 내역" entries={b.transfers} term={term} canEdit={b.canEdit} />
        </div>
      )}
    </div>
  );
}
