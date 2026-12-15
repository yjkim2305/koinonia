import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './contexts/AuthContext';
import { DialogProvider } from './contexts/DialogContext';
import { router } from './routes';
import { applyTheme, loadTheme } from './utils/theme';
import './index.css';

// 첫 그림 전에 테마를 붙인다 — render 뒤로 미루면 다크 사용자가 흰 화면을 한 번 보고 깜빡인다.
applyTheme(loadTheme());

// 데이터 절약: 5분 안에는 다시 받지 않고, 창을 오갈 때마다 새로 받지 않는다.
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60_000, refetchOnWindowFocus: false } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DialogProvider>
          <RouterProvider router={router} />
        </DialogProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
