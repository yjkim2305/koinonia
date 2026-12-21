import { createBrowserRouter, Navigate } from 'react-router';
import Layout from '../components/Layout';
import ProtectedRoute from '../components/ProtectedRoute';
import HomePage from '../pages/HomePage';
import LivingBoxPage from '../pages/LivingBoxPage';
import LoginPage from '../pages/LoginPage';
import PledgePage from '../pages/PledgePage';
import AccountPage from '../pages/AccountPage';
import AdminPage from '../pages/AdminPage';
import NoticesPage from '../pages/NoticesPage';
import MealsPage from '../pages/MealsPage';
import MembersPage from '../pages/MembersPage';
import PrayersPage from '../pages/PrayersPage';
import DuesPage from '../pages/DuesPage';
import LedgerPage from '../pages/LedgerPage';
import SpecialPage from '../pages/SpecialPage';
import BiblePage from '../pages/BiblePage';
import BibleReadingChartPage from '../pages/BibleReadingChartPage';
import BibleHighlightsPage from '../pages/BibleHighlightsPage';
import GroupReadingPage from '../pages/GroupReadingPage';
import ReadingStatusPage from '../pages/ReadingStatusPage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/pledge', element: <PledgePage /> }, // 로그인 없이 연다
  {
    element: (
      <ProtectedRoute>
        <Layout />
      </ProtectedRoute>
    ),
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/notices', element: <NoticesPage /> },
      { path: '/meals', element: <MealsPage /> },
      { path: '/livingbox', element: <LivingBoxPage /> },
      { path: '/members', element: <MembersPage /> },
      { path: '/prayers', element: <PrayersPage /> },
      { path: '/dues', element: <DuesPage /> },
      { path: '/dues/ledger', element: <LedgerPage /> },
      { path: '/special', element: <SpecialPage /> },
      // 성경 읽기 — 권/장은 URL 에 두어 공유·새로고침에도 같은 곳이 열린다.
      // 검색은 ?q= 로 붙는다(/bible?q=사랑).
      { path: '/bible', element: <BiblePage /> },
      // /bible/reading·/bible/highlights·/bible/group·/bible/status 는 한 조각이라 /bible/:book/:chapter(두 조각)와 겹치지 않는다.
      { path: '/bible/reading', element: <BibleReadingChartPage /> },
      { path: '/bible/highlights', element: <BibleHighlightsPage /> },
      { path: '/bible/group', element: <GroupReadingPage /> },
      { path: '/bible/status', element: <ReadingStatusPage /> },
      { path: '/bible/:book/:chapter', element: <BiblePage /> },
      { path: '/account', element: <AccountPage /> },
      { path: '/admin', element: <ProtectedRoute admin><AdminPage /></ProtectedRoute> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
], {
  // GitHub Pages 는 저장소 이름 아래(/koinonia/)에 올라간다 — vite base 와 같은 값.
  basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/',
});
