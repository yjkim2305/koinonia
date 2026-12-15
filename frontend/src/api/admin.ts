import { fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';
import type { Titles } from '../lib/titles';
import type { Permission, Role } from './auth';

export interface AdminUser {
  id: string;
  name: string;
  cohort: string | null;
  role: Role;
  permissions: Permission[];
  titles?: Titles;
  mustChangePassword: boolean;
  createdDate: string;
  locked: boolean;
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

export interface NewMember { name: string; password: string; titles: Titles }

/** 하나라도 잘못되면 아무도 등록되지 않는다. */
export const createUsers = (users: NewMember[]) => rpc<number>('admin_create_users', { users });

export const setTitles = (id: string, titles: Titles) =>
  rpc<void>('admin_set_titles', { user_id: id, titles });

export const resetPassword = (id: string, password: string) =>
  rpc<void>('admin_reset_password', { user_id: id, initial_password: password });

export const deleteUser = (id: string) => rpc<void>('admin_delete_user', { user_id: id });

export const logoutAll = (id: string) => rpc<void>('admin_logout_all', { user_id: id });
