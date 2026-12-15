/**
 * 복사·공유 유틸. 성경 구절을 카톡 등으로 넘길 때 쓴다.
 *
 * 모바일에서는 OS 공유 시트(navigator.share)가 가장 자연스럽고,
 * 데스크톱·인앱 브라우저처럼 공유 시트가 없는 환경에서는 클립보드 복사로 떨어진다.
 */

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * 클립보드 복사. HTTPS/localhost 가 아니면 navigator.clipboard 자체가 없어
 * (LAN 으로 접속한 폰에서 흔하다) execCommand 폴백을 쓴다.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 권한 거부 등 → 아래 폴백으로
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    // 화면 밖에 두되 focus 가능해야 복사가 먹는다. display:none 이면 실패한다.
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.setAttribute('readonly', '');
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * OS 공유 시트를 띄우고, 없으면 클립보드로 복사한다.
 * 사용자가 공유 시트를 닫은 경우(AbortError)는 실패가 아니라 'cancelled' — 토스트를 띄우면 안 된다.
 *
 * <b>title 을 받지 않는다.</b> navigator.share 에 title 을 넘기면 카톡 등 받는 앱이
 * 본문 앞에 "제목 - " 을 붙여버린다. 우리 문구는 이미 끝에 출처를 달고 있어서
 * "창세기 1장 - …본문… — 창세기 1장 7절" 처럼 주소가 두 번 나온다.
 * 보낼 내용은 text 하나로 완결시킬 것.
 */
export async function shareText(text: string): Promise<ShareOutcome> {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // 공유 실패(권한·미지원 등) → 복사로 폴백
    }
  }
  return (await copyText(text)) ? 'copied' : 'failed';
}
