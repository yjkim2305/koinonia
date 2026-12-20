import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import {
  getBooks, getChapter, searchBible, getByReference,
  getChapterHighlights, setHighlight, eraseHighlight,
  getReadingProgress, markChapterRead, unmarkChapterRead,
  chapterShareText, compareCanonical, groupReference, groupSelection,
  selectionKey, selectionShareText, HIGHLIGHT_COLORS,
  type BibleBook, type HighlightColor, type ReadingProgress,
  type SearchHit, type SelectedVerse, type Testament,
} from '../api/bible';
import { getErrorMessage } from '../api/client';
import { GroupTodayBanner } from '../components/GroupToday';
import { useGroupToday, type GroupToday } from '../lib/useGroupToday';
import { copyText, shareText } from '../utils/share';
import { clearLastRead, loadLastRead, saveLastRead } from '../utils/bibleProgress';
import { loadSelection, saveSelection, MAX_SELECTION, type Selection } from '../utils/bibleSelection';
import {
  loadDisplay, saveDisplay, stepFontSize, FONT_SIZES, LINE_HEIGHTS, LINE_HEIGHT_LABELS,
  type BibleDisplay,
} from '../utils/bibleDisplay';

const DEFAULT_BOOK = '창';
const SEARCH_PAGE_SIZE = 20;

export default function BiblePage() {
  const params = useParams<{ book?: string; chapter?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const query = searchParams.get('q') ?? '';
  const isSearching = query.trim().length > 0;

  // 메뉴에서 /bible 로 들어오면 마지막으로 읽던 장으로 보낸다.
  // 최초 렌더 때 한 번만 읽는다 — 읽는 도중 저장되는 값에 반응해 계속 리다이렉트하면 안 된다.
  const [resumeTo] = useState(() => (params.book ? null : loadLastRead()));

  // 고른 절은 장·권을 넘나들며 쌓인다 → 읽기 화면이 아니라 여기(페이지)가 들고 있어야
  // 창세기에서 고르고 요한복음으로 넘어가 더 고르는 게 된다.
  const [selection, setSelection] = useState<Selection>(loadSelection);
  const [toast, setToast] = useState('');

  // 글자 크기·줄간격. 읽기와 검색 결과 양쪽에 걸려야 해서 페이지 루트가 들고 있는다.
  const [display, setDisplay] = useState<BibleDisplay>(loadDisplay);
  const changeDisplay = (next: BibleDisplay) => { setDisplay(next); saveDisplay(next); };

  useEffect(() => { saveSelection(selection); }, [selection]);

  const flash = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2000);
  };

  const toggleVerse = (verse: SelectedVerse) => {
    const key = selectionKey(verse.bookId, verse.chapter, verse.verse);
    setSelection(prev => {
      if (prev[key]) {
        const rest = { ...prev };
        delete rest[key];
        return rest;
      }
      if (Object.keys(prev).length >= MAX_SELECTION) {
        flash(`한 번에 ${MAX_SELECTION}절까지 고를 수 있어요`);
        return prev;
      }
      return { ...prev, [key]: verse };
    });
  };

  if (!params.book && !isSearching && resumeTo) {
    // replace — 뒤로가기가 /bible ↔ 마지막 장 사이를 오가는 루프에 빠지지 않게.
    return <Navigate to={`/bible/${encodeURIComponent(resumeTo.book)}/${resumeTo.chapter}`} replace />;
  }

  return (
    <div
      className={`bible-page${isSearching ? ' searching' : ''}`}
      // 본문 관련 CSS 는 전부 이 두 변수를 본다 → 컴포넌트마다 인라인 스타일을 뿌리지 않는다.
      style={{
        '--bible-font-size': `${display.fontSize}px`,
        '--bible-line-height': String(display.lineHeight),
      } as React.CSSProperties}
    >
      <BibleSearchBar
        query={query}
        onSubmit={q => {
          if (q.trim()) setSearchParams({ q: q.trim() });
          else setSearchParams({});
        }}
        onClear={() => setSearchParams({})}
      />
      {isSearching
        ? <BibleSearchResults query={query} onOpen={(book, chapter) => {
            setSearchParams({});
            navigate(`/bible/${encodeURIComponent(book)}/${chapter}`);
          }} />
        : <BibleReader
            bookKey={params.book ?? DEFAULT_BOOK}
            chapter={Number(params.chapter) || 1}
            selection={selection}
            onToggleVerse={toggleVerse}
            display={display}
            onChangeDisplay={changeDisplay}
          />}

      {/* 액션바는 읽기·검색 어느 화면에서도 뜬다 — 선택이 화면을 따라다니는 게 아니라
          페이지 전체에 하나뿐이라는 걸 보여줘야 한다. */}
      <BibleSelectionBar
        selection={selection}
        onClear={() => setSelection({})}
        onFlash={flash}
        onOpen={(book, chapter) => {
          setSearchParams({});
          navigate(`/bible/${encodeURIComponent(book)}/${chapter}`);
        }}
      />

      {toast && <div className="bible-toast" role="status">{toast}</div>}
    </div>
  );
}

