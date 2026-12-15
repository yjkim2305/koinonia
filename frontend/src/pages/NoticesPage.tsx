import { useState } from 'react';
import { Navigate } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteNotice, getNotices, saveNotice, type Notice } from '../api/notices';
import { can, canViewNotices } from '../api/auth';
import { getErrorMessage } from '../api/client';
import Modal from '../components/Modal';
import PosterImageDialog from '../components/PosterImageDialog';
import WeeklyPoster from '../components/WeeklyPoster';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import WeeklyNoticeForm from './WeeklyNoticeForm';

const PAGE = 10;

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
}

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
  const [limit, setLimit] = useState(PAGE);
  // null = 닫힘, 'new' = 새 글, 'new-weekly' = 새 주간 공지, Notice = 수정
  const [editing, setEditing] = useState<Notice | 'new' | 'new-weekly' | null>(null);
  const [imageOf, setImageOf] = useState<Notice | null>(null);
  const canView = canViewNotices(user);
  const canWrite = can(user, 'NOTICE');

  const notices = useQuery({
    queryKey: ['notices', limit],
    queryFn: () => getNotices(limit),
    enabled: canView,
    placeholderData: keepPreviousData,
  });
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

  const items = notices.data?.items ?? [];

  if (!canView) return <Navigate to="/bible" replace />;

  const editingNotice = typeof editing === 'string' ? null : editing;
  if (editing === 'new-weekly' || editingNotice?.weekly) {
    return <WeeklyNoticeForm notice={editingNotice} onClose={() => setEditing(null)} />;
  }

  return (
    <div className="notices-page">
      <div className="page-hero notices-head">
        <h1>공지</h1>
        {canWrite && (
          <div className="notices-buttons">
            <button type="button" className="btn btn-secondary" onClick={() => setEditing('new')}>새 공지</button>
            <button type="button" className="btn btn-primary" onClick={() => setEditing('new-weekly')}>주간 공지</button>
          </div>
        )}
      </div>

      {notices.isError && <div className="alert alert-error" role="alert">{getErrorMessage(notices.error)}</div>}
      {notices.isPending && <div className="muted">불러오는 중...</div>}
      {notices.isSuccess && items.length === 0 && <div className="empty-state">아직 공지가 없어요.</div>}

      <div className="notice-list">
        {items.map((n, i) => (
          <details key={n.id} className={`notice-card ${n.pinned ? 'pinned' : ''}`} open={n.pinned || i === 0}>
            <summary>
              <div className="notice-title">
                {n.pinned && <span className="badge notice-pin">고정</span>}
                <span>{n.title}</span>
              </div>
              <div className="notice-meta muted">
                {n.author_name} · {fmtDate(n.created_at)}{n.updated_at !== n.created_at && ' · 수정됨'}
              </div>
            </summary>
            {n.weekly && n.week_date
              ? <div className="notice-poster"><WeeklyPoster date={n.week_date} weekly={n.weekly} /></div>
              : <div className="notice-body">{n.body}</div>}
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

      {notices.data?.hasMore && (
        <button type="button" className="btn btn-secondary notice-more" disabled={notices.isFetching}
          onClick={() => setLimit(l => l + PAGE)}>더 보기</button>
      )}

      <Modal open={editing !== null} title={editing === 'new' ? '새 공지' : '공지 수정'} onClose={() => setEditing(null)}>
        <NoticeForm notice={editingNotice} onClose={() => setEditing(null)} />
      </Modal>
      <Modal open={!!imageOf} title="공지 이미지" onClose={() => setImageOf(null)}>
        {imageOf?.weekly && imageOf.week_date && <PosterImageDialog date={imageOf.week_date} weekly={imageOf.weekly} />}
      </Modal>
    </div>
  );
}
