import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { changePassword, getMyInfo } from '../api/user';
import { getErrorMessage } from '../api/client';
import { roleLabel } from '../api/auth';
import { useAuth } from '../contexts/auth';
import { positionLabels } from '../lib/titles';
import PasswordFields from '../components/PasswordFields';

/** 내 정보 + 비밀번호 변경. 바꾸면 이 기기만 로그인 유지, 다른 기기는 로그아웃된다. */
export default function AccountPage() {
  const { user } = useAuth();
  const t = user?.titles;
  const titles = positionLabels(t);
  const info = useQuery({ queryKey: ['my-info', user?.id], queryFn: getMyInfo });
  const show = (value: string | null | undefined) =>
    info.isPending ? '…' : info.isError ? '불러오지 못했어요' : value || '미등록';
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (password !== confirm) {
      setMessage({ ok: false, text: '새 비밀번호 확인이 일치하지 않아요.' });
      return;
    }
    setLoading(true);
    try {
      await changePassword(current, password);
      setCurrent(''); setPassword(''); setConfirm('');
      setMessage({ ok: true, text: '비밀번호를 바꿨어요. 다른 기기에서는 로그아웃됐어요.' });
    } catch (err) {
      setMessage({ ok: false, text: getErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="account-page">
      <div className="page-hero">
        <h1>내 정보</h1>
      </div>

      <div className="form-card account-card">
        <dl className="account-info">
          <dt>이름</dt><dd>{user?.name}</dd>
          {titles.length > 0 && <><dt>직분</dt><dd>{titles.join(', ')}</dd></>}
          <dt>생일</dt><dd>{show(info.data?.birthday?.split('-').map(Number).join('월 ').concat('일'))}</dd>
          <dt>식조</dt><dd>{show(info.data?.mealTeam && info.data.mealTeam + (info.data.mealLeader ? ' 식조장' : ''))}</dd>
          <dt>영혼관리</dt><dd>{t?.careDept ?? '미등록'}</dd>
          <dt>등급</dt><dd>{roleLabel(user?.role)}</dd>
        </dl>
        <p className="form-hint muted">틀린 내용이 있으면 관리자에게 알려 주세요.</p>
      </div>

      <div className="form-card account-card">
        <div className="section-title">비밀번호 변경</div>
        {message && <div className={`alert ${message.ok ? 'alert-success' : 'alert-error'}`} role="status">{message.text}</div>}
        <form onSubmit={handleSubmit} className="auth-form-stack">
          <input type="text" name="username" autoComplete="username" value={user?.name ?? ''} readOnly hidden />
          <div className="form-group">
            <label htmlFor="current-password">현재 비밀번호</label>
            <input id="current-password" type="password" value={current} onChange={e => setCurrent(e.target.value)}
              autoComplete="current-password" maxLength={100} required />
          </div>
          <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm}
            label="새 비밀번호" />
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? '바꾸는 중...' : '비밀번호 바꾸기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
