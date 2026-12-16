import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

export interface DuesAccount { bank: string; number: string; holder: string }
export interface DuesMember { id: number; name: string; dept: string | null; position: string; monthly: number | null } // monthly: 월 작정액
export interface DuesTransfer { id: number; date: string; amount: number; note: string }
export interface DuesDeposit extends DuesTransfer { memberId: number | null; name: string } // 지운 회원이면 memberId 가 null
export interface DuesBoard {
  canEdit: boolean;
  account: DuesAccount | null;
  carry: number; // 지난 회기까지 통장에 남은 돈
  members: DuesMember[];
  deposits: DuesDeposit[];
  transfers: DuesTransfer[];
}
export type EntryKind = 'deposits' | 'transfers';
export interface EntryInput { date: string; amount: number; note: string; memberId?: number } // memberId 는 입금만

/** RLS 에 막히거나 이미 지워졌으면 오류 없이 0행이 바뀐다 → 실패로 알린다. */
function requireRow({ data, error }: { data: unknown[] | null; error: { message: string; code?: string } | null }): void {
  if (error?.code === '23514') throw new ApiError(400, { code: 'INVALID_INPUT', message: '금액이나 계좌번호를 다시 확인해 주세요.' });
  if (error) throw fromPostgrestError(error);
  if (!data?.length) throw new ApiError(404, { code: 'DUES_NOT_FOUND', message: '바꾸지 못했어요. 이미 지워졌거나 권한이 없어요.' });
}

export async function getDuesBoard(term: number): Promise<DuesBoard> {
  const { data, error } = await supabase.rpc('dues_board', { p_term: term });
  if (error) throw fromPostgrestError(error);
  return data as DuesBoard;
}

export async function saveDuesAccount(a: DuesAccount): Promise<void> {
  requireRow(await supabase.from('dues_account').upsert({ id: true, bank: a.bank.trim(), number: a.number.trim(), holder: a.holder.trim() }).select('id'));
}

/** monthly 가 0 이면 작정을 지운다. */
export async function savePledge({ term, memberId, monthly }: { term: number; memberId: number; monthly: number }): Promise<void> {
  const table = supabase.from('dues_pledges');
  requireRow(await (monthly > 0
    ? table.upsert({ term, member_id: memberId, monthly }).select('term')
    : table.delete().eq('term', term).eq('member_id', memberId).select('term')));
}

export async function saveEntry({ kind, id, input }: { kind: EntryKind; id: number | null; input: EntryInput }): Promise<void> {
  const row = { date: input.date, amount: input.amount, note: input.note.trim(), ...(input.memberId && { member_id: input.memberId }) };
  const table = supabase.from(`dues_${kind}`);
  requireRow(await (id === null ? table.insert(row) : table.update(row).eq('id', id)).select('id'));
}

export async function deleteEntry({ kind, id }: { kind: EntryKind; id: number }): Promise<void> {
  requireRow(await supabase.from(`dues_${kind}`).delete().eq('id', id).select('id'));
}
