import { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteNotice, getCurrentWeekly, getNotices, saveNotice, type Notice, type NoticeKind } from '../api/notices';
import { can, canViewNotices } from '../api/auth';
import { getErrorMessage } from '../api/client';
import Icon from '../components/Icons';
import Modal from '../components/Modal';
import NoticeLine from '../components/NoticeLine';
import PosterImageDialog from '../components/PosterImageDialog';
import WeeklyPoster from '../components/WeeklyPoster';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import { addDays, shortDate, todayIso } from '../lib/weekly';
import WeeklyNoticeForm from './WeeklyNoticeForm';

const PAGE = 10;

const KINDS: { key: NoticeKind; label: string }[] = [
  { key: 'all', label: '전체' }, { key: 'normal', label: '일반' }, { key: 'weekly', label: '주간' },
];

/** 새 공지(notice 없음) 또는 수정. 열 때마다 새로 마운트돼 입력값이 초기화된다. */
function NoticeForm({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(notice?.title ?? '');
  const [body, setBody] = useState(notice?.body ?? '');
  const [pinned, setPinned] = useState(notice?.pinned ?? false);
  const save = useMutation({
    mutationFn: () => saveNotice(notice?.id ?? null, { title, body, pinned }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['notices'] }); onClose(); },
  });
  const empty = !title.trim() || !body.trim();

  return (
    <form className="auth-form-stack" onSubmit={e => { e.preventDefault(); save.mutate(); }}>
      {save.isError && <div className="alert alert-error" role="alert">{getErrorMessage(save.error)}</div>}
      <div className="form-group">
        <label htmlFor="notice-title">제목</label>
        <input id="notice-title" type="text" value={title} maxLength={100} onChange={e => setTitle(e.target.value)} required />
      </div>
      <div className="form-group">
        <label htmlFor="notice-body">내용</label>
        <textarea id="notice-body" rows={10} value={body} maxLength={5000} onChange={e => setBody(e.target.value)} required />
      </div>
      <label className="auth-remember">
        <input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} />
        <span>맨 위에 고정</span>
      </label>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending || empty}>
          {save.isPending ? '저장 중...' : '저장'}
        </button>
      </div>
    </form>
  );
}

