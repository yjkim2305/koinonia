import { useMutation, useQueryClient } from '@tanstack/react-query';

/** 기관회비와 회계 장부의 저장. 실패해도 새로 받는다 — 다른 사람이 먼저 바꿨을 수 있다. */
export function useDuesMutation<T>(fn: (v: T) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['dues'] }) });
}
