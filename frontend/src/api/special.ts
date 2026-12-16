import { fromPostgrestError } from './client';
import { accountNumber, requireRow, saveAccount, savePledgesTo, type DuesAccount, type DuesAccountInput, type PledgeInput } from './dues';
import { supabase } from '../lib/supabase';

export interface SpecialMember { id: number; name: string; monthly: number | null } // monthly: 월 작정액
export type SpecialKind = 'SPECIAL' | 'OTHER'; // 특별회비, 다른 용도
export interface SpecialDeposit { id: number; memberId: number | null; name: string; kind: SpecialKind; date: string; amount: number; note: string }
export interface SpecialExpense { id: number; place: string; date: string; amount: number; note: string } // place: 사용한 기관
export interface SpecialBoard {
  canEdit: boolean;
  account: DuesAccount | null;
  carry: number; // 지난 회기까지 쓰고 남은 돈
  members: SpecialMember[];
  deposits: SpecialDeposit[];
  expenses: SpecialExpense[];
}
export type SpecialEntry =
  | { table: 'special_deposits'; row: { member_id: number | null; name: string; kind: SpecialKind; date: string; amount: number; note: string } }
  | { table: 'special_expenses'; row: { place: string; date: string; amount: number; note: string } };

export async function getSpecialBoard(term: number): Promise<SpecialBoard> {
  const { data, error } = await supabase.rpc('special_board', { p_term: term });
  if (error) throw fromPostgrestError(error);
  return data as SpecialBoard;
}

export const getSpecialAccountNumber = () => accountNumber('special_account_number');
export const saveSpecialAccount = (a: DuesAccountInput) => saveAccount('special_account_save', a);

export const saveSpecialPledges = (v: PledgeInput) => savePledgesTo('special_pledges', v);

export async function saveSpecialEntry({ id, entry }: { id: number | null; entry: SpecialEntry }): Promise<void> {
  if (entry.table === 'special_deposits') {
    const table = supabase.from(entry.table);
    return requireRow(await (id === null ? table.insert(entry.row) : table.update(entry.row).eq('id', id)).select('id'));
  }
  const table = supabase.from(entry.table);
  requireRow(await (id === null ? table.insert(entry.row) : table.update(entry.row).eq('id', id)).select('id'));
}

export async function deleteSpecialEntry({ table, id }: { table: SpecialEntry['table']; id: number }): Promise<void> {
  requireRow(await supabase.from(table).delete().eq('id', id).select('id'));
}
