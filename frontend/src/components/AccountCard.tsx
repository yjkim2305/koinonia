import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { getErrorMessage } from '../api/client';
import type { DuesAccount, DuesAccountInput } from '../api/dues';
import { useDuesMutation } from '../hooks/useDuesMutation';
import { copyText } from '../utils/share';
import { FormActions } from './DuesForm';

const REVEAL_MS = 30_000; // 전체 계좌번호를 띄워 두는 시간

function AccountForm({ account, saveAccount, onClose }: { account: DuesAccount | null; saveAccount: (a: DuesAccountInput) => Promise<void>; onClose: () => void }) {
  const [v, setV] = useState<DuesAccountInput>({ bank: account?.bank ?? '', number: '', holder: account?.holder ?? '', password: '' });
  const save = useDuesMutation(saveAccount);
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

/** 입금 통장. 뒤 4자리만 보이고, 전체 번호는 관리 권한이 있는 사람이 누를 때만 받는다. 기관회비와 특별회비가 같이 쓴다. */
export default function AccountCard({ account: a, canEdit, getNumber, saveAccount }: {
  account: DuesAccount | null; canEdit: boolean; getNumber: () => Promise<string>; saveAccount: (a: DuesAccountInput) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  // 번호는 누를 때만 받아 이 화면에만 잠깐 둔다
  const reveal = useMutation({ mutationFn: getNumber, gcTime: 0 });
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
        {canEdit && !editing && <button type="button" className="prayer-copy" onClick={() => { reset(); setEditing(true); }}>{a ? '수정' : '등록'}</button>}
      </div>
      <div className="list-card">
        {editing ? <AccountForm account={a} saveAccount={saveAccount} onClose={() => setEditing(false)} /> : a ? (
          <div className="dues-account">
            <div><strong>{number ?? a.masked}</strong><span>{a.bank} · {a.holder}</span></div>
            {canEdit && <button type="button" className="btn btn-secondary" disabled={reveal.isPending} onClick={() => (number ? void copy(number) : reveal.mutate())}>
              {number ? copied ?? '계좌번호 복사' : reveal.isPending ? '불러오는 중...' : '번호 보기'}
            </button>}
            {reveal.isError && <span className="field-error" role="alert">{getErrorMessage(reveal.error)}</span>}
          </div>
        ) : <div className="list-empty">아직 등록한 통장이 없어요.</div>}
      </div>
    </section>
  );
}
