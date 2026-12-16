/** 네이버 지도에서 주소 찾기. PC 주소를 안드로이드 폰에서 열면 앱 설치 안내로 넘어가므로 폰은 모바일 지도를 바로 연다. */
export function mapUrl(address: string): string {
  const query = encodeURIComponent(address);
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    ? `https://m.map.naver.com/search?query=${query}`
    : `https://map.naver.com/p/search/${query}`;
}
