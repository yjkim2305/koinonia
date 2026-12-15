import { Navigate } from 'react-router';
import { useAuth } from '../contexts/auth';
import FirstPasswordPage from '../pages/FirstPasswordPage';
import type { Role } from '../api/auth';

interface Props {
  children: React.ReactNode;
  /**
   * 이 화면을 볼 수 있는 등급. 생략하면 로그인만 확인한다.
   * 권한 없는 사용자는 메인으로 보낸다 — 서버가 이미 API 를 403 으로 막지만,
   * 회원이 URL 을 직접 입력해 관리자용 화면을 마주치는 일을 없앤다.
   */
  roles?: Role[];
}

export default function ProtectedRoute({ children, roles }: Props) {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return <div className="loading-screen">불러오는 중...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // 첫 로그인: 어느 주소로 들어와도 비밀번호부터 바꾼다.
  if (user?.mustChangePassword) {
    return <FirstPasswordPage />;
  }

  // user 가 아직 없으면(로딩 직후 등) 판정을 보류하지 않고 막는다 — 잘못 열리는 쪽이 더 나쁘다.
  if (roles && (!user || !roles.includes(user.role))) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
