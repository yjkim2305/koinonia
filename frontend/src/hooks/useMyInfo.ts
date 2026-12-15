import { useQuery } from '@tanstack/react-query';
import { can } from '../api/auth';
import { getMyInfo } from '../api/user';
import { useAuth } from '../contexts/auth';

/** 명단에서 찾은 내 생일·식조. */
export function useMyInfo() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['my-info', user?.id], queryFn: getMyInfo, enabled: !!user });
}

/** 식조 메뉴를 볼 수 있는가: 조에 속한 사람, 식조 관리 권한, 관리자. undefined 는 아직 확인 중. */
export function useCanMeals(): boolean | undefined {
  const { user } = useAuth();
  const info = useMyInfo();
  if (can(user, 'MEAL')) return true;
  return info.isPending ? undefined : !!info.data?.mealTeam;
}
