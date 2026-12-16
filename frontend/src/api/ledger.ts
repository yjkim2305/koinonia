import { fromPostgrestError } from './client';
import { requireRow } from './dues';
import { supabase } from '../lib/supabase';

export type Flow = 'income' | 'expense'; // 수입, 지출
export interface LedgerEntry { id: number; date: string; content: string; flow: Flow; amount: number }
export type LedgerInput = Omit<LedgerEntry, 'id'>;
export interface Ledger {
  opening: number; // 전년이월
  openingFixed: boolean; // 직접 적은 전년이월. false 면 지난 회기 장부에서 이어 온 금액
  entries: LedgerEntry[]; // 날짜, 적은 순서
}

export async function getLedger(term: number): Promise<Ledger> {
  const { data, error } = await supabase.rpc('dues_ledger_board', { p_term: term });
  if (error) throw fromPostgrestError(error);
  return data as Ledger;
}

export async function saveLedgerEntry({ id, input }: { id: number | null; input: LedgerInput }): Promise<void> {
  const row = { ...input, content: input.content.trim() };
  const table = supabase.from('dues_ledger');
  requireRow(await (id === null ? table.insert(row) : table.update(row).eq('id', id)).select('id'));
}

export async function deleteLedgerEntry(id: number): Promise<void> {
  requireRow(await supabase.from('dues_ledger').delete().eq('id', id).select('id'));
}

/** 전년이월을 직접 적는다. amount 가 null 이면 지우고 지난 회기에서 이어 온다. */
export async function saveLedgerOpening({ term, amount }: { term: number; amount: number | null }): Promise<void> {
  const table = supabase.from('dues_ledger_openings');
  requireRow(await (amount === null ? table.delete().eq('term', term) : table.upsert({ term, amount })).select('term'));
}
