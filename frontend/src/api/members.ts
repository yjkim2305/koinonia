import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

/** 회원 명단 한 줄. profile_id 가 있으면 계정이 있는 회원이고 이름·직분은 관리 화면에서만 바꾼다. */
export interface Member {
  id: number;
  profile_id: string | null;
  name: string;
  dept: string | null;
  position: string;
  birthday: string | null; // 'MM-DD' 또는 'YYYY-MM-DD'
  phone: string;
  address: string;
  note: string;
  updated_by: string;
  updated_at: string;
}
/** 기도제목 화면이 받는 것. 연락처는 들어 있지 않다. */
export type Prayer = Pick<Member, 'id' | 'name' | 'dept' | 'position'> & { prayer: string; can_edit: boolean };
export type MemberInput = Pick<Member, 'name' | 'dept' | 'position' | 'birthday' | 'phone' | 'address' | 'note'>;

/** RLS 에 막히거나 이미 지워졌으면 오류 없이 0행이 바뀐다 → 실패로 알린다. */
function requireRow(rows: unknown[] | null): void {
  if (!rows?.length) throw new ApiError(404, { code: 'MEMBER_NOT_FOUND', message: '바꾸지 못했어요. 이미 지워졌거나 권한이 없어요.' });
}

export async function getMembers(): Promise<Member[]> {
  const { data, error } = await supabase.from('members').select('id, profile_id, name, dept, position, birthday, phone, address, note, updated_by, updated_at').order('name').returns<Member[]>();
  if (error) throw fromPostgrestError(error);
  return data;
}

export async function saveMember({ id, input }: { id: number | null; input: MemberInput }): Promise<void> {
  const row = {
    ...input, name: input.name.replace(/\s/g, ''), position: input.position.trim(),
    phone: input.phone.trim(), address: input.address.trim(), note: input.note.trim(),
  };
  const table = supabase.from('members');
  const { data, error } = await (id === null ? table.insert(row) : table.update(row).eq('id', id)).select('id');
  if (error?.code === '23505') throw new ApiError(409, { code: 'DUPLICATE_MEMBER', message: '같은 이름의 회원이 이미 있어요. 동명이인은 김철수B 처럼 구분해 주세요.' });
  if (error?.code === '23514') throw new ApiError(400, { code: 'INVALID_INPUT', message: '이름(한글·영문·숫자 2~20자)과 생일을 다시 확인해 주세요.' });
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

/** 부 배정. 계정이 있는 회원은 DB 트리거가 profiles 에도 반영한다. */
export async function saveDept({ id, dept }: { id: number; dept: string | null }): Promise<void> {
  const { data, error } = await supabase.from('members').update({ dept }).eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}

/** 기도제목은 권한이 따로라 테이블이 아니라 함수로만 읽고 쓴다. */
export async function getPrayers(): Promise<Prayer[]> {
  const { data, error } = await supabase.rpc('prayer_list');
  if (error) throw fromPostgrestError(error);
  return data as Prayer[];
}

export async function savePrayer({ id, prayer }: { id: number; prayer: string }): Promise<void> {
  if (prayer.length > 5000) throw new ApiError(400, { code: 'INVALID_INPUT', message: '한 사람의 기도제목이 너무 길어요. 조금 줄여 주세요.' });
  const { error } = await supabase.rpc('prayer_save', { p_id: id, p_prayer: prayer });
  if (error) throw fromPostgrestError(error);
}

export async function deleteMember(id: number): Promise<void> {
  const { data, error } = await supabase.from('members').delete().eq('id', id).select('id');
  if (error) throw fromPostgrestError(error);
  requireRow(data);
}
