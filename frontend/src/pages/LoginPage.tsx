import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { login as loginApi } from '../api/auth';
import { getErrorMessage } from '../api/client';
import { useAuth } from '../contexts/auth';
import AuthShell from '../components/AuthShell';

/** 회원·관리자 공통 로그인. 등급은 계정이 정한다. */
export default function LoginPage() {
  const [name, setName] = useState('');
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
      footer={
        <ul>
          <li>가입 화면은 없어요. 관리자가 이름으로 등록해 드려요.</li>
          <li>처음 비밀번호는 핸드폰 뒷자리 4개이고, 로그인하면 새 비밀번호를 정해요.</li>
          <li>비밀번호를 잊으면 관리자에게 초기화를 요청하세요.</li>
        </ul>
      }
    >
      {error && <div className="auth-error" role="alert">{error}</div>}

      <form onSubmit={handleSubmit} className="auth-form-stack">
        <div className="form-group">
          <label htmlFor="name">이름</label>
          <input id="name" type="text" value={name} onChange={e => setName(e.target.value)}
            placeholder="등록된 이름" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20} required />
        </div>
        <div className="form-group">
          <label htmlFor="password">비밀번호</label>
          <input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)}
            placeholder="비밀번호" autoComplete="current-password" maxLength={100} required />
        </div>
        <label className="auth-remember">
          <input type="checkbox" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} />
          <span>로그인 유지 <span className="muted">· 개인 기기에서만, 최대 90일</span></span>
        </label>
        <button type="submit" className="auth2-submit" disabled={loading}>
          {loading ? '로그인 중...' : '로그인'}
        </button>
      </form>
      <Link to="/pledge" className="pledge-link">로그인 없이 회비 작정하기</Link>
    </AuthShell>
  );
}
