import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getReadingProgress } from '../api/bible';
import { useAuth } from '../contexts/auth';
import { can, canAdmin } from '../api/auth';
import { positionLabels } from '../lib/titles';
import { applyTheme, isDarkNow, loadTheme, saveTheme, type ThemeChoice } from '../utils/theme';
import { loadSidebarCollapsed, saveSidebarCollapsed } from '../utils/sidebar';
import Icon, { BrandMark, type IconName } from './Icons';

interface MenuItem {
  id: string;
  path: string;
  label: string;
  title?: string; // 상단 바에 보일 이름. 없으면 label
  icon: IconName;
  unlisted?: boolean; // 메뉴에는 없고 성경·기관회비 화면에서만 들어가는 화면. 상단 바 이름용
}

// 메뉴는 고정이다 — 서버에서 메뉴를 내려받지 않는다.
const baseItems: MenuItem[] = [
  { id: 'home', path: '/', label: '홈', title: '코이노니아', icon: 'home' },
  { id: 'notices', path: '/notices', label: '공지', title: '공지사항', icon: 'megaphone' },
  { id: 'meals', path: '/meals', label: '식조', icon: 'meal' },
  { id: 'living', path: '/livingbox', label: '리빙박스', icon: 'box' },
  { id: 'members', path: '/members', label: '회원관리', icon: 'people' },
  { id: 'prayers', path: '/prayers', label: '기도제목', icon: 'heart' },
  { id: 'dues', path: '/dues', label: '기관회비', icon: 'card' },
  { id: 'special', path: '/special', label: '특별회비', icon: 'gift' },
  { id: 'ledger', path: '/dues/ledger', label: '회계 장부', icon: 'card', unlisted: true },
  { id: 'bible', path: '/bible', label: '성경', icon: 'book' },
  { id: 'reading', path: '/bible/reading', label: '읽기표', title: '성경읽기표', icon: 'check', unlisted: true }, // 메뉴에서 숨김. 주소로는 들어간다
  { id: 'groupReading', path: '/bible/group', label: '기관읽기표', icon: 'check' },
  { id: 'readingStatus', path: '/bible/status', label: '읽기 현황', title: '성경읽기 현황', icon: 'people' },
  { id: 'highlights', path: '/bible/highlights', label: '형광펜', title: '내 형광펜', icon: 'highlighter', unlisted: true },
  { id: 'account', path: '/account', label: '내 정보', icon: 'user' },
];
const adminItem: MenuItem = { id: 'admin', path: '/admin', label: '관리', icon: 'sliders' };

/** '성경'은 /bible/창/1 같은 본문 경로에서도 켜져야 하지만 따로 메뉴가 있는 읽기표에서는 꺼져야 한다. */
function isItemActive(path: string, pathname: string): boolean {
  if (path === '/dues') return pathname.startsWith('/dues');
  if (path !== '/bible') return pathname === path;
  return pathname.startsWith('/bible') && !baseItems.some(i => i.path !== '/bible' && !i.unlisted && i.path === pathname);
}

