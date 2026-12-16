import { fromAuthError } from './client';
import { supabase, nameToEmail, setRememberMe } from '../lib/supabase';
import { getMe } from './user';
import { PRESIDENT, type Titles } from '../lib/titles';

export type Role = 'ADMIN' | 'MEMBER';

/** 기능별 권한. DB profiles.permissions 의 목록과 같다. ready: false 는 아직 화면이 없는 기능. */
export const PERMISSIONS = [
  { key: 'NOTICE_VIEW', label: '공지 보기', ready: true },
  { key: 'NOTICE', label: '공지 쓰기', ready: true }, // 일반·주간 공지 생성·수정·삭제, 명단 관리
  { key: 'MEAL', label: '식조 관리', ready: true }, // 모든 조. 식조장은 이 권한 없이 자기 조를 관리한다
  { key: 'ACCOUNTING', label: '회계', ready: true }, // 기관회비 보기·쓰기. 회계·부회계 직분은 체크 없이도 쓴다(canDues)
  { key: 'LIVING_BOX', label: '리빙박스 관리', ready: true }, // 물품 보기·등록·살 것. 없으면 메뉴도 안 보인다
  { key: 'MEMBER', label: '회원관리', ready: true }, // 회장과 부장은 체크 없이도 쓴다(canMembers)
  { key: 'MEETING', label: '모임', ready: false },
] as const;
export type Permission = (typeof PERMISSIONS)[number]['key'];

/** 버튼을 보일지 정할 때만 쓴다. 실제 차단은 DB 의 private.can() 이 한다. */
export function can(user: UserResponse | null, permission: Permission): boolean {
  return !!user && (user.role === 'ADMIN' || user.permissions.includes(permission));
}

/** 관리 메뉴: 관리자 계정과 회장. DB 의 private.is_admin() 과 같다. */
export const canAdmin = (user: UserResponse | null) => user?.role === 'ADMIN' || user?.titles.officer === PRESIDENT;

/** 관리자, 회장, 1·2·3부 부장과 따로 체크한 회원. DB 의 private.can_members() 와 같다. */
export const canMembers = (user: UserResponse | null) =>
  canAdmin(user) || can(user, 'MEMBER') || (user?.titles.careRole === '부장' && !!user.titles.careDept);

/** 기관회비 메뉴: 관리자, 회장, 회계·부회계와 따로 체크한 회원. DB 의 private.can_dues() 와 같다. */
export const canDues = (user: UserResponse | null) =>
  canAdmin(user) || can(user, 'ACCOUNTING') || ['회계', '부회계'].includes(user?.titles.officer ?? '');

/** 쓰기 권한이 있으면 볼 수도 있다. */
export const canViewNotices = (user: UserResponse | null) => can(user, 'NOTICE_VIEW') || can(user, 'NOTICE');

/** 권한 하나를 켜고 끈다. 공지 쓰기를 켜면 보기도 켜지고, 보기를 끄면 쓰기도 꺼진다. */
export function togglePermission(list: Permission[], key: Permission): Permission[] {
  if (list.includes(key)) return list.filter(p => p !== key && !(key === 'NOTICE_VIEW' && p === 'NOTICE'));
  return [...new Set<Permission>([...list, key, ...(key === 'NOTICE' ? ['NOTICE_VIEW' as const] : [])])];
}

// DB(private.check_password)와 같은 규칙.
export const PASSWORD_MIN = 10;
export const PASSWORD_HINT = `${PASSWORD_MIN}자 이상. 흔한 비밀번호·이름이 들어간 비밀번호는 안 돼요.`;

export function roleLabel(role: Role | null | undefined): string {
  if (role === 'ADMIN') return '관리자';
  return '회원';
}

export interface UserResponse {
  id: string;   // Supabase Auth 사용자 id(UUID)
  name: string;
  cohort: string | null;
  role: Role;
  permissions: Permission[];
  titles: Titles; // 직분(표시용)
  mustChangePassword: boolean; // 초기 비밀번호 상태 — 바꾸기 전에는 DB 가 모든 데이터를 막는다
  createdDate: string;
}

export interface LoginRequest {
  name: string;
  password: string;
  rememberMe: boolean;
}

/**
 * Supabase Auth 로 로그인. 이름은 nameToEmail() 로 바꿔 보낸다.
 * "로그인 유지"면 localStorage, 아니면 sessionStorage(브라우저를 닫으면 끝)에 세션을 둔다.
 */
export async function login(data: LoginRequest): Promise<UserResponse> {
  setRememberMe(data.rememberMe);
  const { error } = await supabase.auth.signInWithPassword({
    email: nameToEmail(data.name),
    password: data.password,
  });
  if (error) throw fromAuthError(error);
  return getMe();
}

export async function logout(): Promise<void> {
  // 이 기기 세션만 끝낸다. 실패해도 저장된 토큰은 지운다.
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw fromAuthError(error);
}
