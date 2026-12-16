import { fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

/** 이 조에서 나는: 모든 조 관리(MANAGER), 우리 조 관리(LEADER), 조원, 해당 없음(null). */
export type MealRole = 'MANAGER' | 'LEADER' | 'MEMBER' | null;

export interface MealTeamInfo { team: string; leader: string; members: string[]; role: MealRole }
export interface Meal {
  id: number;
  team: string;
  date: string;
  note: string;
  role: MealRole;
  dishes: Record<string, string>; // 이름 → 반찬
}
export interface MealBoard {
  me: string;
  teams: MealTeamInfo[];
  candidates: string[]; // 아직 조가 없는 사람. 편성할 수 있는 사람에게만 온다
  meals: Meal[];
}

export const canManage = (role: MealRole) => role === 'MANAGER' || role === 'LEADER';

/** 누가 무엇을 할 수 있는지는 DB 함수가 다시 확인한다. */
async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw fromPostgrestError(error);
  return data as T;
}

export const getMealBoard = () => rpc<MealBoard>('meal_board');
export const saveTeam = (t: { team: string; members: string[]; leader: string }) =>
  rpc<void>('meal_save_team', { p_team: t.team, p_members: t.members, p_leader: t.leader });
export const saveMeal = (m: { id: number | null; team: string; date: string; note: string }) =>
  rpc<void>('meal_save', { p_id: m.id, p_team: m.team, p_date: m.date, p_note: m.note });
export const deleteMeal = (id: number) => rpc<void>('meal_delete', { p_id: id });
export const setDish = (d: { id: number; name: string; dish: string }) =>
  rpc<void>('meal_set_dish', { p_id: d.id, p_name: d.name, p_dish: d.dish });
