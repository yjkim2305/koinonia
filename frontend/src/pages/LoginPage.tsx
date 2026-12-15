import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { login as loginApi } from '../api/auth';
import { getErrorMessage } from '../api/client';
import { useAuth } from '../contexts/auth';
import AuthShell from '../components/AuthShell';

/** 회원·관리자 공통 로그인. 등급은 계정이 정한다. */
export default function LoginPage() {
  const location = useLocation();
  const notice = (location.state as { notice?: string; name?: string } | null) ?? {};
  const [name, setName] = useState(notice.name ?? '');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { setLoggedIn, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  if (isAuthenticated) return <Navigate to="/" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      setLoggedIn(await loginApi({ name, password, rememberMe }));
      navigate('/', { replace: true });
    } catch (err) {
      setPassword('');
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="로그인"
      sub={<>코이노니아에 오신 걸 환영해요.<br />이름과 비밀번호를 입력하세요.</>}
      footer={<>
        <div>계정이 없으신가요? 관리자에게 초대 링크를 받으세요.</div>
        <div>비밀번호를 잊으셨나요? 관리자에게 재설정 링크를 요청하세요.</div>
      </>}
    >
      {notice.notice && !error && <div className="alert alert-success">{notice.notice}</div>}
      {error && <div className="auth-error" role="alert">{error}</div>}

      <form onSubmit={handleSubmit} className="auth-form-stack">
        <div className="form-group">
          <label htmlFor="name">이름</label>
          <input id="name" type="text" value={name} onChange={e => setName(e.target.value)}
            placeholder="이름 입력" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20} required />
        </div>
        <div className="form-group">
          <label htmlFor="password">비밀번호</label>
          <input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)}
            placeholder="비밀번호 입력" autoComplete="current-password" maxLength={100} required />
        </div>
        <label className="auth-remember">
          <input type="checkbox" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} />
          <span>로그인 유지 <span className="muted">· 개인 기기에서만, 최대 90일</span></span>
        </label>
        <button type="submit" className="auth2-submit" disabled={loading}>
          {loading ? '로그인 중...' : '로그인'}
        </button>
      </form>
    </AuthShell>
  );
}
