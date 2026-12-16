import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

export interface PledgeSubmit { name: string; dues: number; special: number }
/** SAVED: 새로 저장, EXISTS: 이미 작정한 금액이 있어 그대로 둠, null: 금액을 적지 않음 */
type Saved = 'SAVED' | 'EXISTS' | null;
export interface PledgeResult { name: string; term: number; dues: Saved; special: Saved }

/** 작정 화면의 이름 찾기. 명단이 통째로 나가지 않게 DB 가 두 글자부터 6명까지만 준다. */
export const NAME_QUERY_MIN = 2;
export async function findPledgeNames(query: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('pledge_names', { p_query: query });
  if (error) throw fromPostgrestError(error);
  return data as string[];
}

/** 로그인하지 않아도 부를 수 있다. */
export async function submitPledge(v: PledgeSubmit): Promise<PledgeResult> {
  const { data, error } = await supabase.rpc('pledge_submit', { p_name: v.name, p_dues: v.dues, p_special: v.special });
  if (error) throw fromPostgrestError(error);
  const { status, ...result } = data as PledgeResult & { status: 'OK' | 'NO_NAME' | 'BUSY' };
  if (status === 'NO_NAME') throw new ApiError(404, { code: status, message: '회원 명단에 없는 이름이에요. 띄어쓰기 말고 글자를 확인해 주세요.' });
  if (status === 'BUSY') throw new ApiError(429, { code: status, message: '지금 작정하는 사람이 많아요. 10분쯤 뒤에 다시 해 주세요.' });
  return result;
}
