/** 직분. 임원 직분과 영혼관리 직분은 따로 하나씩 가질 수 있다. 목록은 DB(profiles)의 check 와 같다. */
export const OFFICERS = ['회장', '부회장', '총무', '서기', '회계', '부서기', '부회계', '섬김부장', '전도부장'];
/** 관리 메뉴를 쓸 수 있는 직분. 주고 빼는 것은 관리자 계정만 한다. */
export const PRESIDENT = '회장';
export const CARE_ROLES = ['부장', '차장'];
export const CARE_DEPTS = ['1부', '2부', '3부'];

export interface Titles {
  officer: string | null;
  careRole: string | null;
  careDept: string | null; // 영혼관리 부. 직분이 없어도 속할 수 있다
}

export const NO_TITLES: Titles = { officer: null, careRole: null, careDept: null };

export function titleLabels(t: Titles | undefined): string[] {
  if (!t) return [];
  return [t.officer, [t.careDept, t.careRole].filter(Boolean).join(' ')].filter((x): x is string => !!x);
}

/** 직분만. 직분 없이 부에만 속한 회원은 빈 목록. */
export const positionLabels = (t: Titles | undefined) => titleLabels(t?.careRole ? t : t && { ...t, careDept: null });

/**
 * "총무, 1부 부장" → 임원 총무 + 영혼관리 1부 부장. 쉼표 없이 "총무 1부 부장" 도, 부만 "2부" 도 된다.
 * '섬김부장'·'전도부장'은 임원이므로 '부장'보다 먼저 본다. 모르는 직분이거나 같은 종류가 두 번이면 null.
 */
export function parseTitles(text: string): Titles | null {
  const result = { ...NO_TITLES };
  const parts = text.split(',').map(s => s.trim()).filter(Boolean).flatMap(part => {
    const officer = OFFICERS.find(o => part.startsWith(`${o} `));
    return officer ? [officer, part.slice(officer.length).trim()] : [part];
  });
  for (const part of parts) {
    const officer = OFFICERS.find(o => o === part.replace(/\s/g, ''));
    const care = /^([123]부)?\s*(부장|차장)?$/.exec(part);
    if (officer && !result.officer) result.officer = officer;
    else if (!officer && care && !result.careRole && !result.careDept) {
      result.careRole = care[2] ?? null;
      result.careDept = care[1] ?? null;
    } else return null;
  }
  return result;
}
