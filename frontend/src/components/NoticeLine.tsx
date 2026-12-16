import type { NoticeSummary } from '../api/notices';

const NEW_DAYS = 7;
const isNew = (iso: string) => Date.now() - new Date(iso).getTime() < NEW_DAYS * 86_400_000;

function fmtDate(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/** 공지 한 줄: [주간]/[일반] 제목 N, 아래에 작성자 · 날짜. 일주일 안에 올린 글이 새 글이다. */
export default function NoticeLine({ notice: n }: { notice: NoticeSummary }) {
  const fresh = isNew(n.created_at);
  return (
    <span className={`notice-line ${fresh ? 'fresh' : ''}`}>
      <span className="notice-line-top">
        {n.pinned && <span className="kind-badge pin">고정</span>}
        <span className={`kind-badge ${n.week_date ? 'weekly' : ''}`}>{n.week_date ? '주간' : '일반'}</span>
        <span className="notice-line-title">{n.title}</span>
        {fresh && <span className="new-mark" role="img" aria-label="새 글">N</span>}
      </span>
      <span className="notice-line-meta">{n.author_name} · {fmtDate(n.created_at)}{n.updated_at !== n.created_at && ' · 수정됨'}</span>
    </span>
  );
}
