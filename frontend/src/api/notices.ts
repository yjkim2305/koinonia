import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';
import { EMPTY_ROSTER, sundayOf, todayIso, type Roster, type Weekly, type Birthday } from '../lib/weekly';

export interface Notice {
  id: number;
  title: string;
  body: string;
  pinned: boolean;
  author_name: string;
  created_at: string;
  updated_at: string;
  weekly?: Weekly | null;     // 주간 공지면 포스터 내용, 일반 공지면 null
  week_date?: string | null;  // 주간 공지의 주일(YYYY-MM-DD)
}

export type NoticeInput = Pick<Notice, 'title' | 'body' | 'pinned' | 'weekly' | 'week_date'>;
export type NoticeSummary = Pick<Notice, 'id' | 'title' | 'pinned' | 'author_name' | 'created_at' | 'updated_at' | 'week_date'>;
export type NoticeKind = 'all' | 'normal' | 'weekly';
export interface PreviousWeekly { weekly: Weekly; week_date: string }

/** 고정 공지 먼저, 그다음 최신순. 제목 검색과 종류로 거른다. total 은 거른 뒤의 전체 건수. */
export async function getNotices(limit: number, kind: NoticeKind, search: string): Promise<{ items: Notice[]; total: number }> {
  let query = supabase.from('notices').select('*', { count: 'exact' });
  if (kind === 'normal') query = query.is('week_date', null);
  if (kind === 'weekly') query = query.not('week_date', 'is', null);
  // LIKE 의 특수 글자(% _ \)도 글자 그대로 찾게 한다
  if (search) query = query.ilike('title', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
  const { data, count, error } = await query
    .order('pinned', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit)
    .returns<Notice[]>();
  if (error) throw fromPostgrestError(error);
  return { items: data, total: count ?? data.length };
}

/** 홈에 보일 최근 공지 3건(본문 없이). */
export async function getRecentNotices(): Promise<NoticeSummary[]> {
  const { data, error } = await supabase.from('notices')
    .select('id,title,pinned,author_name,created_at,updated_at,week_date')
    .order('id', { ascending: false })
    .limit(3)
    .returns<NoticeSummary[]>();
  if (error) throw fromPostgrestError(error);
  return data;
}

/** 이번 주(주일~토) 주간 공지. 아직 없으면 미리 올라온 다음 주 것. */
export async function getCurrentWeekly(): Promise<PreviousWeekly | null> {
  const { data, error } = await supabase.from('notices')
    .select('weekly,week_date')
    .gte('week_date', sundayOf(todayIso()))
    .order('week_date', { ascending: true })
    .limit(1)
    .maybeSingle<PreviousWeekly>();
  if (error) throw fromPostgrestError(error);
  return data;
}

/** 그 주일보다 앞선 가장 최근 주간 공지. 순번을 잇고 행사를 불러오는 데 쓴다. */
export async function getPreviousWeekly(sunday: string): Promise<PreviousWeekly | null> {
  const { data, error } = await supabase.from('notices')
    .select('weekly,week_date')
    .lt('week_date', sunday)
    .order('week_date', { ascending: false })
    .limit(1)
    .maybeSingle<PreviousWeekly>();
  if (error) throw fromPostgrestError(error);
  return data;
}

export async function getRoster(): Promise<Roster> {
  const { data, error } = await supabase.from('rosters').select('data').single<{ data: Partial<Roster> }>();
  if (error) throw fromPostgrestError(error);
  return { ...EMPTY_ROSTER, ...data.data };
}

/** 회원관리에 적힌 생일(이름과 월/일만). 공지 쓰기 권한이 없으면 빈 목록. */
export async function getMemberBirthdays(): Promise<Birthday[]> {
  const { data, error } = await supabase.rpc('member_birthdays');
  if (error) throw fromPostgrestError(error);
  return data as Birthday[];
}

export async function saveRoster(roster: Roster): Promise<void> {
  const { data, error } = await supabase.from('rosters').update({ data: roster }).eq('id', true).select('id');
  if (error) throw fromPostgrestError(error);
  if (!data.length) throw new ApiError(403, { code: 'FORBIDDEN', message: '명단을 바꿀 권한이 없어요.' });
}

/** RLS 에 막히거나 이미 지워진 글이면 오류 없이 0행이 바뀐다 → 실패로 알린다. */
function requireRow(rows: unknown[] | null): void {
  if (!rows?.length) {
    throw new ApiError(404, { code: 'NOTICE_NOT_FOUND', message: '공지를 바꾸지 못했어요. 이미 지워졌거나 권한이 없어요.' });
  }
}

/** id 가 있으면 수정, 없으면 새 글. 작성자는 DB 트리거가 채운다. */
export async function saveNotice(id: number | null, input: NoticeInput): Promise<void> {
  const row = { ...input, title: input.title.trim(), body: input.body.trim() };
  const table = supabase.from('notices');
  const { data, error } = await (id === null ? table.insert(row) : table.update(row).eq('id', id)).select('id');
  if (error?.code === '23505') {
    throw new ApiError(409, { code: 'DUPLICATE_WEEK', message: '그 주의 주간 공지가 이미 있어요. 목록에서 수정해 주세요.' });
  }
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

export async function deleteNotice(id: number): Promise<void> {
  const { data, error } = await supabase.from('notices').delete().eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}
