import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMembers, getPrayers, savePrayer, type Prayer } from '../api/members';

/** 회원 명단. 개인정보라 화면을 떠나면 캐시에 남기지 않는다(gcTime 0). */
export const useMembers = (enabled: boolean) =>
  useQuery({ queryKey: ['members'], queryFn: getMembers, staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, enabled });

export const usePrayers = (enabled: boolean) =>
  useQuery({ queryKey: ['members', 'prayers'], queryFn: getPrayers, staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, enabled });

export function useMemberMutation<T>(fn: (v: T) => Promise<void>) {
  const qc = useQueryClient();
  // 실패해도 새로 받는다 — 다른 사람이 먼저 바꿨을 수 있다
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['members'] }) });
}

/** 이어서 적을 때 방금 저장한 것이 빠지지 않도록 저장되면 목록에도 바로 넣는다. 새로 받을 때까지 isPending 이다. */
export function useSavePrayer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: savePrayer,
    onSuccess: (_, { id, prayer }) => qc.setQueryData<Prayer[]>(['members', 'prayers'], list => list?.map(m => (m.id === id ? { ...m, prayer } : m))),
    onSettled: () => qc.invalidateQueries({ queryKey: ['members', 'prayers'] }),
  });
}
