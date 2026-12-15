import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getAllHighlights, eraseHighlight, setHighlight,
  HIGHLIGHT_COLORS, type HighlightColor, type VerseHighlight,
} from '../api/bible';
import { getErrorMessage } from '../api/client';
import { copyText, shareText } from '../utils/share';
import { loadDisplay } from '../utils/bibleDisplay';

const COLOR_LABELS: Record<HighlightColor, string> = {
  YELLOW: '노랑', GREEN: '초록', BLUE: '파랑', PINK: '분홍', PURPLE: '보라',
};

/**
 * 내가 칠한 곳 모아보기.
 *
 * 서버가 본문까지 실어 보내므로(장별 조회와 달리) 여기서 장을 하나씩 다시 조회하지 않는다.
 * 본인 것만 보인다 — 남의 형광펜을 볼 수 있는 API 자체가 없다.
 */
export default function BibleHighlightsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<HighlightColor | ''>('');
  const [toast, setToast] = useState('');
  const display = loadDisplay();

  const { data, isPending, error } = useQuery({
    queryKey: ['bible', 'highlights', 'all'],
    queryFn: getAllHighlights,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['bible', 'highlights'] });

  const eraseMutation = useMutation({
    mutationFn: (h: VerseHighlight) => eraseHighlight(h.bookAbbr, h.chapter, h.verse),
    onSuccess: () => { invalidate(); flash('지웠어요'); },
    onError: (e: unknown) => flash(getErrorMessage(e)),
  });

  const recolorMutation = useMutation({
    mutationFn: ({ h, color }: { h: VerseHighlight; color: HighlightColor }) =>
      setHighlight(h.bookAbbr, h.chapter, h.verse, color),
    onSuccess: () => invalidate(),
    onError: (e: unknown) => flash(getErrorMessage(e)),
  });

  function flash(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(''), 2000);
  }

  const counts = useMemo(() => {
    const map = new Map<HighlightColor, number>();
    data?.forEach(h => map.set(h.color, (map.get(h.color) ?? 0) + 1));
    return map;
  }, [data]);

  if (error) return <div className="alert alert-error">{getErrorMessage(error)}</div>;
  if (isPending || !data) return <div className="empty-state">불러오는 중…</div>;

  const shown = filter ? data.filter(h => h.color === filter) : data;

  /** 보고 있는 목록을 통째로 — 색깔로 걸러 놓았으면 그것만 나간다. */
  const listText = shown
    .map(h => `${h.text ?? ''}\n— ${h.reference}`)
    .join('\n\n');

  const handleCopy = async () => {
    if (!shown.length) return;
    flash((await copyText(listText)) ? `${shown.length}개를 복사했어요` : '복사에 실패했어요');
  };

  const handleShare = async () => {
    if (!shown.length) return;
    const outcome = await shareText(listText);
    if (outcome === 'copied') flash('공유가 안 되는 브라우저라 복사했어요');
    else if (outcome === 'failed') flash('공유에 실패했어요');
  };

  return (
    <div
      className="bible-page"
      style={{
        '--bible-font-size': `${display.fontSize}px`,
        '--bible-line-height': String(display.lineHeight),
      } as React.CSSProperties}
    >
      <div className="page-hero">
        <div>
          <h1>내 형광펜</h1>
          <p>칠해둔 말씀 {data.length}곳. 나만 볼 수 있어요.</p>
        </div>
        <Link className="btn btn-secondary" to="/bible">성경 읽기 →</Link>
      </div>

      {data.length === 0 ? (
        <div className="empty-state">
          아직 칠한 곳이 없어요.<br />
          성경에서 절을 고르고 🖍 를 누르면 여기에 모여요.
        </div>
      ) : (
        <>
          <div className="cat-filter-row">
            <button className={`rank-chip${filter === '' ? ' active' : ''}`}
              onClick={() => setFilter('')}>전체 {data.length}</button>
            {HIGHLIGHT_COLORS.filter(c => counts.has(c)).map(color => (
              <button key={color}
                className={`rank-chip${filter === color ? ' active' : ''}`}
                onClick={() => setFilter(color)}>
                <span className={`bible-color-dot hl-${color.toLowerCase()}`} />
                {COLOR_LABELS[color]} {counts.get(color)}
              </button>
            ))}
            <span className="bible-hl-actions">
              <button className="bible-tool" onClick={handleCopy}>복사</button>
              <button className="bible-tool" onClick={handleShare}>공유</button>
            </span>
          </div>

          <div className="bible-hl-list">
            {shown.map(h => (
              <div key={`${h.bookId}-${h.chapter}-${h.verse}`} className="bible-hl-card">
                <button className="bible-hl-ref"
                  onClick={() => navigate(`/bible/${encodeURIComponent(h.bookAbbr)}/${h.chapter}`)}>
                  {h.reference} →
                </button>
                <p className={`bible-verse-text hl hl-${h.color.toLowerCase()}`}>{h.text}</p>
                <div className="bible-hl-card-actions">
                  {HIGHLIGHT_COLORS.map(color => (
                    <button key={color}
                      className={`bible-pen-swatch sm hl-${color.toLowerCase()}${h.color === color ? ' on' : ''}`}
                      disabled={recolorMutation.isPending}
                      onClick={() => recolorMutation.mutate({ h, color })}
                      aria-label={`${COLOR_LABELS[color]}으로 바꾸기`} />
                  ))}
                  <button className="bible-tool bible-hl-erase"
                    disabled={eraseMutation.isPending}
                    onClick={() => eraseMutation.mutate(h)}>지우기</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {toast && <div className="bible-toast" role="status">{toast}</div>}
    </div>
  );
}
