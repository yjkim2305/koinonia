import { useQuery } from '@tanstack/react-query';
import { getMyInfo } from '../api/user';
import { useAuth } from '../contexts/auth';

/** 명단에서 찾은 내 생일·식조. */
export function useMyInfo() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['my-info', user?.id], queryFn: getMyInfo, enabled: !!user });
}
