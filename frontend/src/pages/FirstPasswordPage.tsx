import { useState } from 'react';
import { changePassword } from '../api/user';
import { getErrorMessage } from '../api/client';
import { useAuth } from '../contexts/auth';
import AuthShell from '../components/AuthShell';
import PasswordFields from '../components/PasswordFields';

/** 관리자가 정해 준 초기 비밀번호로 들어온 회원. 새 비밀번호를 정해야 앱을 쓸 수 있다. */
export default function FirstPasswordPage() {
  const { user, refreshUser, logout } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('비밀번호 확인이 일치하지 않아요.');
      return;
    }
    setLoading(true);
    try {
      await changePassword(null, password);
      await refreshUser();
    } catch (err) {
      setError(getErrorMessage(err));
      setLoading(false);
    }
  };

  return (
    <AuthShell title="새 비밀번호 정하기"
      sub={<>{user?.name} 님, 환영해요.<br />앞으로 쓸 비밀번호를 정해 주세요.</>}>
      {error && <div className="auth-error" role="alert">{error}</div>}
      <form onSubmit={handleSubmit} className="auth-form-stack">
        <input type="text" name="username" autoComplete="username" value={user?.name ?? ''} readOnly hidden />
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm}
          label="새 비밀번호" />
        <button type="submit" className="auth2-submit" disabled={loading}>
          {loading ? '바꾸는 중...' : '비밀번호 정하고 시작하기'}
        </button>
        <button type="button" className="btn btn-secondary btn-block" onClick={() => void logout()}>로그아웃</button>
      </form>
    </AuthShell>
  );
}
