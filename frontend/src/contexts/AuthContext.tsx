import { useState, useEffect, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AuthContext } from './auth';
import type { UserResponse } from '../api/auth';
import { logout as logoutApi } from '../api/auth';
import { getMe } from '../api/user';
import { supabase } from '../lib/supabase';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    // 저장된 Supabase 세션이 살아 있으면 바로 로그인 상태. 없으면 비로그인.
    // setState 는 비동기 콜백 안에서만 부른다(react-hooks/set-state-in-effect).
    getMe()
      .then(setUser, () => setUser(null))
      .finally(() => setIsLoading(false));

    // 세션이 밖에서 끝난 경우(토큰 갱신 실패 = 관리자 "전체 로그아웃"·비밀번호 재설정, 다른 탭 로그아웃)
    // 화면도 비로그인으로 되돌리고 이전 사람의 캐시를 지운다.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') {
        queryClient.clear();
        setUser(null);
      }
    });
    return () => subscription.unsubscribe();
  }, [queryClient]);

  const refreshUser = async () => {
    try {
      setUser(await getMe());
    } catch {
      setUser(null);
    }
  };

  const logout = async () => {
    try {
      await logoutApi();
    } catch {
      // 서버 호출이 실패해도 화면 상태는 정리한다.
    }
    // 다른 사람이 같은 기기로 로그인할 때 이전 사람의 캐시(읽기표·형광펜)가 보이지 않게.
    queryClient.clear();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        setLoggedIn: (u: UserResponse) => {
          queryClient.clear();
          setUser(u);
        },
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
