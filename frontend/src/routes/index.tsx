import { createBrowserRouter, Navigate } from 'react-router';
import Layout from '../components/Layout';
import ProtectedRoute from '../components/ProtectedRoute';
import LoginPage from '../pages/LoginPage';
import SignupPage from '../pages/SignupPage';
import ResetPasswordPage from '../pages/ResetPasswordPage';
import AccountPage from '../pages/AccountPage';
import AdminPage from '../pages/AdminPage';
import NoticesPage from '../pages/NoticesPage';
import BiblePage from '../pages/BiblePage';
import BibleReadingChartPage from '../pages/BibleReadingChartPage';
import BibleHighlightsPage from '../pages/BibleHighlightsPage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  // 초대·재설정 링크. 코드는 URL 해시(#)로 온다.
  { path: '/signup', element: <SignupPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  {
    element: (
      <ProtectedRoute>
        <Layout />
      </ProtectedRoute>
    ),
    children: [
      { path: '/', element: <Navigate to="/notices" replace /> },
      { path: '/notices', element: <NoticesPage /> },
      // 성경 읽기 — 권/장은 URL 에 두어 공유·새로고침에도 같은 곳이 열린다.
      // 검색은 ?q= 로 붙는다(/bible?q=사랑).
      { path: '/bible', element: <BiblePage /> },
      // /bible/reading·/bible/highlights 는 한 조각이라 /bible/:book/:chapter(두 조각)와 겹치지 않는다.
      { path: '/bible/reading', element: <BibleReadingChartPage /> },
      { path: '/bible/highlights', element: <BibleHighlightsPage /> },
      { path: '/bible/:book/:chapter', element: <BiblePage /> },
      { path: '/account', element: <AccountPage /> },
      { path: '/admin', element: <ProtectedRoute roles={['ADMIN']}><AdminPage /></ProtectedRoute> },
      { path: '*', element: <Navigate to="/notices" replace /> },
    ],
  },
], {
  // GitHub Pages 는 저장소 이름 아래(/koinonia/)에 올라간다 — vite base 와 같은 값.
  basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/',
});
