import { useRef, useState, type ReactNode } from 'react';
import { DialogCtx, type DialogApi, type Tone } from './dialog';
import Modal, { CopyField } from '../components/Modal';
import { ApiError, getErrorMessage } from '../api/client';

interface DialogState {
  kind: 'alert' | 'confirm' | 'error' | 'password';
  title?: string;
  message?: ReactNode;
  tone?: Tone;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  password?: string;
  code?: string;
  status?: number;
}


export function DialogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DialogState | null>(null);
  const resolverRef = useRef<((v: unknown) => void) | null>(null);

  const settle = (val: unknown) => {
    const r = resolverRef.current;
    resolverRef.current = null;
    setState(null);
    r?.(val);
  };

  const api: DialogApi = {
    alert: (o) => new Promise((res) => { resolverRef.current = () => res(); setState({ kind: 'alert', ...o }); }),
    confirm: (o) => new Promise<boolean>((res) => {
      resolverRef.current = (v) => res(v as boolean);
      setState({ kind: 'confirm', confirmText: '확인', cancelText: '취소', ...o });
    }),
    error: (err, title) => new Promise((res) => {
      resolverRef.current = () => res();
      const code = err instanceof ApiError ? err.code : undefined;
      const status = err instanceof ApiError ? err.status : undefined;
      setState({ kind: 'error', title: title ?? '문제가 발생했어요', message: getErrorMessage(err), code, status });
    }),
    password: (o) => new Promise((res) => { resolverRef.current = () => res(); setState({ kind: 'password', title: '완료', ...o }); }),
  };

  // 오버레이/Esc/X 로 닫을 때: confirm 은 false, 나머지는 그냥 닫힘
  const onClose = () => settle(state?.kind === 'confirm' ? false : undefined);

  return (
    <DialogCtx.Provider value={api}>
      {children}
      <Modal open={!!state} title={state?.title} onClose={onClose}>
        {state?.kind === 'error' && (
          <>
            <p className="modal-text modal-text-danger">{state.message}</p>
            {(state.code || state.status) && (
              <p className="modal-meta">
                {state.code && <span className="modal-code">{state.code}</span>}
                {state.status != null && <span> · HTTP {state.status}</span>}
              </p>
            )}
            <div className="modal-actions">
              <button className="btn btn-primary" onClick={() => settle(undefined)}>닫기</button>
            </div>
          </>
        )}

        {state?.kind === 'alert' && (
          <>
            {state.message && <p className={`modal-text${state.tone === 'success' ? ' modal-text-success' : ''}`}>{state.message}</p>}
            <div className="modal-actions">
              <button className="btn btn-primary" onClick={() => settle(undefined)}>확인</button>
            </div>
          </>
        )}

        {state?.kind === 'confirm' && (
          <>
            {state.message && <p className="modal-text">{state.message}</p>}
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => settle(false)}>{state.cancelText}</button>
              <button className={`btn ${state.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => settle(true)}>{state.confirmText}</button>
            </div>
          </>
        )}

        {state?.kind === 'password' && (
          <>
            {state.message && <p className="modal-text">{state.message}</p>}
            {state.password && <CopyField value={state.password} />}
            <div className="modal-actions">
              <button className="btn btn-primary" onClick={() => settle(undefined)}>닫기</button>
            </div>
          </>
        )}
      </Modal>
    </DialogCtx.Provider>
  );
}
