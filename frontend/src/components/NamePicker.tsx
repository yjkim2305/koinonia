import { useState } from 'react';

const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
/** 김철수 → ㄱㅊㅅ */
const initials = (name: string) => [...name].map(c => {
  const code = c.charCodeAt(0) - 0xac00;
  return code >= 0 && code < 11172 ? INITIALS[Math.floor(code / 588)] : c;
}).join('');

/** 이름 칸: 일부나 초성으로 회원을 찾아 고르거나, 명단에 없는 이름을 그대로 적는다. unknownHint 는 명단에 없는 이름일 때의 안내. */
export default function NamePicker({ id, names, value, onChange, unknownHint = '회원 명단에 없는 이름이에요. 적은 이름 그대로 저장해요.' }: {
  id: string; names: string[]; value: string; onChange: (name: string) => void; unknownHint?: string;
}) {
  const [open, setOpen] = useState(false);
  const q = value.trim();
  const found = names.includes(q) ? names : names.filter(n => n.includes(q) || initials(n).includes(q));
  return (
    <div className="name-picker">
      <input id={id} type="text" value={value} maxLength={40} placeholder="이름 또는 초성으로 찾기" autoComplete="off" required
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onChange={e => { setOpen(true); onChange(e.target.value); }} />
      {open && found.length > 0 && (
        // 누르는 동안 입력칸이 닫히지 않게 mousedown 을 막는다
        <div className="name-options" onMouseDown={e => e.preventDefault()}>
          {found.map(n => <button key={n} type="button" tabIndex={-1} aria-pressed={n === q} onClick={() => { onChange(n); setOpen(false); }}>{n}</button>)}
        </div>
      )}
      {q && unknownHint && !names.includes(q) && !(open && found.length > 0) && <span className="dues-label">{unknownHint}</span>}
    </div>
  );
}
