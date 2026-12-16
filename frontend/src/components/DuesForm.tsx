import { getErrorMessage } from '../api/client';
import { termOf } from '../lib/dues';
import { todayIso } from '../lib/weekly';

/** 금액 칸. 숫자만 받아 쉼표를 찍어 보여준다. 0 은 빈칸. */
export function MoneyInput({ id, value, onChange, autoFocus, placeholder = '20,000' }: { id: string; value: number; onChange: (n: number) => void; autoFocus?: boolean; placeholder?: string }) {
  return (
    <input id={id} type="text" inputMode="numeric" autoComplete="off" autoFocus={autoFocus} placeholder={placeholder}
      value={value ? value.toLocaleString('ko-KR') : ''} onChange={e => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 9)))} />
  );
}

export function FormActions({ pending, disabled, error, onCancel, onDelete }: {
  pending: boolean; disabled?: boolean; error: unknown; onCancel: () => void; onDelete?: () => void;
}) {
  return (
    <>
      {!!error && <div className="field-error" role="alert">{getErrorMessage(error)}</div>}
      <div className="prayer-editor-actions">
        {onDelete && <button type="button" className="prayer-delete" disabled={pending} onClick={onDelete}>삭제</button>}
        <button type="button" className="btn btn-secondary" disabled={pending} onClick={onCancel}>닫기</button>
        <button type="submit" className="btn btn-primary" disabled={pending || disabled}>{pending ? '저장 중...' : '저장'}</button>
      </div>
    </>
  );
}

/** 회기 넘기기. 다음 회기까지만 미리 볼 수 있다. */
export function TermNav({ term, onChange }: { term: number; onChange: (term: number) => void }) {
  return (
    <div className="dues-term">
      <button type="button" aria-label="지난 회기" onClick={() => onChange(term - 1)}>‹</button>
      <span><b>{term}년 회기</b>{term - 1}.12 ~ {term}.11</span>
      <button type="button" aria-label="다음 회기" disabled={term > termOf(todayIso())} onClick={() => onChange(term + 1)}>›</button>
    </div>
  );
}
