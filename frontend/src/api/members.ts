import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

export interface Prayer { id: number; content: string }

/** 회원 명단 한 줄. profile_id 가 있으면 계정이 있는 회원이고 이름·부·직분은 관리 화면에서만 바꾼다. */
export interface Member {
  id: number;
  profile_id: string | null;
  name: string;
  dept: string | null;
  position: string;
  birthday: string | null; // yyyy-mm-dd
  phone: string;
  address: string;
  note: string;
  updated_by: string;
  updated_at: string;
  prayers: Prayer[];
}
export type MemberInput = Pick<Member, 'name' | 'dept' | 'position' | 'birthday' | 'phone' | 'address' | 'note'>;

/** RLS 에 막히거나 이미 지워졌으면 오류 없이 0행이 바뀐다 → 실패로 알린다. */
function requireRow<T>(rows: T[] | null): T {
  if (!rows?.length) throw new ApiError(404, { code: 'MEMBER_NOT_FOUND', message: '바꾸지 못했어요. 이미 지워졌거나 권한이 없어요.' });
  return rows[0];
}

export async function getMembers(): Promise<Member[]> {
  const { data, error } = await supabase.from('members').select('*, prayers:member_prayers(id, content)')
    .order('name').order('id', { referencedTable: 'prayers' }).returns<Member[]>();
  if (error) throw fromPostgrestError(error);
  return data;
}

/** 저장한 회원의 id 를 돌려준다. */
export async function saveMember({ id, input }: { id: number | null; input: MemberInput }): Promise<number> {
  const row = {
    ...input, name: input.name.replace(/\s/g, ''), position: input.position.trim(),
    phone: input.phone.trim(), address: input.address.trim(), note: input.note.trim(),
  };
  const table = supabase.from('members');
  const { data, error } = await (id === null ? table.insert(row) : table.update(row).eq('id', id)).select('id');
  if (error?.code === '23505') throw new ApiError(409, { code: 'DUPLICATE_MEMBER', message: '같은 이름의 회원이 이미 있어요. 동명이인은 김철수B 처럼 구분해 주세요.' });
  if (error?.code === '23514') throw new ApiError(400, { code: 'INVALID_INPUT', message: '이름(한글·영문·숫자 2~20자)과 생일을 다시 확인해 주세요.' });
  if (error) throw fromPostgrestError(error);
  return (requireRow(data) as { id: number }).id;
}

export async function deleteMember(id: number): Promise<void> {
  const { data, error } = await supabase.from('members').delete().eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

/** id 가 없으면 새로 더하고, 있으면 내용을 고친다. */
export async function savePrayer({ id, memberId, content }: { id: number | null; memberId: number; content: string }): Promise<void> {
  const table = supabase.from('member_prayers');
  const text = content.trim();
  const { data, error } = await (id === null ? table.insert({ member_id: memberId, content: text }) : table.update({ content: text }).eq('id', id)).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

export async function deletePrayer(id: number): Promise<void> {
  const { data, error } = await supabase.from('member_prayers').delete().eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}
