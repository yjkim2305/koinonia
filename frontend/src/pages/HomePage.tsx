import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { can, roleLabel } from '../api/auth';
import { getErrorMessage } from '../api/client';
import { getDuesBoard } from '../api/dues';
import { getMealBoard } from '../api/meals';
import { getCurrentWeekly, getRecentNotices } from '../api/notices';
import { getSpecialBoard } from '../api/special';
import Icon, { type IconName } from '../components/Icons';
import MemberCard from '../components/MemberDues';
import NoticeLine from '../components/NoticeLine';
import { useAuth } from '../contexts/auth';
import { useMyInfo } from '../hooks/useMyInfo';
import { memberDues, OFFERINGS, ofKind, sum, termOf, termProgress, won } from '../lib/dues';
import { titleLabels } from '../lib/titles';
import { mealLeaderOf, shortDate, todayIso, WEEKDAYS, weekday } from '../lib/weekly';

/** 내 기관회비. 이번 회기에 작정한 사람에게만 보인다. 계정과 회원 명단은 이름이 같다(DB 가 맞춘다). */
function MyDues({ name }: { name: string }) {
  const term = termOf(todayIso());
  const board = useQuery({ queryKey: ['dues', term], queryFn: () => getDuesBoard(term) });
  const me = board.data?.members.find(m => m.name.toLowerCase() === name.toLowerCase());
  if (!board.data || !me?.monthly) return null;
  const { month, due } = termProgress(term);
  return (
    <section className="block">
      <h2 className="section-title">내 기관회비</h2>
      <div className="list-card">
        <MemberCard d={memberDues(me, ofKind(board.data.deposits, 'DUES'), due)} month={month} due={due} />
        {OFFERINGS.map(({ kind, label }) => {
          const paid = sum(ofKind(board.data.deposits, kind).filter(d => d.memberId === me.id));
          return <div key={kind} className="dues-entry"><span className="dues-who">{label}</span>{paid ? <b>{won(paid)}</b> : <span className="dues-label">아직</span>}</div>;
        })}
      </div>
    </section>
  );
}

/** 내 특별회비. 이번 회기에 기관회비나 특별회비를 작정한 사람에게만 보인다. */
function MySpecial({ name }: { name: string }) {
  const term = termOf(todayIso());
  const isMe = (m: { name: string }) => m.name.toLowerCase() === name.toLowerCase();
  const board = useQuery({ queryKey: ['dues', 'special', term], queryFn: () => getSpecialBoard(term) });
  const dues = useQuery({ queryKey: ['dues', term], queryFn: () => getDuesBoard(term) });
  const me = board.data?.members.find(isMe);
  if (!board.data || !me || !(me.monthly || dues.data?.members.find(isMe)?.monthly)) return null;
  const { month, due } = termProgress(term);
  return (
    <section className="block">
      <h2 className="section-title">내 특별회비</h2>
      <div className="list-card">
        <MemberCard d={memberDues(me, board.data.deposits.filter(d => d.kind === 'SPECIAL'), due)} month={month} due={due} />
        {!me.monthly && <Link to="/pledge" className="dues-entry"><span className="dues-who">아직 작정하지 않았어요</span><b>작정하기</b></Link>}
      </div>
    </section>
  );
}

