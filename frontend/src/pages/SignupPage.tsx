import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { NAME_HINT, inspectInvite, signup, readCodeFromHash, clearCodeFromUrl } from '../api/auth';
import { getErrorMessage } from '../api/client';
import AuthShell from '../components/AuthShell';
import PasswordFields from '../components/PasswordFields';

/** 초대 링크(/signup#코드)로만 가입. 코드가 없거나 못 쓰는 코드면 폼을 보여주지 않는다. */
export default function SignupPage() {
  const [code] = useState(readCodeFromHash);
  useEffect(clearCodeFromUrl, []);
  const navigate = useNavigate();
  const [name, setName] = useState('');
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

  const invalid = !code || invite.isError || (invite.data && invite.data.purpose !== 'SIGNUP');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('비밀번호 확인이 일치하지 않아요.');
      return;
    }
    setLoading(true);
    try {
      const user = await signup({ code, name, password });
      navigate('/login', { replace: true, state: { notice: '가입했어요. 로그인해 주세요.', name: user.name } });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (invalid) {
    return (
      <AuthShell title="초대 링크를 확인해 주세요"
        sub={invite.isError ? getErrorMessage(invite.error) : '가입은 관리자가 보낸 초대 링크로만 할 수 있어요.'}>
        <Link to="/login" className="auth2-secondary">로그인 화면으로</Link>
      </AuthShell>
    );
  }

  if (invite.isPending) {
    return <div className="loading-screen">초대 링크 확인 중...</div>;
  }

  return (
    <AuthShell title="가입" sub="로그인에 쓸 이름과 비밀번호를 정해 주세요."
      footer={<>이미 계정이 있나요? <Link to="/login">로그인</Link></>}>
      {error && <div className="auth-error" role="alert">{error}</div>}
      <form onSubmit={handleSubmit} className="auth-form-stack">
        <div className="form-group">
          <label htmlFor="name">이름</label>
          <input id="name" type="text" value={name} onChange={e => setName(e.target.value)}
            autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20} required />
          <span className="form-hint muted">{NAME_HINT}</span>
        </div>
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} />
        <button type="submit" className="auth2-submit" disabled={loading}>
          {loading ? '가입 중...' : '가입하기'}
        </button>
      </form>
    </AuthShell>
  );
}
