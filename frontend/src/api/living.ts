import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

/** 리빙박스 물품. buy_qty 가 0 보다 크면 사야 할 물품이다. */
export interface LivingItem {
  id: number;
  name: string;
  unit: string;
  qty: number;
  buy_qty: number;
  note: string;
  updated_by: string;
  updated_at: string;
}
export type LivingInput = Pick<LivingItem, 'name' | 'unit' | 'qty' | 'buy_qty' | 'note'>;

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
  const row = { ...input, name: input.name.trim(), unit: input.unit.trim() || '개', note: input.note.trim() };
  const table = supabase.from('living_items');
  const { data, error } = await (id === null ? table.insert(row) : table.update(row).eq('id', id)).select('id');
  if (error?.code === '23505') throw new ApiError(409, { code: 'DUPLICATE_ITEM', message: '같은 이름의 물품이 이미 있어요.' });
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

/** 살 것에 담기. 수량은 물품 수정에서 고친다. */
export async function addToBuy(id: number): Promise<void> {
  const { data, error } = await supabase.from('living_items').update({ buy_qty: 1 }).eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

export async function deleteLivingItem(id: number): Promise<void> {
  const { data, error } = await supabase.from('living_items').delete().eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

/** 쓰거나(-) 채운다(+). 더하고 빼기는 DB 가 한다(동시에 눌러도 어긋나지 않게). */
export async function adjustLivingItem({ id, delta }: { id: number; delta: number }): Promise<void> {
  const { error } = await supabase.rpc('living_adjust', { p_id: id, p_delta: delta });
  if (error) throw fromPostgrestError(error);
}

/** 샀어요: 살 수량이 지금 수량으로 넘어간다. */
export async function buyLivingItem(id: number): Promise<void> {
  const { error } = await supabase.rpc('living_bought', { p_id: id });
  if (error) throw fromPostgrestError(error);
}