/** 홈: 내 요약, 업무 바로가기, 최근 공지, 내 회비, 이번 주 섬김. */
export default function HomePage() {
  const { user } = useAuth();
  const titles = [...(user?.role === 'ADMIN' ? [roleLabel(user.role)] : []), ...titleLabels(user?.titles)];
  const canNotices = can(user, 'NOTICE_VIEW');
  const canMeals = can(user, 'MEAL_VIEW');
  const info = useMyInfo();
  const myTeam = info.data?.mealTeam;
  const board = useQuery({ queryKey: ['meals'], queryFn: getMealBoard, enabled: canMeals && !!myTeam });
  const recent = useQuery({ queryKey: ['notices', 'recent'], queryFn: getRecentNotices, enabled: canNotices });
  const weekly = useQuery({ queryKey: ['notices', 'current-weekly'], queryFn: getCurrentWeekly, enabled: canNotices });

  const today = todayIso();
  const nextMeal = board.data?.meals.filter(m => m.team === myTeam && m.date >= today).map(m => m.date).sort()[0];
  const show = (pending: boolean, failed: boolean, value: string | null | undefined, empty: string) =>
    pending ? '…' : failed ? '—' : value || empty;
  const summary = [
    ['내 식조', show(info.isPending, info.isError, myTeam, '미등록')],
    ['다음 식조', show(info.isPending || board.isLoading, info.isError || board.isError,
      nextMeal && `${shortDate(nextMeal)} (${WEEKDAYS[weekday(nextMeal)]})`, '미정')],
    ['생일', show(info.isPending, info.isError, info.data?.birthday?.replace('-', '.'), '미등록')],
  ];
  const shortcuts: { path: string; label: string; icon: IconName }[] = [
    ...(canNotices ? [{ path: '/notices', label: '공지', icon: 'megaphone' as const }] : []),
    ...(canMeals ? [{ path: '/meals', label: '식조', icon: 'meal' as const }] : []),
    ...(can(user, 'LIVING_BOX') ? [{ path: '/livingbox', label: '리빙박스', icon: 'box' as const }] : []),
    ...(can(user, 'MEMBER') ? [{ path: '/members', label: '회원관리', icon: 'people' as const }] : []),
    { path: '/prayers', label: '기도제목', icon: 'heart' as const },
    ...(can(user, 'DUES_VIEW') ? [{ path: '/dues', label: '기관회비', icon: 'card' as const }] : []),
    ...(can(user, 'SPECIAL_VIEW') ? [{ path: '/special', label: '특별회비', icon: 'gift' as const }] : []),
    { path: '/pledge', label: '회비 작정', icon: 'pencil' },
    { path: '/bible', label: '성경', icon: 'book' },
    { path: '/bible/group', label: '기관읽기표', icon: 'check' },
    ...(can(user, 'READING_VIEW') ? [{ path: '/bible/status', label: '읽기 현황', icon: 'people' as const }] : []),
  ];
  const w = weekly.data?.weekly;
  const leader = w && mealLeaderOf(w);
  const duties: [string, string | undefined, string?][] = [
    ['식조', w?.meal.team, leader && `식조장 ${leader}`],
    ['리빙박스', w?.livingbox.now],
    ['빵배부', w?.bread.now],
  ];

  return (
    <div className="home-page">
      <section className="home-top">
        <div>
          <h1>{user?.name} 님, 안녕하세요</h1>
          {titles.length > 0 && <p>{titles.join(' · ')}</p>}
        </div>
        <Link to="/account" className="home-account">내 정보</Link>
      </section>
      <dl className="home-summary cells">
        {summary.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>

      <section className="block">
        <h2 className="section-title">업무 바로가기</h2>
        <div className="list-card shortcut-grid">
          {shortcuts.map(s => (
            <Link key={s.path} to={s.path} className="shortcut">
              <span className="shortcut-tile"><Icon name={s.icon} size={24} /></span>{s.label}
            </Link>
          ))}
        </div>
      </section>

      {canNotices && (
        <section className="block">
          <div className="block-head">
            <h2 className="section-title">공지사항</h2>
            <Link to="/notices" className="block-more">더보기<Icon name="chevron" size={14} /></Link>
          </div>
          <div className="list-card">
            {recent.isPending && <div className="list-empty">불러오는 중...</div>}
            {recent.isError && <div className="list-empty" role="alert">{getErrorMessage(recent.error)}</div>}
            {recent.data?.length === 0 && <div className="list-empty">아직 공지가 없어요.</div>}
            {recent.data?.map(n => <Link key={n.id} to={`/notices?open=${n.id}`} className="list-row"><NoticeLine notice={n} /></Link>)}
          </div>
        </section>
      )}

      {user && <MyDues name={user.name} />}
      {user && <MySpecial name={user.name} />}

      {canNotices && (
        <section className="block">
          <h2 className="section-title">{weekly.data && weekly.data.week_date > today ? '다가오는 주 섬김' : '이번 주 섬김'}</h2>
          <div className="list-card">
            {weekly.isPending && <div className="list-empty">불러오는 중...</div>}
            {weekly.isError && <div className="list-empty" role="alert">{getErrorMessage(weekly.error)}</div>}
            {weekly.data === null && <div className="list-empty">이번 주 주간 공지가 올라오면 여기에 보여요.</div>}
            {w && duties.map(([label, value, extra]) => (
              <div key={label} className="duty-row">
                <span className="duty-label">{label}</span><strong>{value || '-'}</strong>
                {extra && <span className="duty-extra">{extra}</span>}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