/* ─────────────────────── 선택 절 액션바 ─────────────────────── */

function BibleSelectionBar({ selection, onClear, onFlash, onOpen }: {
  selection: Selection;
  onClear: () => void;
  onFlash: (message: string) => void;
  onOpen: (bookAbbr: string, chapter: number) => void;
}) {
  const qc = useQueryClient();
  const [panel, setPanel] = useState<'none' | 'list' | 'pen'>('none');

  const groups = useMemo(
    () => groupSelection(Object.values(selection).sort(compareCanonical)),
    [selection]);
  const total = Object.keys(selection).length;

  // 형광펜은 절 단위 API 라 고른 절 수만큼 호출한다. 최대 100절이라 병렬로 한 번에 보낸다.
  const penMutation = useMutation({
    mutationFn: async (color: HighlightColor | null) => {
      const verses = Object.values(selection);
      await Promise.all(verses.map(v => color
        ? setHighlight(v.bookAbbr, v.chapter, v.verse, color)
        : eraseHighlight(v.bookAbbr, v.chapter, v.verse)));
    },
    // 선택이 여러 장에 걸칠 수 있으므로 장별 캐시를 통째로 무효화한다.
    onSuccess: (_data, color) => {
      qc.invalidateQueries({ queryKey: ['bible', 'highlights'] });
      setPanel('none');
      onFlash(color ? '칠했어요' : '지웠어요');
    },
    onError: (e: unknown) => onFlash(getErrorMessage(e)),
  });

  if (total === 0) return null;

  const shareBody = selectionShareText(Object.values(selection));

  const handleCopy = async () => {
    onFlash((await copyText(shareBody)) ? '복사했어요' : '복사에 실패했어요');
  };

  const handleShare = async () => {
    const outcome = await shareText(shareBody);
    if (outcome === 'copied') onFlash('공유가 안 되는 브라우저라 복사했어요');
    else if (outcome === 'failed') onFlash('공유에 실패했어요');
  };

  return (
    <>
      {/* 여러 곳에 걸쳐 고르면 뭘 골랐는지 화면에서 안 보인다 → 펼쳐서 확인할 수 있게 */}
      {panel === 'list' && (
        <div className="bible-selection-list">
          {groups.map(group => (
            <button key={groupReference(group)} className="bible-selection-chip"
              onClick={() => { setPanel('none'); onOpen(group[0].bookAbbr, group[0].chapter); }}>
              {groupReference(group)}
            </button>
          ))}
        </div>
      )}

      {panel === 'pen' && (
        <div className="bible-selection-list" role="group" aria-label="형광펜 색">
          {HIGHLIGHT_COLORS.map(color => (
            <button key={color} className={`bible-pen-swatch hl-${color.toLowerCase()}`}
              disabled={penMutation.isPending}
              onClick={() => penMutation.mutate(color)}
              aria-label={`${color} 형광펜`} />
          ))}
          <button className="bible-selection-chip" disabled={penMutation.isPending}
            onClick={() => penMutation.mutate(null)}>지우개</button>
        </div>
      )}

      <div className="bible-actionbar" role="toolbar" aria-label="선택한 절">
        <button className="bible-actionbar-count"
          onClick={() => setPanel(p => (p === 'list' ? 'none' : 'list'))}
          aria-expanded={panel === 'list'}>
          {total}절{groups.length > 1 && ` · ${groups.length}곳`} {panel === 'list' ? '▾' : '▴'}
        </button>
        <button className={`btn btn-sm ${panel === 'pen' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setPanel(p => (p === 'pen' ? 'none' : 'pen'))}
          aria-label="형광펜">🖍</button>
        <button className="btn btn-sm btn-secondary" onClick={onClear}>해제</button>
        <button className="btn btn-sm btn-secondary" onClick={handleCopy}>복사</button>
        <button className="btn btn-sm btn-primary" onClick={handleShare}>공유</button>
      </div>
    </>
  );
}

/* ─────────────────────────── 검색창 ─────────────────────────── */

function BibleSearchBar({ query, onSubmit, onClear }: {
  query: string;
  onSubmit: (q: string) => void;
  onClear: () => void;
}) {
  // 뒤로가기 등으로 URL 의 q 가 바뀌면 입력칸도 따라가야 한다.
  // effect 로 되돌리면 한 번 더 렌더가 돌므로, 초안에 기준값(query)을 같이 저장해 렌더 중 판별한다.
  const [draft, setDraft] = useState({ base: query, value: query });
  const input = draft.base === query ? draft.value : query;
  const setInput = (value: string) => setDraft({ base: query, value });

  return (
    <form
      className="bible-search"
      onSubmit={e => { e.preventDefault(); onSubmit(input); }}
    >
      <input
        type="search"
        className="bible-search-input"
        value={input}
        onChange={e => setInput(e.target.value)}
        placeholder="단어 검색 또는 창1:1 · 민 11장"
        aria-label="성경 검색"
        enterKeyHint="search"
      />
      {input && (
        <button type="button" className="bible-search-clear"
          onClick={() => { setInput(''); onClear(); }} aria-label="검색어 지우기">✕</button>
      )}
      <button type="submit" className="bible-search-go" aria-label="검색">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.9" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </button>
    </form>
  );
}

/* ─────────────────────────── 읽기 ─────────────────────────── */

function BibleReader({ bookKey, chapter, selection, onToggleVerse, display, onChangeDisplay }: {
  bookKey: string;
  chapter: number;
  selection: Selection;
  onToggleVerse: (verse: SelectedVerse) => void;
  display: BibleDisplay;
  onChangeDisplay: (next: BibleDisplay) => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [toolToast, setToolToast] = useState('');
  const topRef = useRef<HTMLDivElement>(null);

  const { data: books } = useQuery({ queryKey: ['bible', 'books'], queryFn: getBooks, staleTime: Infinity });
  const { data, isPending, error } = useQuery({
    queryKey: ['bible', 'chapter', bookKey, chapter],
    queryFn: () => getChapter(bookKey, chapter),
    staleTime: Infinity,          // 본문은 안 바뀐다 — 되돌아왔을 때 재요청 없음
    placeholderData: keepPreviousData, // 장 넘길 때 화면이 빈칸으로 깜빡이지 않게
  });

  // 이 장의 형광펜. 본문과 달리 바뀌는 데이터라 staleTime 을 두지 않는다.
  const { data: highlights } = useQuery({
    queryKey: ['bible', 'highlights', bookKey, chapter],
    queryFn: () => getChapterHighlights(bookKey, chapter),
  });
  const colorByVerse = useMemo(() => {
    const map = new Map<number, HighlightColor>();
    highlights?.forEach(h => map.set(h.verse, h.color));
    return map;
  }, [highlights]);

  // 읽기표. 진도표 화면과 같은 캐시를 쓴다 → 한쪽에서 표시하면 다른 쪽도 즉시 반영.
  const { data: progress } = useQuery({
    queryKey: ['bible', 'reading'], queryFn: getReadingProgress });
  const isRead = !!data && !!progress?.books
    .find(b => b.bookId === data.bookId)?.readChapters.includes(data.chapter);
  const group = useGroupToday(data ? { abbr: data.bookAbbr, chapter: data.chapter } : null);

  const readMutation = useMutation({
    mutationFn: (next: boolean) => (next
      ? markChapterRead(data!.bookAbbr, data!.chapter)
      : unmarkChapterRead(data!.bookAbbr, data!.chapter)),
    // 응답이 갱신된 진도표 전체라 재조회 없이 캐시를 갈아끼운다.
    onSuccess: (updated: ReadingProgress, next) => {
      qc.setQueryData(['bible', 'reading'], updated);
      flashTool(next ? '읽음으로 표시했어요' : '읽음 표시를 지웠어요');
    },
    onError: (e: unknown) => flashTool(getErrorMessage(e)),
  });

  function flashTool(message: string) {
    setToolToast(message);
    window.setTimeout(() => setToolToast(''), 2000);
  }

  const handleChapterCopy = async () => {
    if (!data) return;
    flashTool((await copyText(chapterShareText(data))) ? '장 전체를 복사했어요' : '복사에 실패했어요');
  };

  const handleChapterShare = async () => {
    if (!data) return;
    const outcome = await shareText(chapterShareText(data));
    if (outcome === 'copied') flashTool('공유가 안 되는 브라우저라 복사했어요');
    else if (outcome === 'failed') flashTool('공유에 실패했어요');
  };

  // 장이 바뀌면 맨 위로. (선택 해제는 위의 chapterKey 판별이 처리한다)
  useEffect(() => {
    topRef.current?.scrollIntoView({ block: 'start' });
  }, [bookKey, chapter]);

  // 실제로 열린 장을 기억한다. URL 의 bookKey 가 아니라 응답의 bookAbbr 를 쓰는 이유는
  // "창세기"로 들어와도 "창"으로 통일해 저장하기 위해서다.
  useEffect(() => {
    if (data) saveLastRead({ book: data.bookAbbr, chapter: data.chapter });
  }, [data]);

  // 저장된 위치가 더 이상 유효하지 않으면(번역본 교체 등) 지운다 — 안 지우면 들어올 때마다 같은 에러를 본다.
  useEffect(() => {
    if (error) clearLastRead();
  }, [error]);

  const go = (book: string, ch: number) => navigate(`/bible/${encodeURIComponent(book)}/${ch}`);

  if (error) {
    return (
      <>
        <div className="alert alert-error">{getErrorMessage(error)}</div>
        <button className="btn btn-secondary" onClick={() => go(DEFAULT_BOOK, 1)}>창세기 1장으로</button>
      </>
    );
  }

  return (
    <div ref={topRef}>
      <div className="bible-head">
        <button className="bible-title-btn" onClick={() => setPickerOpen(o => !o)}
          aria-expanded={pickerOpen}>
          <span className="bible-title-text">
            {data ? `${data.bookName} ${data.chapter}장` : '성경'}
          </span>
          <span className="bible-title-caret">{pickerOpen ? '▲' : '▼'}</span>
        </button>

        {/* 장 단위 도구 — 절을 하나하나 고르지 않고 이 장을 통째로 다룬다 */}
        {data && (
          <div className="bible-chapter-tools">
            <button className={`bible-tool${isRead ? ' on' : ''}`}
              disabled={readMutation.isPending}
              onClick={() => readMutation.mutate(!isRead)}
              aria-pressed={isRead}>
              {isRead ? '✓ 읽음' : '읽음'}
            </button>
            <button className="bible-tool" onClick={handleChapterCopy}>장 복사</button>
            <button className="bible-tool" onClick={handleChapterShare}>장 공유</button>
            <Link className="bible-tool" to="/bible/highlights">형광펜</Link>
            <Link className="bible-tool" to="/bible/reading">읽기표</Link>
            <Link className="bible-tool" to="/bible/group">기관읽기표</Link>
            <button className={`bible-tool${displayOpen ? ' on' : ''}`}
              onClick={() => setDisplayOpen(o => !o)} aria-expanded={displayOpen}>
              가<span className="bible-tool-aa">가</span>
            </button>
          </div>
        )}
      </div>

      {displayOpen && (
        <div className="bible-display-panel">
          <div className="bible-display-row">
            <span className="bible-display-label">글자 크기</span>
            <button className="bible-step" disabled={display.fontSize === FONT_SIZES[0]}
              onClick={() => onChangeDisplay({ ...display, fontSize: stepFontSize(display.fontSize, -1) })}
              aria-label="글자 작게">－</button>
            <span className="bible-display-value">{display.fontSize}px</span>
            <button className="bible-step" disabled={display.fontSize === FONT_SIZES[FONT_SIZES.length - 1]}
              onClick={() => onChangeDisplay({ ...display, fontSize: stepFontSize(display.fontSize, 1) })}
              aria-label="글자 크게">＋</button>
          </div>
          <div className="bible-display-row">
            <span className="bible-display-label">줄간격</span>
            {LINE_HEIGHTS.map(lh => (
              <button key={lh}
                className={`rank-chip${display.lineHeight === lh ? ' active' : ''}`}
                onClick={() => onChangeDisplay({ ...display, lineHeight: lh })}>
                {LINE_HEIGHT_LABELS[lh]}
              </button>
            ))}
          </div>
        </div>
      )}

      {pickerOpen && books && (
        <BiblePicker
          books={books}
          currentBookId={data?.bookId}
          onPick={(book, ch) => { setPickerOpen(false); go(book, ch); }}
        />
      )}

      {isPending && !data && <div className="empty-state">불러오는 중…</div>}

      {data && (
        <>
          {group && <GroupTodayBanner group={group} onGo={go} />}
          <header className="bible-chapter-heading">
            <div className="bible-chapter-eyebrow">{data.testament === 'OLD' ? '구약' : '신약'}</div>
            <h1>{data.bookName} {data.chapter}장</h1>
            <div className="bible-chapter-rule" aria-hidden="true" />
          </header>
          <ol className="bible-verses">
            {data.verses.map(v => (
              <li
                key={v.verse}
                className={`bible-verse${selection[selectionKey(data.bookId, data.chapter, v.verse)] ? ' selected' : ''}`}
                onClick={() => onToggleVerse({
                  bookId: data.bookId,
                  bookName: data.bookName,
                  bookAbbr: data.bookAbbr,
                  chapter: data.chapter,
                  verse: v.verse,
                  text: v.text,
                })}
              >
                <span className="bible-verse-no">{v.verse}</span>
                {/* 형광펜은 줄 전체가 아니라 글자에 칠한다 — 실제 형광펜처럼 보이고,
                    선택 표시(줄 배경)와 색이 겹치지 않는다. */}
                <span className={`bible-verse-text${colorByVerse.has(v.verse)
                  ? ` hl hl-${colorByVerse.get(v.verse)!.toLowerCase()}` : ''}`}>
                  {v.text}
                </span>
              </li>
            ))}
          </ol>

          <ChapterEndActions
            isRead={isRead}
            pending={readMutation.isPending}
            group={group}
            next={data.next ? { abbr: data.next.bookAbbr, name: data.next.bookName, chapter: data.next.chapter } : null}
            onRead={(read, then) => readMutation.mutate(read, { onSuccess: then })}
            onGo={go}
          />

          <div className="bible-nav">
            <button className="btn btn-secondary" disabled={!data.prev}
              onClick={() => data.prev && go(data.prev.bookAbbr, data.prev.chapter)}>
              ← {data.prev ? `${data.prev.bookName} ${data.prev.chapter}장` : '처음'}
            </button>
            <button className="btn btn-secondary" disabled={!data.next}
              onClick={() => data.next && go(data.next.bookAbbr, data.next.chapter)}>
              {data.next ? `${data.next.bookName} ${data.next.chapter}장` : '마지막'} →
            </button>
          </div>
        </>
      )}

      {toolToast && <div className="bible-toast" role="status">{toolToast}</div>}
    </div>
  );
}

/* ─────────────────────── 장 끝 — 다 읽은 자리에서 바로 표시 ─────────────────────── */

/**
 * 다 읽으면 손가락은 맨 아래에 있다. 위의 '읽음' 버튼까지 올라가지 않게 여기서 표시하고 넘어간다.
 * 기관읽기표 오늘 범위 안이면 범위 순서대로 잇는다(계 22 → 창 1 처럼 권 순서가 끊기는 날도).
 */
function ChapterEndActions({ isRead, pending, group, next, onRead, onGo }: {
  isRead: boolean;
  pending: boolean;
  group: GroupToday | null;
  next: { abbr: string; name: string; chapter: number } | null;
  onRead: (read: boolean, then?: () => void) => void;
  onGo: (abbr: string, chapter: number) => void;
}) {
  const inGroup = !!group && group.index >= 0;
  const lastOfDay = inGroup && !group.nextInRange;
  // 오늘 범위 안이면 범위의 다음 장, 마지막이면 넘어가지 않는다(오늘 분량 끝). 범위 밖이면 성경 순서대로.
  const target = inGroup ? group.nextInRange : next;
  const targetLabel = target && `${target.name} ${target.chapter}장`;

  return (
    <div className={`bible-end${isRead ? ' read' : ''}`}>
      {inGroup && (
        <Link to="/bible/group" className="bible-end-group">
          {group.allRead
            ? '🎉 오늘 기관읽기를 다 읽었어요'
            : `오늘 기관읽기 ${group.readCount}/${group.chapters.length}장 · ${group.label}`}
        </Link>
      )}

      {isRead ? (
        <div className="bible-end-actions">
          <button className="btn btn-secondary bible-end-undo" disabled={pending} onClick={() => onRead(false)}>
            ✓ 읽음 <span>취소</span>
          </button>
          {target && (
            <button className="btn btn-primary bible-end-main" onClick={() => onGo(target.abbr, target.chapter)}>
              {targetLabel} →
            </button>
          )}
        </div>
      ) : (
        <div className="bible-end-actions">
          {target ? (
            <>
              <button className="btn btn-secondary bible-end-undo" disabled={pending} onClick={() => onRead(true)}>
                읽음만
              </button>
              <button className="btn btn-primary bible-end-main" disabled={pending}
                onClick={() => onRead(true, () => onGo(target.abbr, target.chapter))}>
                읽음 표시하고 {targetLabel} →
              </button>
            </>
          ) : (
            <button className="btn btn-primary bible-end-main" disabled={pending} onClick={() => onRead(true)}>
              {lastOfDay ? '읽음 표시 · 오늘 분량 끝' : '읽음 표시'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────── 권·장 선택 ─────────────────────── */

function BiblePicker({ books, currentBookId, onPick }: {
  books: BibleBook[];
  currentBookId?: number;
  onPick: (bookAbbr: string, chapter: number) => void;
}) {
  const [testament, setTestament] = useState<Testament>(
    currentBookId && currentBookId >= 40 ? 'NEW' : 'OLD');
  const [openBook, setOpenBook] = useState<BibleBook | null>(null);

  const shown = books.filter(b => b.testament === testament);

  return (
    <div className="bible-picker">
      <div className="cat-filter-row">
        <button className={`rank-chip${testament === 'OLD' ? ' active' : ''}`}
          onClick={() => { setTestament('OLD'); setOpenBook(null); }}>구약 39권</button>
        <button className={`rank-chip${testament === 'NEW' ? ' active' : ''}`}
          onClick={() => { setTestament('NEW'); setOpenBook(null); }}>신약 27권</button>
      </div>

      {openBook ? (
        <>
          <div className="bible-picker-crumb">
            <button className="btn btn-sm btn-secondary" onClick={() => setOpenBook(null)}>← 권 목록</button>
            <strong>{openBook.name}</strong>
            <span className="bible-picker-meta">{openBook.chapterCount}장</span>
          </div>
          <div className="bible-chapter-grid">
            {Array.from({ length: openBook.chapterCount }, (_, i) => i + 1).map(ch => (
              <button key={ch} className="bible-chapter-cell"
                onClick={() => onPick(openBook.abbr, ch)}>{ch}</button>
            ))}
          </div>
        </>
      ) : (
        <div className="bible-book-grid">
          {shown.map(b => (
            <button key={b.id}
              className={`bible-book-cell${b.id === currentBookId ? ' active' : ''}`}
              onClick={() => setOpenBook(b)}>
              {b.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── 검색 결과 ─────────────────────────── */

function BibleSearchResults({ query, onOpen }: {
  query: string;
  onOpen: (bookAbbr: string, chapter: number) => void;
}) {
  const [scope, setScope] = useState<Testament | ''>('');

  // 검색어·범위가 바뀌면 1페이지부터. 안 그러면 결과가 적은 질의에서 빈 페이지가 뜬다.
  // 어느 질의의 페이지인지 함께 들고 있다가 렌더 중에 판별한다(effect 로 되돌리면 렌더가 한 번 더 돈다).
  const resultKey = `${query}|${scope}`;
  const [paging, setPaging] = useState({ key: resultKey, page: 0 });
  const page = paging.key === resultKey ? paging.page : 0;
  const setPage = (next: number) => setPaging({ key: resultKey, page: Math.max(0, next) });

  // 절 참조("창1:1")면 검색 대신 본문을 바로 보여준다 — 사람들은 검색창에 주소를 그냥 친다.
  const { data: refs } = useQuery({
    queryKey: ['bible', 'refs', query],
    queryFn: () => getByReference(query),
    staleTime: Infinity,
  });

  const { data, isPending, error } = useQuery({
    queryKey: ['bible', 'search', query, scope, page],
    queryFn: () => searchBible({ q: query, scope: scope || undefined, page, size: SEARCH_PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  if (error) return <div className="alert alert-error">{getErrorMessage(error)}</div>;

  return (
    <div>
      {refs && refs.length > 0 && (
        <div className="bible-refs">
          {refs.map(ref => (
            <div key={ref.reference} className="bible-ref-card">
              <button className="bible-ref-title" onClick={() => onOpen(ref.bookAbbr, ref.chapter)}>
                {ref.reference} →
              </button>
              <ol className="bible-verses compact">
                {ref.verses.map(v => (
                  <li key={v.verse} className="bible-verse">
                    <span className="bible-verse-no">{v.verse}</span>
                    <span className="bible-verse-text">{v.text}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      <div className="cat-filter-row">
        <button className={`rank-chip${scope === '' ? ' active' : ''}`} onClick={() => setScope('')}>전체</button>
        <button className={`rank-chip${scope === 'OLD' ? ' active' : ''}`} onClick={() => setScope('OLD')}>구약</button>
        <button className={`rank-chip${scope === 'NEW' ? ' active' : ''}`} onClick={() => setScope('NEW')}>신약</button>
        {data && <span className="bible-search-count">{data.totalCount.toLocaleString()}절</span>}
      </div>

      {isPending && !data && <div className="empty-state">찾는 중…</div>}

      {data && data.hits.length === 0 && (
        <div className="empty-state">'{query}' 을(를) 찾지 못했어요.</div>
      )}

      <div className="bible-hits">
        {data?.hits.map(hit => (
          <button key={`${hit.bookId}-${hit.chapter}-${hit.verse}`} className="bible-hit"
            onClick={() => onOpen(hit.bookAbbr, hit.chapter)}>
            <div className="bible-hit-ref">{hit.reference}</div>
            <div className="bible-hit-text"><Highlighted hit={hit} /></div>
          </button>
        ))}
      </div>

      {data && (data.page > 0 || data.hasNext) && (
        <div className="bible-nav">
          <button className="btn btn-secondary" disabled={data.page === 0}
            onClick={() => setPage(page - 1)}>← 이전</button>
          <span className="bible-page-label">{data.page + 1}쪽</span>
          <button className="btn btn-secondary" disabled={!data.hasNext}
            onClick={() => setPage(page + 1)}>다음 →</button>
        </div>
      )}
    </div>
  );
}

/**
 * 검색어가 맞은 구간을 <mark> 로 감싼다. 서버가 오프셋만 주고 HTML 을 안 주므로
 * 본문은 항상 텍스트 노드로 들어간다(XSS 불가).
 */
function Highlighted({ hit }: { hit: SearchHit }) {
  if (hit.matches.length === 0) return <>{hit.text}</>;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  hit.matches.forEach((m, i) => {
    if (m.start > cursor) parts.push(hit.text.slice(cursor, m.start));
    parts.push(<mark key={i}>{hit.text.slice(m.start, m.start + m.length)}</mark>);
    cursor = m.start + m.length;
  });
  if (cursor < hit.text.length) parts.push(hit.text.slice(cursor));
  return <>{parts}</>;
}