export default function Layout() {
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const position = positionLabels(user?.titles).join(', ');
  const [theme, setTheme] = useState<ThemeChoice>(loadTheme);
  const [collapsed, setCollapsed] = useState<boolean>(loadSidebarCollapsed);
  const tabs = useRef<HTMLElement>(null);
  // 하단 메뉴가 화면보다 길면 지금 화면의 메뉴가 보이게 넘겨 둔다
  useEffect(() => {
    tabs.current?.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [pathname]);
  const hidden = [!can(user, 'NOTICE_VIEW') && 'notices', !can(user, 'MEAL_VIEW') && 'meals', !can(user, 'LIVING_BOX') && 'living', !can(user, 'MEMBER') && 'members', !can(user, 'DUES_VIEW') && 'dues', !can(user, 'SPECIAL_VIEW') && 'special', !can(user, 'READING_VIEW') && 'readingStatus'];
  const items = [...baseItems.filter(i => !i.unlisted && !hidden.includes(i.id)), ...(canAdmin(user) ? [adminItem] : [])];
  const current = [...baseItems, adminItem].find(i => i.path === pathname) ?? baseItems.find(i => isItemActive(i.path, pathname));
  // 읽기표와 같은 캐시 키 — 장을 읽음 표시하면 카드도 바로 따라간다
  const { data: progress } = useQuery({ queryKey: ['bible', 'reading'], queryFn: getReadingProgress, enabled: !!user });
  const percent = progress && progress.totalChapters > 0
    ? Math.floor((progress.readCount / progress.totalChapters) * 100) : 0;
  const dark = isDarkNow(theme);

  /**
   * 지금 보이는 화면의 반대로 넘긴다. 'system' 에서 눌러도 기대대로 뒤집히도록
   * 기기 설정이 아니라 "지금 어두운가"를 기준으로 판단한다.
   */
  const toggleTheme = () => {
    const next: ThemeChoice = dark ? 'light' : 'dark';
    setTheme(next);
    saveTheme(next);
    applyTheme(next);
  };

  /** 접힘은 데스크톱 전용 표시 설정이라 서버에 저장하지 않고 기기에 남긴다. */
  const toggleSidebar = () => {
    const next = !collapsed;
    setCollapsed(next);
    saveSidebarCollapsed(next);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className={`layout ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <header className="mobile-header">
        <Link to="/" className="mobile-brand" aria-label="홈으로">
          <span className="brand-tile"><BrandMark /></span>
          <span className="brand-names">
            <span className="brand-title">{current?.title ?? current?.label ?? '코이노니아'}</span>
            <span className="brand-sub">{pathname === '/' ? '통합관리시스템' : '코이노니아 통합관리시스템'}</span>
          </span>
        </Link>
        <div className="mobile-header-actions">
          {can(user, 'NOTICE_VIEW') && <Link to="/notices" className="bar-btn" aria-label="알림 — 공지사항 보기"><Icon name="bell" size={22} /></Link>}
          {pathname === '/' && (
            <>
              <button type="button" className="bar-btn" onClick={toggleTheme} aria-label={dark ? '밝은 화면으로' : '어두운 화면으로'}>
                <Icon name={dark ? 'sun' : 'moon'} size={20} /><span>{dark ? '밝게' : '어둡게'}</span>
              </button>
              <button type="button" className="bar-btn" onClick={() => void handleLogout()}>
                <Icon name="logout" size={20} /><span>로그아웃</span>
              </button>
            </>
          )}
        </div>
      </header>

      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-tile"><BrandMark /></div>
          <div className="brand-names">
            <div className="brand-title">코이노니아</div>
            <div className="brand-sub">통합관리시스템</div>
          </div>
          {/* 접기 — 접으면 아이콘만 남는 레일이 된다(메뉴는 그대로 눌린다) */}
          <button
            className="sidebar-toggle"
            onClick={toggleSidebar}
            aria-expanded={!collapsed}
            aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
            title={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
          >
            <Icon name="panel" size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="주요 메뉴">
          {items.map(m => {
            const active = isItemActive(m.path, pathname);
            return (
              <Link key={m.id} to={m.path} className={`nav-item ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined} title={collapsed ? m.label : undefined}>
                <span className="nav-icon"><Icon name={m.icon} /></span>
                <span className="nav-label">{m.label}</span>
              </Link>
            );
          })}
        </nav>

        {progress && (
          <Link to="/bible/reading" className="sidebar-progress" aria-label={`통독 진도 ${percent}%`}>
            <div className="sidebar-progress-top">
              <span>통독 진도</span>
              <strong>{percent}%</strong>
            </div>
            <div className="sidebar-progress-bar"><span style={{ width: `${percent}%` }} /></div>
            <div className="sidebar-progress-sub">
              {progress.readCount.toLocaleString()} / {progress.totalChapters.toLocaleString()}장
            </div>
          </Link>
        )}

        <div className="sidebar-footer">
          <div className="user-badge" title={collapsed ? [user?.name, position].filter(Boolean).join(' · ') : undefined}>
            <div className="user-avatar">{user?.name?.charAt(0).toUpperCase()}</div>
            <div className="user-info">
              <span className="user-name">{user?.name}</span>
              {position && <span className="user-role">{position}</span>}
            </div>
          </div>
          {/* 폰에서는 홈 상단 바에 있다 */}
          <button className="theme-full" onClick={toggleTheme} title={dark ? '밝은 화면' : '어두운 화면'}>
            <Icon name={dark ? 'sun' : 'moon'} size={18} />
            <span className="btn-label">{dark ? '밝은 화면' : '어두운 화면'}</span>
          </button>
          <button className="logout-full" onClick={handleLogout} title="로그아웃">
            <Icon name="logout" size={18} />
            <span className="btn-label">로그아웃</span>
          </button>
        </div>
      </aside>

      <main className="main-content">
        <Outlet />
      </main>

      {/* 폰 하단 메뉴 — 모든 메뉴를 한 줄에. 넘치면 옆으로 넘긴다 */}
      <nav ref={tabs} className="bottom-nav" aria-label="주요 메뉴">
        {items.map(m => {
          const active = isItemActive(m.path, pathname);
          return (
            <Link key={m.id} to={m.path} className={`bottom-nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
              <Icon name={m.icon} size={22} />
              <span>{m.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
