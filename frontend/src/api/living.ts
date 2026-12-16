import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

/** 리빙박스 물품. need_buy 면 사야 할 것, 아니면 지금 있는 것. 수량은 관리하지 않는다. */
export interface LivingItem {
  id: number;
  name: string;
  need_buy: boolean;
  note: string;
  updated_by: string;
  updated_at: string;
}
export type LivingInput = Pick<LivingItem, 'name' | 'need_buy' | 'note'>;

/** RLS 에 막히거나 이미 지워졌으면 오류 없이 0행이 바뀐다 → 실패로 알린다. */
function requireRow(rows: unknown[] | null): void {
  if (!rows?.length) throw new ApiError(404, { code: 'ITEM_NOT_FOUND', message: '물품을 바꾸지 못했어요. 이미 지워졌거나 권한이 없어요.' });
}

export async function getLivingItems(): Promise<LivingItem[]> {
  const { data, error } = await supabase.from('living_items').select('*').order('name').returns<LivingItem[]>();
  if (error) throw fromPostgrestError(error);
  return data;
}

export async function saveLivingItem({ id, input }: { id: number | null; input: LivingInput }): Promise<void> {
  const row = { ...input, name: input.name.trim(), note: input.note.trim() };
  const table = supabase.from('living_items');
  const { data, error } = await (id === null ? table.insert(row) : table.update(row).eq('id', id)).select('id');
  if (error?.code === '23505') throw new ApiError(409, { code: 'DUPLICATE_ITEM', message: '같은 이름의 물품이 이미 있어요.' });
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

/** 다 썼어요(true) / 샀어요(false). */
export async function setNeedBuy({ id, needBuy }: { id: number; needBuy: boolean }): Promise<void> {
  const { data, error } = await supabase.from('living_items').update({ need_buy: needBuy }).eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

export async function deleteLivingItem(id: number): Promise<void> {
  const { data, error } = await supabase.from('living_items').delete().eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}
