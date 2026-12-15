import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

export interface Notice {
  id: number;
  title: string;
  body: string;
  pinned: boolean;
  author_name: string;
  created_at: string;
  updated_at: string;
}

export type NoticeInput = Pick<Notice, 'title' | 'body' | 'pinned'>;

/** 고정 공지 먼저, 그다음 최신순. 다음 글이 있는지 알려고 한 건 더 받는다. */
export async function getNotices(limit: number): Promise<{ items: Notice[]; hasMore: boolean }> {
  const { data, error } = await supabase.from('notices')
    .select('id,title,body,pinned,author_name,created_at,updated_at')
    .order('pinned', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1)
    .returns<Notice[]>();
  if (error) throw fromPostgrestError(error);
  return { items: data.slice(0, limit), hasMore: data.length > limit };
}

/** RLS 에 막히거나 이미 지워진 글이면 오류 없이 0행이 바뀐다 → 실패로 알린다. */
function requireRow(rows: unknown[] | null): void {
  if (!rows?.length) {
    throw new ApiError(404, { code: 'NOTICE_NOT_FOUND', message: '공지를 바꾸지 못했어요. 이미 지워졌거나 권한이 없어요.' });
  }
}

/** id 가 있으면 수정, 없으면 새 글. 작성자는 DB 트리거가 채운다. */
export async function saveNotice(id: number | null, input: NoticeInput): Promise<void> {
  const row = { title: input.title.trim(), body: input.body.trim(), pinned: input.pinned };
  const table = supabase.from('notices');
  const { data, error } = await (id === null ? table.insert(row) : table.update(row).eq('id', id)).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

export async function deleteNotice(id: number): Promise<void> {
  const { data, error } = await supabase.from('notices').delete().eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}
