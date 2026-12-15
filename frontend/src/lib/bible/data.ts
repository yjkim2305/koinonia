import type { BibleBook, Testament } from '../../api/bible';
import { dataLoadFailed } from './errors';

/*
 * 성경 본문 정적 데이터 로더. 서버 없이 public/bible/*.json 을 받아 메모리에 둔다.
 *  - books.json : 66권 목차(BibleBook[]) — 장 수·이웃 권 정보가 필요한 곳은 이것만으로 충분하다
 *  - NN.json    : 권 하나의 본문 (01 창세기 ~ 66 요한계시록)
 * 본문은 절대 바뀌지 않으니 한 번 받은 것은 탭이 살아 있는 동안 다시 받지 않는다.
 */

/** 권 JSON 스키마. 파일 크기를 줄이려고 절은 n/t 로 짧게 쓴다. */
export interface BookJson {
  id: number;
  name: string;
  abbr: string;
  testament: Testament;
  chapters: ChapterJson[];
}

export interface ChapterJson {
  n: number;
  verses: VerseJson[];
}

export interface VerseJson {
  n: number;
  t: string;
}

export const CANON_BOOK_COUNT = 66;

/** 파일 경로(예 "bible/01.json")를 받아 JSON 을 돌려주는 함수. 테스트에서 디스크 읽기로 바꿔 끼운다. */
export type BibleFetcher = (path: string) => Promise<unknown>;

const defaultFetcher: BibleFetcher = async path => {
  let res: Response;
  try {
    // GitHub Pages 처럼 하위 경로에 배포돼도 맞도록 vite base 를 붙인다.
    res = await fetch(`${import.meta.env.BASE_URL}${path}`);
  } catch {
    throw dataLoadFailed(0);
  }
  if (!res.ok) throw dataLoadFailed(res.status);
  return res.json();
};

let fetcher: BibleFetcher = defaultFetcher;

let booksPromise: Promise<BibleBook[]> | null = null;
const bookPromises = new Map<number, Promise<BookJson>>();

/** 로더 교체(테스트용). 캐시도 함께 비운다. */
export function setBibleFetcher(next: BibleFetcher | null): void {
  fetcher = next ?? defaultFetcher;
  resetBibleCache();
}

export function bookFileName(bookId: number): string {
  return `bible/${String(bookId).padStart(2, '0')}.json`;
}

/** 66권 목차. 실패하면 캐시를 버려 다음 호출이 다시 시도하게 한다. */
export function loadBooks(): Promise<BibleBook[]> {
  if (!booksPromise) {
    const p = fetcher('bible/books.json') as Promise<BibleBook[]>;
    booksPromise = p;
    p.catch(() => { if (booksPromise === p) booksPromise = null; });
  }
  return booksPromise;
}

/** 권 하나의 본문(1~66). 같은 권을 동시에 여러 번 불러도 요청은 하나만 나간다. */
export function loadBook(bookId: number): Promise<BookJson> {
  let p = bookPromises.get(bookId);
  if (!p) {
    const created = fetcher(bookFileName(bookId)) as Promise<BookJson>;
    p = created;
    bookPromises.set(bookId, created);
    created.catch(() => { if (bookPromises.get(bookId) === created) bookPromises.delete(bookId); });
  }
  return p;
}

let allBooksPromise: Promise<BookJson[]> | null = null;

/** 전권(검색용). 처음 한 번 66개 파일을 병렬로 받고 이후엔 메모리에서 돌려준다. */
export function loadAllBooks(): Promise<BookJson[]> {
  if (!allBooksPromise) {
    const ids = Array.from({ length: CANON_BOOK_COUNT }, (_, i) => i + 1);
    const p = Promise.all(ids.map(loadBook));
    allBooksPromise = p;
    p.catch(() => { if (allBooksPromise === p) allBooksPromise = null; });
  }
  return allBooksPromise;
}

/** 메모리 캐시 전체 비우기. */
export function resetBibleCache(): void {
  booksPromise = null;
  allBooksPromise = null;
  bookPromises.clear();
}
