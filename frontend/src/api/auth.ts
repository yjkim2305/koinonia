import { fromAuthError } from './client';
import { supabase, nameToEmail, setRememberMe } from '../lib/supabase';
import { getMe } from './user';
import { PRESIDENT, type Titles } from '../lib/titles';

export type Role = 'ADMIN' | 'MEMBER';

/**
 * 메뉴별 권한. 직분만으로 열리는 메뉴는 없고 여기서 체크한 것만 쓴다. DB profiles.permissions 의 목록과 같다.
 * 한 메뉴 안에서는 뒤의 권한이 앞의 권한을 포함한다.
 */
export const PERMISSION_MENUS = [
  { menu: '공지', levels: [{ key: 'NOTICE_VIEW', label: '보기' }, { key: 'NOTICE', label: '쓰기' }], hint: '쓰기는 새 공지와 주간 공지를 만들고 고치고 지워요.' },
  { menu: '식조', levels: [{ key: 'MEAL_VIEW', label: '보기' }, { key: 'MEAL_TEAM', label: '우리 조 관리' }, { key: 'MEAL', label: '모든 조 관리' }], hint: '조원은 보기, 식조장은 우리 조 관리를 켜 주세요.' },
  { menu: '리빙박스', levels: [{ key: 'LIVING_BOX', label: '관리' }], hint: '' },
  { menu: '회원관리', levels: [{ key: 'MEMBER', label: '관리' }], hint: '모든 회원의 연락처·생일·주소를 보고 고쳐요. 꼭 필요한 사람만 켜 주세요.' },
  { menu: '기도제목', levels: [{ key: 'PRAYER', label: '모두 수정' }], hint: '끄더라도 누구나 보고 자기 것은 고쳐요.' },
  { menu: '기관회비·회계 장부', levels: [{ key: 'DUES_VIEW', label: '보기' }, { key: 'DUES', label: '관리' }], hint: '보기도 모든 회원의 납부 내역이 보여요. 계좌번호 전체는 관리만 봐요.' },
  { menu: '특별회비', levels: [{ key: 'SPECIAL_VIEW', label: '보기' }, { key: 'SPECIAL', label: '관리' }], hint: '보기도 모든 회원의 납부 내역이 보여요. 계좌번호 전체는 관리만 봐요.' },
] as const;
export type Permission = (typeof PERMISSION_MENUS)[number]['levels'][number]['key'];

const levelsOf = (key: Permission): Permission[] =>
  PERMISSION_MENUS.map(m => m.levels.map(l => l.key as Permission)).find(keys => keys.includes(key)) ?? [];

/** 버튼을 보일지 정할 때만 쓴다. 실제 차단은 DB 의 private.can() 이 한다. 관리자 계정은 모두 쓴다. */
export function can(user: UserResponse | null, permission: Permission): boolean {
  if (!user) return false;
  const levels = levelsOf(permission);
  return user.role === 'ADMIN' || levels.slice(levels.indexOf(permission)).some(k => user.permissions.includes(k));
}

/** 관리 메뉴: 관리자 계정과 회장. DB 의 private.is_admin() 과 같다. */
export const canAdmin = (user: UserResponse | null) => user?.role === 'ADMIN' || user?.titles.officer === PRESIDENT;

/** 권한 하나를 켜고 끈다. 켜면 그 앞의 권한도 켜지고, 끄면 그 뒤의 권한도 꺼진다. 더 쓰지 않는 옛 권한은 빠진다. */
export function togglePermission(list: Permission[], key: Permission): Permission[] {
  const levels = levelsOf(key);
  const on = levels.slice(0, levels.indexOf(key) + (list.includes(key) ? 0 : 1));
  return PERMISSION_MENUS.flatMap(m => m.levels.map(l => l.key as Permission))
    .filter(k => (levels.includes(k) ? on : list).includes(k));
}

/** "공지 보기", "식조 우리 조 관리"처럼 메뉴마다 가장 높은 권한만. */
export const permissionLabels = (list: Permission[]) => PERMISSION_MENUS.flatMap(m => {
  const top = m.levels.filter(l => list.includes(l.key)).at(-1);
  return top ? [`${m.menu} ${top.label}`] : [];
});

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
