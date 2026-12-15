import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getReadingProgress, markChapterRead, unmarkChapterRead,
  markBookRead, unmarkBookRead, resetReadingProgress, setChaptersRead, progressPercent,
  getReadingPlan, setReadingPlan, clearReadingPlan,
  todayIso, daysBetweenInclusive, endDateIso,
  PLAN_PRESETS, PLAN_SCOPE_LABELS,
  type BookReading, type PlanScope, type ReadingProgress, type Testament,
} from '../api/bible';
import { getErrorMessage } from '../api/client';
import { useDialog } from '../contexts/dialog';

/**
 * 개인 성경읽기표 — 어디까지 읽었는지 장 단위로 표시한다.
 *
 * 본인 것만 보이고 본인 것만 고칠 수 있다(서버가 토큰으로 사용자를 정한다).
 * 다른 사람 진도는 조회할 방법이 없다.
 */
export default function BibleReadingChartPage() {
  const qc = useQueryClient();
  const dialog = useDialog();
  const [testament, setTestament] = useState<Testament>('OLD');
  const [openBookId, setOpenBookId] = useState<number | null>(null);

  /**
   * 끌어서 표시 모드. 기본은 꺼둔다 —
   * 켜면 칸 위에서 손가락 움직임을 우리가 가져가므로(touch-action: none) 그 영역에선 화면 스크롤이 안 된다.
   * 시편(150칸)처럼 긴 격자에서 항상 켜져 있으면 스크롤이 막혀 답답하다.
   */
  const [dragMode, setDragMode] = useState(false);

  // 끌고 있는 동안의 상태. 리렌더를 유발하면 안 되는 값(궤적)은 ref, 화면에 보여줄 값은 state.
  const dragRef = useRef<{ bookId: number; abbr: string; paint: boolean; touched: Set<number> } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ bookId: number; paint: boolean; chapters: number[] } | null>(null);

  const { data, isPending, error } = useQuery({
    queryKey: ['bible', 'reading'],
    queryFn: getReadingProgress,
  });

  // 표시/해제 API 가 갱신된 진도표 전체를 돌려주므로 재조회 없이 캐시를 갈아끼운다.
  const applyProgress = (updated: ReadingProgress) => qc.setQueryData(['bible', 'reading'], updated);

  const chapterMutation = useMutation({
    mutationFn: ({ book, chapter, read }: { book: string; chapter: number; read: boolean }) =>
      (read ? markChapterRead(book, chapter) : unmarkChapterRead(book, chapter)),
    onSuccess: applyProgress,
  });

  const batchMutation = useMutation({
    mutationFn: ({ book, chapters, read }: { book: string; chapters: number[]; read: boolean }) =>
      setChaptersRead(book, chapters, read),
    onSuccess: (updated) => { applyProgress(updated); setDragPreview(null); },
    // 실패하면 미리보기를 걷어내 서버 상태(원래대로)가 그대로 보이게 한다.
    onError: () => setDragPreview(null),
  });

  const bookMutation = useMutation({
    mutationFn: ({ book, read }: { book: string; read: boolean }) =>
      (read ? markBookRead(book) : unmarkBookRead(book)),
    onSuccess: applyProgress,
  });

  const resetMutation = useMutation({
    mutationFn: resetReadingProgress,
    onSuccess: applyProgress,
  });

  // 손을 떼는 건 칸 밖일 수도 있다(격자를 벗어나서 뗌) → window 에서 받는다.
  useEffect(() => {
    const finish = () => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (!drag || drag.touched.size === 0) {
        setDragPreview(null);
        return;
      }
      batchMutation.mutate({ book: drag.abbr, chapters: [...drag.touched], read: drag.paint });
    };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    return () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
  }, [batchMutation]);

  const handleReset = async () => {
    const ok = await dialog.confirm({
      title: '읽기표 초기화',
      message: '표시한 기록이 모두 지워져요. 되돌릴 수 없어요. 정말 초기화할까요?',
      danger: true,
    });
    if (ok) resetMutation.mutate();
  };

  const handleBookToggle = async (book: BookReading) => {
    // 권 전체 해제는 실수로 누르면 수십 장이 날아간다 → 한 번 확인받는다.
    if (book.completed) {
      const ok = await dialog.confirm({
        title: `${book.name} 읽음 해제`,
        message: `${book.chapterCount}장의 표시가 모두 지워져요. 계속할까요?`,
        danger: true,
      });
      if (!ok) return;
    }
    bookMutation.mutate({ book: book.abbr, read: !book.completed });
  };

  /** 끌기 시작 — 첫 칸의 현재 상태를 뒤집는 방향으로 칠한다(읽음이면 지우기, 아니면 표시). */
  const startDrag = (book: BookReading, chapter: number, alreadyRead: boolean) => {
    const paint = !alreadyRead;
    dragRef.current = { bookId: book.bookId, abbr: book.abbr, paint, touched: new Set([chapter]) };
    setDragPreview({ bookId: book.bookId, paint, chapters: [chapter] });
  };

  /**
   * 손가락 아래 칸을 좌표로 찾는다. 터치는 처음 누른 요소가 이후 이벤트를 독점하므로
   * (암묵적 포인터 캡처) 다른 칸의 pointerenter 가 오지 않는다 — elementFromPoint 로 직접 찾아야 한다.
   */
  const extendDrag = (clientX: number, clientY: number) => {
    const drag = dragRef.current;
    if (!drag) return;
    const cell = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-chapter]');
    if (!cell || Number(cell.dataset.bookId) !== drag.bookId) return;   // 다른 권으로 넘어가면 무시
    const chapter = Number(cell.dataset.chapter);
    if (drag.touched.has(chapter)) return;
    drag.touched.add(chapter);
    setDragPreview({ bookId: drag.bookId, paint: drag.paint, chapters: [...drag.touched] });
  };

  if (error) return <div className="alert alert-error">{getErrorMessage(error)}</div>;
  if (isPending || !data) return <div className="empty-state">불러오는 중…</div>;

  const shown = data.books.filter(b => b.testament === testament);
  const overall = progressPercent(data.readCount, data.totalChapters);

  return (
    <div className="bible-page">
      <div className="page-hero">
        <div>
          <h1>성경읽기표</h1>
          <p>읽은 장을 눌러 표시해요. 나만 볼 수 있어요.</p>
        </div>
        <Link className="btn btn-secondary" to="/bible">성경 읽기 →</Link>
      </div>

      <ReadingPlanCard onProgressChanged={() => qc.invalidateQueries({ queryKey: ['bible', 'reading'] })} />

      <div className="card bible-progress-card">
        <div className="bible-progress-head">
          <span className="bible-progress-big">{overall}%</span>
          <span className="bible-progress-sub">
            {data.readCount.toLocaleString()} / {data.totalChapters.toLocaleString()}장
          </span>
        </div>
        <div className="bible-progress-track">
          <div className="bible-progress-fill" style={{ width: `${overall}%` }} />
        </div>
        <div className="bible-progress-split">
          <ProgressLine label="구약" read={data.oldReadCount} total={data.oldTotalChapters} />
          <ProgressLine label="신약" read={data.newReadCount} total={data.newTotalChapters} />
        </div>
        {data.readCount > 0 && (
          <button className="btn btn-sm btn-secondary bible-reset-btn"
            disabled={resetMutation.isPending} onClick={handleReset}>
            전체 초기화
          </button>
        )}
      </div>

      <div className="cat-filter-row">
        <button className={`rank-chip${testament === 'OLD' ? ' active' : ''}`}
          onClick={() => { setTestament('OLD'); setOpenBookId(null); }}>
          구약 {data.oldReadCount}/{data.oldTotalChapters}
        </button>
        <button className={`rank-chip${testament === 'NEW' ? ' active' : ''}`}
          onClick={() => { setTestament('NEW'); setOpenBookId(null); }}>
          신약 {data.newReadCount}/{data.newTotalChapters}
        </button>
        <button className={`rank-chip${dragMode ? ' active' : ''}`}
          onClick={() => setDragMode(m => !m)} aria-pressed={dragMode}>
          {dragMode ? '✏️ 끌기 켜짐' : '✏️ 끌어서 표시'}
        </button>
      </div>

      {dragMode && (
        <div className="bible-drag-hint">
          칸을 누른 채 쭉 끌면 여러 장이 한 번에 표시돼요. 처음 누른 칸이 안 읽음이면 표시, 읽음이면 해제예요.
          <br />끌기가 켜진 동안에는 칸 위에서 화면이 스크롤되지 않아요.
        </div>
      )}

      {/* 66권 1189칸을 한꺼번에 펼치면 폰에서 무겁다 → 권을 눌러야 장이 펼쳐진다 */}
      <div className="bible-chart">
        {shown.map(book => {
          const open = openBookId === book.bookId;
          const percent = progressPercent(book.readCount, book.chapterCount);
          const read = new Set(book.readChapters);
          const preview = dragPreview?.bookId === book.bookId ? dragPreview : null;
          return (
            <div key={book.bookId} className={`bible-chart-book${book.completed ? ' done' : ''}`}>
              <button className="bible-chart-row" onClick={() => setOpenBookId(open ? null : book.bookId)}
                aria-expanded={open}>
                <span className="bible-chart-name">{book.name}</span>
                <span className="bible-chart-mini">
                  <span className="bible-chart-mini-fill" style={{ width: `${percent}%` }} />
                </span>
                <span className="bible-chart-count">{book.readCount}/{book.chapterCount}</span>
                <span className="bible-chart-caret">{open ? '▲' : '▼'}</span>
              </button>

              {open && (
                <div className="bible-chart-body">
                  <div className={`bible-chapter-grid${dragMode ? ' dragging' : ''}`}>
                    {Array.from({ length: book.chapterCount }, (_, i) => i + 1).map(ch => {
                      // 끌고 있는 동안엔 서버 응답을 기다리지 않고 미리 칠해 보여준다.
                      const isRead = preview?.chapters.includes(ch) ? preview.paint : read.has(ch);
                      return (
                        <button key={ch}
                          data-book-id={book.bookId}
                          data-chapter={ch}
                          className={`bible-chapter-cell${isRead ? ' read' : ''}`}
                          aria-pressed={isRead}
                          onPointerDown={e => {
                            if (!dragMode) return;
                            e.preventDefault();   // 끌기 중 텍스트 선택·기본 제스처 차단
                            startDrag(book, ch, read.has(ch));
                          }}
                          onPointerMove={e => { if (dragMode) extendDrag(e.clientX, e.clientY); }}
                          onClick={() => {
                            if (dragMode) return;   // 끌기 모드에선 pointerup 이 일괄 처리한다
                            chapterMutation.mutate({ book: book.abbr, chapter: ch, read: !read.has(ch) });
                          }}>
                          {ch}
                        </button>
                      );
                    })}
                  </div>
                  <div className="bible-chart-actions">
                    <button className="btn btn-sm btn-secondary"
                      disabled={bookMutation.isPending}
                      onClick={() => handleBookToggle(book)}>
                      {book.completed ? '이 권 읽음 해제' : '이 권 전체 읽음'}
                    </button>
                    <Link className="btn btn-sm btn-primary" to={`/bible/${encodeURIComponent(book.abbr)}/1`}>
                      읽으러 가기
                    </Link>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─────────────────────── 통독 계획 ─────────────────────── */

/**
 * 계획 카드 — 없으면 세우기 폼, 있으면 "오늘 읽을 곳".
 *
 * 배정은 서버가 시작일·기간·범위로 계산해 돌려준다(저장하지 않음).
 * 읽음 표시는 읽기표와 같은 데이터라, 여기서 표시하면 아래 진도표도 같이 갱신된다.
 */
function ReadingPlanCard({ onProgressChanged }: { onProgressChanged: () => void }) {
  const qc = useQueryClient();
  const dialog = useDialog();
  const [scope, setScope] = useState<PlanScope>('ALL');

  /** 'preset' = 기간 버튼으로, 'range' = 시작일·종료일 직접 고르기. */
  const [mode, setMode] = useState<'preset' | 'range'>('preset');
  const [presetDays, setPresetDays] = useState<number>(365);
  const [startDate, setStartDate] = useState<string>(todayIso);
  const [endDate, setEndDate] = useState<string>(() => endDateIso(todayIso(), 365));

  /** 계획이 이미 있을 때 기간을 바꾸려고 폼을 다시 여는 상태. */
  const [editing, setEditing] = useState(false);

  const { data: plan } = useQuery({ queryKey: ['bible', 'plan'], queryFn: () => getReadingPlan() });

  // 직접 고르기에서는 날짜 두 개로 일수를 낸다(양끝 포함). 거꾸로 고르면 0 → 저장 버튼이 막힌다.
  const rangeDays = daysBetweenInclusive(startDate, endDate);
  const days = mode === 'preset' ? presetDays : rangeDays;
  const finalEnd = mode === 'preset' ? endDateIso(startDate, presetDays) : endDate;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['bible', 'plan'] });
    onProgressChanged();
  };

  const startMutation = useMutation({
    mutationFn: () => setReadingPlan(days, scope, startDate),
    onSuccess: (updated) => {
      qc.setQueryData(['bible', 'plan'], updated);
      setEditing(false);
    },
  });

  /** 기간 바꾸기 — 지금 계획 값을 폼에 채워 연다. 저장하면 PUT 이 덮어쓴다. */
  const openEdit = () => {
    if (plan?.active && plan.startDate && plan.endDate) {
      setMode('range');
      setStartDate(plan.startDate);
      setEndDate(plan.endDate);
      setScope(plan.scope ?? 'ALL');
    }
    setEditing(true);
  };

  const stopMutation = useMutation({
    mutationFn: clearReadingPlan,
    onSuccess: (updated) => qc.setQueryData(['bible', 'plan'], updated),
  });

  // 오늘치를 한 번에 읽음 처리. 여러 권에 걸칠 수 있어 권별로 묶어 보낸다.
  const doneMutation = useMutation({
    mutationFn: async (read: boolean) => {
      const items = plan?.today?.items ?? [];
      const byBook = new Map<string, number[]>();
      items.forEach(i => byBook.set(i.bookAbbr, [...(byBook.get(i.bookAbbr) ?? []), i.chapter]));
      for (const [abbr, chapters] of byBook) {
        await setChaptersRead(abbr, chapters, read);
      }
    },
    onSuccess: refresh,
  });

  const handleStop = async () => {
    const ok = await dialog.confirm({
      title: '통독 계획 그만두기',
      message: '계획만 없어지고 읽음 표시는 그대로 남아요. 계속할까요?',
    });
    if (ok) stopMutation.mutate();
  };

  if (!plan) return null;

  if (!plan.active || editing) {
    const rangeInvalid = mode === 'range' && rangeDays < 1;
    return (
      <div className="card bible-plan-card">
        <div className="bible-plan-title">{editing ? '통독 기간 바꾸기' : '통독 계획 세우기'}</div>
        <p className="bible-plan-desc">
          {editing
            ? '기간을 바꿔도 읽음 표시는 그대로예요. 하루치만 다시 나뉘어요.'
            : '기간을 정하면 하루치를 알아서 나눠줘요. 오늘 읽을 곳이 여기에 떠요.'}
        </p>

        <div className="bible-display-row">
          <span className="bible-display-label">기간</span>
          {PLAN_PRESETS.map(p => (
            <button key={p.days}
              className={`rank-chip${mode === 'preset' && presetDays === p.days ? ' active' : ''}`}
              onClick={() => { setMode('preset'); setPresetDays(p.days); }}>{p.label}</button>
          ))}
          <button className={`rank-chip${mode === 'range' ? ' active' : ''}`}
            onClick={() => {
              // 직접 고르기로 넘어갈 때 지금 고른 기간을 그대로 채워준다 — 빈 칸부터 시작하지 않게.
              setEndDate(endDateIso(startDate, presetDays));
              setMode('range');
            }}>📅 직접 고르기</button>
        </div>

        <div className="bible-display-row">
          <span className="bible-display-label">시작일</span>
          <input type="date" className="bible-date-input"
            value={startDate}
            onChange={e => {
              const next = e.target.value || todayIso();
              setStartDate(next);
              // 시작일이 종료일을 넘어가면 종료일을 같이 밀어준다(거꾸로 된 상태를 만들지 않는다).
              if (mode === 'range' && daysBetweenInclusive(next, endDate) < 1) {
                setEndDate(endDateIso(next, Math.max(rangeDays, 1)));
              }
            }} />
        </div>

        {mode === 'range' && (
          <div className="bible-display-row">
            <span className="bible-display-label">종료일</span>
            <input type="date" className="bible-date-input"
              value={endDate} min={startDate}
              onChange={e => setEndDate(e.target.value || startDate)} />
          </div>
        )}

        <div className="bible-display-row">
          <span className="bible-display-label">범위</span>
          {(['ALL', 'OLD', 'NEW'] as PlanScope[]).map(s => (
            <button key={s} className={`rank-chip${scope === s ? ' active' : ''}`}
              onClick={() => setScope(s)}>{PLAN_SCOPE_LABELS[s]}</button>
          ))}
        </div>

        <div className="bible-plan-summary">
          {rangeInvalid
            ? '종료일이 시작일보다 빨라요.'
            : `${startDate} ~ ${finalEnd} · ${days.toLocaleString()}일`}
        </div>

        {startMutation.error && (
          <div className="alert alert-error" style={{ marginTop: 12 }}>
            {getErrorMessage(startMutation.error)}
          </div>
        )}

        <div className="bible-chart-actions" style={{ marginTop: 14 }}>
          {editing && (
            <button className="btn btn-secondary" onClick={() => setEditing(false)}>취소</button>
          )}
          <button className="btn btn-primary"
            disabled={startMutation.isPending || rangeInvalid}
            onClick={() => startMutation.mutate()}>
            {editing ? '기간 바꾸기' : '이 기간으로 시작'}
          </button>
        </div>
      </div>
    );
  }

  const notStarted = plan.dayNumber <= 0;
  const finished = plan.dayNumber > plan.days;
  const planPercent = progressPercent(plan.read, plan.totalChapters);

  return (
    <div className="card bible-plan-card">
      <div className="bible-plan-head">
        <div>
          <div className="bible-plan-title">
            {PLAN_SCOPE_LABELS[plan.scope ?? 'ALL']} {plan.days}일 통독
          </div>
          <div className="bible-plan-desc">
            {notStarted ? `${plan.startDate}부터 시작` : finished ? '기간 종료' : `${plan.dayNumber}일째 / ${plan.days}일`}
            {' · '}{plan.read}/{plan.totalChapters}장 ({planPercent}%)
            <br />{plan.startDate} ~ {plan.endDate}
          </div>
        </div>
        <div className="bible-plan-head-actions">
          <button className="bible-tool" onClick={openEdit}>기간 바꾸기</button>
          <button className="bible-tool" onClick={handleStop} disabled={stopMutation.isPending}>그만두기</button>
        </div>
      </div>

      {plan.behind > 0 && (
        <div className="bible-plan-behind">{plan.behind}장 밀렸어요. 천천히 따라잡으면 돼요.</div>
      )}

      {plan.today && (
        <div className="bible-plan-today">
          <div className="bible-plan-today-head">
            <span className="bible-plan-today-label">
              오늘 읽을 곳 {plan.today.allRead && <span className="bible-plan-done">✓ 완료</span>}
            </span>
            <button className="btn btn-sm btn-secondary"
              disabled={doneMutation.isPending}
              onClick={() => doneMutation.mutate(!plan.today!.allRead)}>
              {plan.today.allRead ? '표시 해제' : '오늘치 읽음'}
            </button>
          </div>
          <div className="bible-plan-items">
            {plan.today.items.map(item => (
              <Link key={`${item.bookId}-${item.chapter}`}
                className={`bible-plan-item${item.read ? ' read' : ''}`}
                to={`/bible/${encodeURIComponent(item.bookAbbr)}/${item.chapter}`}>
                {item.read && '✓ '}{item.reference}
              </Link>
            ))}
          </div>
        </div>
      )}

      {finished && (
        <div className="bible-plan-behind">
          계획 기간이 끝났어요. 새로 세우려면 그만두기를 누르고 다시 시작하세요.
        </div>
      )}
    </div>
  );
}

function ProgressLine({ label, read, total }: { label: string; read: number; total: number }) {
  const percent = progressPercent(read, total);
  return (
    <div className="bible-progress-line">
      <span className="bible-progress-line-label">{label}</span>
      <span className="bible-progress-track sm">
        <span className="bible-progress-fill" style={{ width: `${percent}%` }} />
      </span>
      <span className="bible-progress-line-num">{read}/{total}</span>
    </div>
  );
}
