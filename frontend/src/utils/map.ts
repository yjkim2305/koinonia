/** 네이버 지도에서 주소 찾기. 폰은 네이버지도 앱으로 연다. 앱이 없으면 안드로이드는 설치 안내, 아이폰은 모바일 지도가 나온다. */
export function mapUrl(address: string): string {
  const query = encodeURIComponent(address);
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    ? `https://m.map.naver.com/appLink.naver?query=${query}&menu=location&appTargetPage=search&appSchemeName=nmap&app=Y&appmarket=N`
    : `https://map.naver.com/p/search/${query}`;
}