/** 공지 목록. 보기 권한이 없으면 성경으로 보낸다. 쓰기 버튼은 공지 쓰기 권한이 있는 회원에게만(DB 의 RLS 가 다시 막는다). */
export default function NoticesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const dialog = useDialog();
  const [params] = useSearchParams();
  const openId = Number(params.get('open')); // 홈에서 누른 공지는 펼친 채로 연다
  const [limit, setLimit] = useState(PAGE);
  const [kind, setKind] = useState<NoticeKind>('all');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  // null = 닫힘, 'choose' = 종류 고르기, 'new' = 새 글, 'new-weekly' = 새 주간 공지, Notice = 수정
  const [editing, setEditing] = useState<Notice | 'choose' | 'new' | 'new-weekly' | null>(null);
  const [imageOf, setImageOf] = useState<Notice | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const canView = canViewNotices(user);
  const canWrite = can(user, 'NOTICE');

  // 글자마다 요청하지 않고 입력이 멈추면 찾는다
  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const notices = useQuery({
    queryKey: ['notices', 'list', kind, search, limit],
    queryFn: () => getNotices(limit, kind, search),
    enabled: canView,
    placeholderData: keepPreviousData,
  });
  const current = useQuery({ queryKey: ['notices', 'current-weekly'], queryFn: getCurrentWeekly, enabled: canView });
  const remove = useMutation({
    mutationFn: deleteNotice,
    onSettled: () => qc.invalidateQueries({ queryKey: ['notices'] }),
    onError: e => { void dialog.error(e); },
  });

  const confirmRemove = async (n: Notice) => {
    if (await dialog.confirm({ title: '공지 삭제', message: `"${n.title}" 공지를 지울까요? 되돌릴 수 없어요.`, confirmText: '삭제', danger: true })) {
      remove.mutate(n.id);
    }
  };

  if (!canView) return <Navigate to="/bible" replace />;

  const editingNotice = typeof editing === 'string' ? null : editing;
  if (editing === 'new-weekly' || editingNotice?.weekly) {
    return <WeeklyNoticeForm notice={editingNotice} onClose={() => setEditing(null)} />;
  }

  const items = notices.data?.items ?? [];
  const total = notices.data?.total ?? 0;
  const week = current.data;

  return (
    <div className="notices-page">
      <div className="page-hero"><h1>공지사항</h1></div>

      <div className="toolbar">
        <div className="search-box">
          <Icon name="search" size={18} />
          <input type="search" value={text} onChange={e => { setText(e.target.value); setLimit(PAGE); }}
            placeholder="제목으로 검색" aria-label="공지 검색" maxLength={100} />
        </div>
        <div className="segment" role="group" aria-label="공지 종류">
          {KINDS.map(k => (
            <button key={k.key} type="button" aria-pressed={kind === k.key} onClick={() => { setKind(k.key); setLimit(PAGE); }}>{k.label}</button>
          ))}
        </div>
      </div>

      {week && (
        <section className="week-card">
          <div className="week-head">
            <h2>{week.week_date > todayIso() ? '다가오는 주 주간 공지' : '이번 주 주간 공지'}</h2>
            <span>{shortDate(week.week_date)} – {shortDate(addDays(week.week_date, 6))}</span>
          </div>
          <dl className="cells">
            <div><dt>식조</dt><dd>{week.weekly.meal.team || '-'}</dd></div>
            <div><dt>리빙박스</dt><dd>{week.weekly.livingbox.now || '-'}</dd></div>
            <div><dt>빵배부</dt><dd>{week.weekly.bread.now || '-'}</dd></div>
          </dl>
          <button type="button" className="week-more" onClick={() => setPosterOpen(true)}>포스터 보기<Icon name="chevron" size={16} /></button>
        </section>
      )}

      {notices.isError && <div className="alert alert-error" role="alert">{getErrorMessage(notices.error)}</div>}
      {notices.isPending && <div className="muted">불러오는 중...</div>}
      {notices.isSuccess && (
        <>
          <div className="list-count"><span>{KINDS.find(k => k.key === kind)?.label} <b>{total}</b>건</span><span>최신순</span></div>
          <div className="list-card">
            {items.length === 0 && <div className="list-empty">{search ? '찾는 공지가 없어요.' : '아직 공지가 없어요.'}</div>}
            {items.map(n => (
              <details key={n.id} className="notice-item" open={n.id === openId}>
                <summary><NoticeLine notice={n} /><span className="row-arrow"><Icon name="chevron" size={18} /></span></summary>
                {/* 긴 제목은 줄에서 잘리므로 펼쳤을 때 다시 보여 준다 */}
                {n.weekly && n.week_date
                  ? <div className="notice-poster"><WeeklyPoster date={n.week_date} weekly={n.weekly} /></div>
                  : <div className="notice-body"><strong>{n.title}</strong>{n.body}</div>}
                {(canWrite || n.weekly) && (
                  <div className="notice-actions">
                    {n.weekly && <button type="button" className="btn btn-sm btn-secondary" onClick={() => setImageOf(n)}>이미지로 저장</button>}
                    {canWrite && (
                      <>
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => setEditing(n)}>수정</button>
                        <button type="button" className="btn btn-sm btn-secondary" disabled={remove.isPending} onClick={() => void confirmRemove(n)}>삭제</button>
                      </>
                    )}
                  </div>
                )}
              </details>
            ))}
          </div>
        </>
      )}

      {total > items.length && (
        <button type="button" className="btn btn-secondary notice-more" disabled={notices.isFetching}
          onClick={() => setLimit(l => l + PAGE)}>더 보기</button>
      )}

      {canWrite && <button type="button" className="fab" onClick={() => setEditing('choose')}><Icon name="pencil" size={18} />공지 작성</button>}

      <Modal open={editing === 'choose'} title="어떤 공지를 쓸까요?" onClose={() => setEditing(null)}>
        <div className="menu-list">
          <button type="button" className="menu-row" onClick={() => setEditing('new')}><Icon name="pencil" /><span>일반 공지</span></button>
          <button type="button" className="menu-row" onClick={() => setEditing('new-weekly')}><Icon name="check" /><span>주간 공지 (포스터)</span></button>
        </div>
      </Modal>
      <Modal open={editing === 'new' || !!editingNotice} title={editing === 'new' ? '새 공지' : '공지 수정'} onClose={() => setEditing(null)}>
        <NoticeForm notice={editingNotice} onClose={() => setEditing(null)} />
      </Modal>
      <Modal open={posterOpen && !!week} title="주간 공지" onClose={() => setPosterOpen(false)}>
        {week && <div className="poster-view"><WeeklyPoster date={week.week_date} weekly={week.weekly} /></div>}
      </Modal>
      <Modal open={!!imageOf} title="공지 이미지" onClose={() => setImageOf(null)}>
        {imageOf?.weekly && imageOf.week_date && <PosterImageDialog date={imageOf.week_date} weekly={imageOf.weekly} />}
      </Modal>
    </div>
  );
}
