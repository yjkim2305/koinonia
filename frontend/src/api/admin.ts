import { fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';
import type { InvitePurpose, Permission, Role } from './auth';

export interface AdminUser {
  id: string;
  name: string;
  cohort: string | null;
  role: Role;
  permissions: Permission[];
  createdDate: string;
  locked: boolean;
}

export type InviteStatus = 'ACTIVE' | 'USED_UP' | 'EXPIRED' | 'REVOKED';

export interface Invite {
  id: number;
  purpose: InvitePurpose;
  memo: string | null;
  targetName: string | null;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null; // null = 무제한
  createdAt: string;
  status: InviteStatus;
}

/** 발급 직후에만 받는 코드 원문 — 서버는 해시만 가져 다시 보여줄 수 없다. */
export interface IssuedLink {
  id: number;
  purpose: InvitePurpose;
  code: string;
  expiresAt: string | null; // null = 무제한
}

export function linkUrl(link: IssuedLink): string {
  const path = link.purpose === 'SIGNUP' ? 'signup' : 'reset-password';
  return `${window.location.origin}${import.meta.env.BASE_URL}${path}#${link.code}`;
}

/** 관리 기능은 전부 DB 함수(RPC). 함수 안에서 관리자인지 다시 확인한다. */
async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw fromPostgrestError(error);
  return data as T;
}

export const getUsers = () => rpc<AdminUser[]>('admin_list_users');

export const setPermissions = (id: string, permissions: Permission[]) =>
  rpc<void>('admin_set_permissions', { user_id: id, new_permissions: permissions });

export const createResetLink = (id: string) =>
  rpc<IssuedLink>('admin_create_reset_link', { user_id: id });

export const logoutAll = (id: string) => rpc<void>('admin_logout_all', { user_id: id });

export const getInvites = () => rpc<Invite[]>('admin_list_invites');

/** validDays 를 null 로 보내면 무제한. */
export const createInvite = (data: { memo?: string; maxUses: number; validDays: number | null }) =>
  rpc<IssuedLink>('admin_create_invite', { memo: data.memo ?? null, max_uses: data.maxUses, valid_days: data.validDays });

export const revokeInvite = (id: number) => rpc<void>('admin_revoke_invite', { invite_id: id });
