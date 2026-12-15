import { PASSWORD_HINT, PASSWORD_MIN } from '../api/auth';

interface Props {
  password: string;
  confirm: string;
  onPassword: (v: string) => void;
  onConfirm: (v: string) => void;
  label?: string;
}

/** 새 비밀번호 + 확인. 일치 여부는 부모가 제출 때 본다. */
export default function PasswordFields({ password, confirm, onPassword, onConfirm, label = '비밀번호' }: Props) {
  const mismatch = confirm.length > 0 && password !== confirm;
  return (
    <>
      <div className="form-group">
        <label htmlFor="new-password">{label}</label>
        <input id="new-password" type="password" value={password} onChange={e => onPassword(e.target.value)}
          autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={64} required />
        <span className="form-hint muted">{PASSWORD_HINT}</span>
      </div>
      <div className="form-group">
        <label htmlFor="confirm-password">{label} 확인</label>
        <input id="confirm-password" type="password" value={confirm} onChange={e => onConfirm(e.target.value)}
          autoComplete="new-password" maxLength={64} required aria-invalid={mismatch} />
        {mismatch && <span className="form-hint" style={{ color: 'var(--danger)', fontSize: 12 }}>비밀번호가 서로 달라요.</span>}
      </div>
    </>
  );
}
