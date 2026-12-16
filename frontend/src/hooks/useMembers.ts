import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMembers } from '../api/members';

/** 회원 명단. 회원관리와 기도제목 화면이 같이 쓴다. 개인정보라 화면을 떠나면 캐시에 남기지 않는다(gcTime 0). */
export const useMembers = (enabled: boolean) =>
  useQuery({ queryKey: ['members'], queryFn: getMembers, staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, enabled });

export function useMemberMutation<T>(fn: (v: T) => Promise<void>) {
  const qc = useQueryClient();
  // 실패해도 새로 받는다 — 다른 사람이 먼저 바꿨을 수 있다
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['members'] }) });
}
