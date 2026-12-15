import { ApiError, fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';
import type { UserResponse } from './auth';

interface ProfileRow {
  id: string;
  name: string;
  cohort: string | null;
  role: UserResponse['role'];
  permissions: UserResponse['permissions'];
  must_change_password: boolean;
  officer?: string | null;
  care_role?: string | null;
  care_dept?: string | null;
  created_at: string;
}

/** 로그인한 회원 정보. 세션이 없으면 401(화면이 "로그인 전"으로 처리). */
export async function getMe(): Promise<UserResponse> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new ApiError(401, { code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' });
  const { data, error } = await supabase.from('profiles')
    .select('*')
    .eq('id', session.user.id)
    .single<ProfileRow>();
  if (error) throw fromPostgrestError(error);
  return {
    id: data.id, name: data.name, cohort: data.cohort,
    role: data.role, permissions: data.permissions, 
    titles: { officer: data.officer ?? null, careRole: data.care_role ?? null, careDept: data.care_dept ?? null },
    mustChangePassword: data.must_change_password, createdDate: data.created_at,
  };
}

export interface MyInfo {
  birthday: string | null; // MM-DD
  mealTeam: string | null;
  mealLeader?: boolean; // 식조장
}

/** 명단(rosters)에서 내 이름으로 찾은 생일·식조. */
export async function getMyInfo(): Promise<MyInfo> {
  const { data, error } = await supabase.rpc('my_info');
  if (error) throw fromPostgrestError(error);
  return data as MyInfo;
}

/** 첫 로그인(초기 비밀번호 상태)이면 currentPassword 는 null. 성공하면 이 기기만 로그인 유지, 다른 기기는 로그아웃된다(DB 함수가 다른 세션을 지운다). */
export async function changePassword(currentPassword: string | null, newPassword: string): Promise<void> {
  const { error } = await supabase.rpc('change_password', {
    current_password: currentPassword, new_password: newPassword,
  });
  if (error) throw fromPostgrestError(error);
}
