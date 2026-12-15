import { createContext, useContext, type ReactNode } from 'react';

// 컨텍스트·훅·타입은 Provider(DialogContext.tsx)와 분리 — fast refresh 가 Provider 상태를 날리지 않게.
export type Tone = 'default' | 'success';

export interface AlertOpts { title?: string; message?: ReactNode; tone?: Tone; }
export interface ConfirmOpts { title?: string; message?: ReactNode; confirmText?: string; cancelText?: string; danger?: boolean; }
export interface PasswordOpts { title?: string; message?: ReactNode; password: string; }

export interface DialogApi {
  alert: (o: AlertOpts) => Promise<void>;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  error: (err: unknown, title?: string) => Promise<void>;
  password: (o: PasswordOpts) => Promise<void>;
}

export const DialogCtx = createContext<DialogApi | null>(null);

export function useDialog() {
  const ctx = useContext(DialogCtx);
  if (!ctx) throw new Error('useDialog must be used within DialogProvider');
  return ctx;
}
