import { createClient, type SupportedStorage } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !anonKey) {
  // 빌드 때 넣는 값 — 없으면 화면이 아무 것도 못 하므로 바로 알린다.
  throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY 가 설정되지 않았습니다.');
}

/*
 * "로그인 유지"를 저장소로 구분한다.
 *  - 유지: localStorage — 브라우저를 껐다 켜도 남는다.
 *  - 유지 안 함: sessionStorage — 탭(브라우저)을 닫으면 사라진다.
 * Supabase 클라이언트는 만들 때 저장소를 하나만 받으므로, 둘 중 하나로 보내는 어댑터를 둔다.
 * 읽을 때는 둘 다 본다(어느 쪽에 저장됐는지 모르는 새로고침 직후를 위해).
 */
const REMEMBER_KEY = 'koinonia.remember';

export function setRememberMe(remember: boolean): void {
  if (remember) localStorage.setItem(REMEMBER_KEY, '1');
  else localStorage.removeItem(REMEMBER_KEY);
}

const pick = (): Storage => (localStorage.getItem(REMEMBER_KEY) ? localStorage : sessionStorage);

const storage: SupportedStorage = {
  getItem: key => sessionStorage.getItem(key) ?? localStorage.getItem(key),
  setItem: (key, value) => {
    const target = pick();
    const other = target === localStorage ? sessionStorage : localStorage;
    other.removeItem(key);
    target.setItem(key, value);
  },
  removeItem: key => {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  },
};

export const supabase = createClient(url, anonKey, {
  auth: {
    storage,
    persistSession: true,
    autoRefreshToken: true,
    // 이메일 링크 로그인을 쓰지 않는다 — 주소의 #(초대 코드)를 세션 토큰으로 오해하지 않게.
    detectSessionInUrl: false,
  },
});

/** 이름 정리: 띄어쓰기 제거 + NFC. DB 의 private.clean_name() 과 같다. */
export function cleanName(name: string): string {
  return name.normalize('NFC').replace(/\s/g, '');
}

/**
 * 이름 → Supabase Auth 이메일. 한글은 이메일에 못 쓰므로 UTF-8 16진수로 바꾼다.
 * DB 의 private.name_email() 과 반드시 같은 결과여야 한다. .invalid 는 예약 도메인이라 메일이 나갈 일이 없다.
 */
export function nameToEmail(name: string): string {
  const bytes = new TextEncoder().encode(cleanName(name).toLowerCase());
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `n${hex}@users.invalid`;
}
