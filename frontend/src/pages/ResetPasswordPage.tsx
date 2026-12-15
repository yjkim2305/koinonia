import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { inspectInvite, resetPassword, readCodeFromHash, clearCodeFromUrl } from '../api/auth';
import { getErrorMessage } from '../api/client';
import AuthShell from '../components/AuthShell';
import PasswordFields from '../components/PasswordFields';

/** 관리자가 준 재설정 링크(/reset-password#코드). 바꾸면 그 계정의 모든 기기가 로그아웃된다. */
export default function ResetPasswordPage() {
  const [code] = useState(readCodeFromHash);
  useEffect(clearCodeFromUrl, []);
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const invite = useQuery({
    queryKey: ['invite', code],
    queryFn: () => inspectInvite(code),
    enabled: !!code,
    retry: false,
  });

  const invalid = !code || invite.isError || (invite.data && invite.data.purpose !== 'PASSWORD_RESET');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('비밀번호 확인이 일치하지 않아요.');
      return;
    }
    setLoading(true);
    try {
      await resetPassword(code, password);
      navigate('/login', {
        replace: true,
        state: { notice: '비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.', name: invite.data?.name ?? '' },
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (invalid) {
    return (
      <AuthShell title="재설정 링크를 확인해 주세요"
        sub={invite.isError ? getErrorMessage(invite.error) : '관리자에게 비밀번호 재설정 링크를 받아 주세요.'}>
        <Link to="/login" className="auth2-secondary">로그인 화면으로</Link>
      </AuthShell>
    );
  }

  if (invite.isPending) {
    return <div className="loading-screen">링크 확인 중...</div>;
  }

  return (
    <AuthShell title="비밀번호 재설정"
      sub={`${invite.data.name ?? ''} 님의 새 비밀번호를 정해 주세요.`}>
      {error && <div className="auth-error" role="alert">{error}</div>}
      <form onSubmit={handleSubmit} className="auth-form-stack">
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm}
          label="새 비밀번호" />
        <button type="submit" className="auth2-submit" disabled={loading}>
          {loading ? '바꾸는 중...' : '비밀번호 바꾸기'}
        </button>
      </form>
    </AuthShell>
  );
}
