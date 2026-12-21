import { fromPostgrestError } from './client';
import { supabase } from '../lib/supabase';

/** 성경읽기 현황 한 줄 — 계정이 있는 회원 한 명(관리자 계정은 오지 않는다). chapters 는 권 번호 × 1000 + 장(창 1 = 1001). */
export interface ReadingStatusRow {
  id: string;
  name: string;
  dept: string | null;
  position: string;
  /** 첫 로그인을 마쳤는가. 아직이면 읽은 기록이 있을 수 없다 */
  active: boolean;
  chapters: number[];
  last_chapter: number | null;
  last_read_at: string | null;
}

/** 남의 읽음 기록은 RLS 로 막혀 있어 함수로만 읽는다. 권한(READING_VIEW)이 없으면 빈 목록. */
export async function getReadingStatus(): Promise<ReadingStatusRow[]> {
  const { data, error } = await supabase.rpc('reading_status');
  if (error) throw fromPostgrestError(error);
  return data as ReadingStatusRow[];
}
