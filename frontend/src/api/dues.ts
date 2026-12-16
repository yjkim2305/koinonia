import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

export interface DuesAccount { bank: string; holder: string; masked: string } // masked: 뒤 4자리만 보이는 번호
export interface DuesAccountInput { bank: string; number: string; holder: string; password: string } // password: 본인 확인용
export interface DuesMember { id: number; name: string; dept: string | null; position: string; monthly: number | null } // monthly: 월 작정액
export interface DuesTransfer { id: number; date: string; amount: number; note: string }
export type DepositKind = 'DUES' | 'FIRST_HALF' | 'SECOND_HALF'; // 회비, 상반기·하반기 감사예물
export interface DuesDeposit extends DuesTransfer { memberId: number | null; name: string; kind: DepositKind } // 지운 회원이면 memberId 가 null
export interface DuesBoard {
  canEdit: boolean;
  account: DuesAccount | null;
  carry: number; // 지난 회기까지 통장에 남은 돈
  members: DuesMember[];
  deposits: DuesDeposit[];
  transfers: DuesTransfer[];
}
export type EntryKind = 'deposits' | 'transfers';
export interface EntryInput { date: string; amount: number; note: string; memberId?: number; kind?: DepositKind } // memberId, kind 는 입금만

/** RLS 에 막히거나 이미 지워졌으면 오류 없이 0행이 바뀐다 → 실패로 알린다. */
export function requireRow({ data, error }: { data: unknown[] | null; error: { message: string; code?: string } | null }): void {
  if (error?.code === '23514') throw new ApiError(400, { code: 'INVALID_INPUT', message: '금액을 다시 확인해 주세요.' });
  if (error) throw fromPostgrestError(error);
  if (!data?.length) throw new ApiError(404, { code: 'DUES_NOT_FOUND', message: '바꾸지 못했어요. 이미 지워졌거나 권한이 없어요.' });
}

export async function getDuesBoard(term: number): Promise<DuesBoard> {
  const { data, error } = await supabase.rpc('dues_board', { p_term: term });
  if (error) throw fromPostgrestError(error);
  const board = data as DuesBoard;
  // 감사예물 SQL 을 아직 실행하지 않은 DB 는 kind 를 안 준다 → 모두 회비
  return { ...board, deposits: board.deposits.map(d => ({ ...d, kind: d.kind ?? 'DUES' })) };
}

/** 전체 계좌번호. 부를 때마다 DB 에 누가 봤는지 남는다. 캐시에 두지 않는다. */
export async function accountNumber(fn: 'dues_account_number' | 'special_account_number'): Promise<string> {
  const { data, error } = await supabase.rpc(fn);
  if (error) throw fromPostgrestError(error);
  return data as string;
}

export async function saveAccount(fn: 'dues_account_save' | 'special_account_save', a: DuesAccountInput): Promise<void> {
  const { data, error } = await supabase.rpc(fn, { p_bank: a.bank, p_number: a.number, p_holder: a.holder, p_password: a.password });
  if (error?.code === '23514') throw new ApiError(400, { code: 'INVALID_INPUT', message: '은행, 계좌번호, 예금주를 다시 확인해 주세요.' });
  if (error) throw fromPostgrestError(error);
  if (!data) throw new ApiError(400, { code: 'INVALID_CREDENTIALS', message: '비밀번호가 올바르지 않아요.' });
}

export const getDuesAccountNumber = () => accountNumber('dues_account_number');
export const saveDuesAccount = (a: DuesAccountInput) => saveAccount('dues_account_save', a);

/** monthly 가 0 이면 작정을 지운다. */
export async function savePledge({ term, memberId, monthly }: { term: number; memberId: number; monthly: number }): Promise<void> {
  const table = supabase.from('dues_pledges');
  requireRow(await (monthly > 0
    ? table.upsert({ term, member_id: memberId, monthly }).select('term')
    : table.delete().eq('term', term).eq('member_id', memberId).select('term')));
}

/** 여러 명의 작정액을 한 번에. monthly 가 0 인 사람은 작정을 지운다. */
export async function savePledges({ term, rows }: { term: number; rows: { memberId: number; monthly: number }[] }): Promise<void> {
  const table = () => supabase.from('dues_pledges');
  const set = rows.filter(r => r.monthly > 0).map(r => ({ term, member_id: r.memberId, monthly: r.monthly }));
  const clear = rows.filter(r => r.monthly === 0).map(r => r.memberId);
  if (set.length) requireRow(await table().upsert(set).select('term'));
  if (clear.length) requireRow(await table().delete().eq('term', term).in('member_id', clear).select('term'));
}

export async function saveEntry({ kind, id, input }: { kind: EntryKind; id: number | null; input: EntryInput }): Promise<void> {
  const row = { date: input.date, amount: input.amount, note: input.note.trim(), ...(input.memberId && { member_id: input.memberId }), ...(input.kind && { kind: input.kind }) };
  const table = supabase.from(`dues_${kind}`);
  requireRow(await (id === null ? table.insert(row) : table.update(row).eq('id', id)).select('id'));
}

export async function deleteEntry({ kind, id }: { kind: EntryKind; id: number }): Promise<void> {
  requireRow(await supabase.from(`dues_${kind}`).delete().eq('id', id).select('id'));
}
