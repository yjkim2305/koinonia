import { fromPostgrestError } from './client';
import { accountNumber, requireRow, saveAccount, type DuesAccount, type DuesAccountInput } from './dues';
import { supabase } from '../lib/supabase';

export interface SpecialMember { id: number; name: string; pledge: number | null } // pledge: 이번 회기에 내기로 한 전체 금액
export interface SpecialDeposit { id: number; memberId: number | null; name: string; date: string; amount: number; note: string }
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
  | { table: 'special_deposits'; row: { member_id?: number; date: string; amount: number; note: string } }
  | { table: 'special_expenses'; row: { place: string; date: string; amount: number; note: string } };

export async function getSpecialBoard(term: number): Promise<SpecialBoard> {
  const { data, error } = await supabase.rpc('special_board', { p_term: term });
  if (error) throw fromPostgrestError(error);
  return data as SpecialBoard;
}

export const getSpecialAccountNumber = () => accountNumber('special_account_number');
export const saveSpecialAccount = (a: DuesAccountInput) => saveAccount('special_account_save', a);

/** 여러 명의 작정액을 한 번에. amount 가 0 인 사람은 작정을 지운다. */
export async function saveSpecialPledges({ term, rows }: { term: number; rows: { memberId: number; amount: number }[] }): Promise<void> {
  const table = () => supabase.from('special_pledges');
  const set = rows.filter(r => r.amount > 0).map(r => ({ term, member_id: r.memberId, amount: r.amount }));
  const clear = rows.filter(r => r.amount === 0).map(r => r.memberId);
  if (set.length) requireRow(await table().upsert(set).select('term'));
  if (clear.length) requireRow(await table().delete().eq('term', term).in('member_id', clear).select('term'));
}

export async function saveSpecialEntry({ id, entry }: { id: number | null; entry: SpecialEntry }): Promise<void> {
  const table = supabase.from(entry.table);
  requireRow(await (id === null ? table.insert(entry.row) : table.update(entry.row).eq('id', id)).select('id'));
}

export async function deleteSpecialEntry({ table, id }: { table: SpecialEntry['table']; id: number }): Promise<void> {
  requireRow(await supabase.from(table).delete().eq('id', id).select('id'));
}
