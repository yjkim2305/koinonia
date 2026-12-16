import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getErrorMessage } from '../api/client';
import { findPledgeNames, NAME_QUERY_MIN, submitPledge } from '../api/pledge';
import AuthShell from '../components/AuthShell';
import { MoneyInput } from '../components/DuesForm';
import NamePicker from '../components/NamePicker';
import { useAuth } from '../contexts/auth';
import { pledgeTerm, won } from '../lib/dues';
import { cleanName } from '../lib/supabase';

/** 회비 작정: 로그인하지 않아도 연다. 이름이 회원 명단과 같으면 그 회원의 기관회비·특별회비 월 작정액으로 들어간다. */
export default function PledgePage() {
  const { user, isAuthenticated } = useAuth();
  const qc = useQueryClient();
  const [typed, setTyped] = useState<string | null>(null);
  const [dues, setDues] = useState(0);
  const [special, setSpecial] = useState(0);
  const name = typed ?? user?.name ?? '';
  const query = cleanName(name);
  const found = useQuery({ queryKey: ['pledge-names', query], queryFn: () => findPledgeNames(query), enabled: query.length >= NAME_QUERY_MIN, staleTime: 60_000, retry: false });
  const hint = query.length < NAME_QUERY_MIN ? '두 글자부터 찾아요. 초성(ㄱㅊㅅ)으로도 찾을 수 있어요.' : found.data ? '회원 명단에서 찾지 못했어요. 이름을 확인해 주세요.' : '';
  const save = useMutation({ mutationFn: submitPledge, onSuccess: () => qc.invalidateQueries({ queryKey: ['dues'] }) });
  const term = pledgeTerm();
  const back = <Link to={isAuthenticated ? '/' : '/login'} className="pledge-back">{isAuthenticated ? '홈으로' : '로그인 화면으로'}</Link>;

  if (save.data) {
    const r = save.data;
    const rows = ([['기관회비', r.dues, dues], ['특별회비', r.special, special]] as const).filter(([, saved]) => saved);
    const kept = rows.some(([, saved]) => saved === 'EXISTS');
    return (
      <AuthShell title={rows.some(([, saved]) => saved === 'SAVED') ? `${r.name} 님, 작정했어요` : `${r.name} 님은 이미 작정했어요`} sub={`${r.term}년 회기 (${r.term - 1}.12 ~ ${r.term}.11)`}>
        <dl className="pledge-result" role="status">
          {rows.map(([label, saved, amount]) => (
            <div key={label}><dt>{label}</dt><dd>{saved === 'SAVED' ? <b>월 {won(amount)}</b> : '먼저 작정한 금액 그대로'}</dd></div>
          ))}
        </dl>
        {kept && <p className="auth2-sub pledge-kept">이미 작정한 금액은 여기서 바꿀 수 없어요. 바꾸려면 회계에게 말해 주세요.</p>}
        <button type="button" className="auth2-submit" onClick={() => { setTyped(''); setDues(0); setSpecial(0); save.reset(); }}>다른 사람 작정하기</button>
        {back}
      </AuthShell>
    );
  }

  return (
    <AuthShell title="회비 작정" sub={`${term}년 회기(${term - 1}.12 ~ ${term}.11)에 한 달마다 낼 금액을 적어 주세요.`}>
      {save.isError && <div className="auth-error" role="alert">{getErrorMessage(save.error)}</div>}
      <form className="auth-form-stack" onSubmit={e => { e.preventDefault(); save.mutate({ name, dues, special }); }}>
        <div className="form-group">
          <label htmlFor="p-name">이름</label>
          <NamePicker id="p-name" names={found.data ?? []} value={name} onChange={n => { setTyped(n); save.reset(); }} unknownHint={hint} />
        </div>
        <div className="form-group">
          <label htmlFor="p-dues">기관회비 한 달 금액 (원)</label>
          <MoneyInput id="p-dues" value={dues} onChange={setDues} />
        </div>
        <div className="form-group">
          <label htmlFor="p-special">특별회비 한 달 금액 (원)</label>
          <MoneyInput id="p-special" value={special} onChange={setSpecial} />
          <span className="form-hint muted">하나만 작정하면 다른 칸은 비워 두세요.</span>
        </div>
        {dues + special > 0 && <p className="pledge-total">1년이면 <b>{won((dues + special) * 12)}</b></p>}
        <button type="submit" className="auth2-submit" disabled={save.isPending || !name.trim() || dues + special === 0}>{save.isPending ? '저장 중...' : '작정하기'}</button>
      </form>
      {back}
    </AuthShell>
  );
}
