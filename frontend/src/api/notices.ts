import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';
import { EMPTY_ROSTER, type Roster, type Weekly } from '../lib/weekly';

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
export interface PreviousWeekly { weekly: Weekly; week_date: string }

/** 고정 공지 먼저, 그다음 최신순. 다음 글이 있는지 알려고 한 건 더 받는다. */
export async function getNotices(limit: number): Promise<{ items: Notice[]; hasMore: boolean }> {
  const { data, error } = await supabase.from('notices')
    .select('*')
    .order('pinned', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1)
    .returns<Notice[]>();
  if (error) throw fromPostgrestError(error);
  return { items: data.slice(0, limit), hasMore: data.length > limit };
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
