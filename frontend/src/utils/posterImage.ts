/**
 * 포스터 DOM → PNG. 포스터 글꼴(SUIT)과 변환 라이브러리는 이 기능을 쓸 때만 받는다.
 */
const SUIT_URL = 'https://cdn.jsdelivr.net/gh/sun-typeface/SUIT@2/fonts/variable/woff2/SUIT-Variable.woff2';
const INTER_CSS = 'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@200..700&display=swap';

async function fetchFont(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('글꼴을 받지 못했어요. 인터넷 연결을 확인해 주세요.');
  return res;
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error('글꼴을 읽지 못했어요.'));
    r.readAsDataURL(blob);
  });
}

let fontCss: Promise<string> | null = null;

/** 이미지 안에 심을 @font-face. 화면에도 등록해야 줄바꿈 계산이 이미지와 같아진다. */
function loadFontCss(): Promise<string> {
  if (fontCss) return fontCss;
  const loading = (async () => {
    const [suit, css] = await Promise.all([
      fetchFont(SUIT_URL).then(r => r.blob()).then(toDataUrl),
      fetchFont(INTER_CSS).then(r => r.text()),
    ]);
    // 숫자·영문만 쓰므로 마지막(latin) 조각만 있으면 된다.
    const interUrl = [...css.matchAll(/url\((https:[^)]+)\)/g)].at(-1)?.[1];
    if (!interUrl) throw new Error('글꼴을 받지 못했어요.');
    const inter = await fetchFont(interUrl).then(r => r.blob()).then(toDataUrl);
    const faces = [
      { family: 'SUIT Variable', weight: '100 900', url: suit },
      { family: 'Inter Tight', weight: '200 700', url: inter },
    ];
    for (const f of faces) {
      document.fonts.add(await new FontFace(f.family, `url(${f.url})`, { weight: f.weight }).load());
    }
    return faces.map(f => `@font-face{font-family:'${f.family}';font-weight:${f.weight};src:url(${f.url}) format('woff2');}`).join('\n');
  })();
  fontCss = loading;
  loading.catch(() => { fontCss = null; });
  return loading;
}

/**
 * 변환 라이브러리는 계산된 폭을 그대로 박아 넣는다. 소수점 반올림으로 폭이 모자라면 글자가 다음 줄로 밀려
 * 아래 칸과 겹치므로 1px 여유를 준다(안쪽부터 넓혀야 바깥이 따라 넓어진다).
 */
function addWidthSlack(node: HTMLElement): void {
  const items = node.querySelectorAll<HTMLElement>('.org, .t, .meta, .mi, .mi > span, .n, .k, .tk, .nm, .dt, .bh > span, .hb, .foot > span, .tag');
  // 모달이 커지며 열리는 중에 재면 폭이 줄어 나온다 → 실제 배율로 되돌린다
  const scale = node.getBoundingClientRect().width / node.offsetWidth || 1;
  for (const el of [...items].reverse()) {
    el.style.width = `${Math.ceil(el.getBoundingClientRect().width / scale) + 1}px`;
    el.style.maxWidth = '100%';
  }
}

/** 최신 사파리의 corner-*-shape 와 논리 방향 radius 를 함께 복사하면 둥근 모서리가 사라진다 → 뺀다. */
function copiedProperties(node: HTMLElement): string[] {
  return Array.from(getComputedStyle(node)).filter(name => !/^corner-|^border-(start|end)-(start|end)-radius$/.test(name));
}

export async function posterToPng(node: HTMLElement): Promise<Blob> {
  const [{ toBlob }, fontEmbedCSS] = await Promise.all([import('html-to-image'), loadFontCss()]);
  await document.fonts.ready;
  addWidthSlack(node);
  const { offsetWidth: width, offsetHeight: height } = node;
  // 아이폰 캔버스 한도(약 1,600만 화소)를 넘지 않게.
  const pixelRatio = Math.min(2, Math.sqrt(16_000_000 / (width * height)));
  const options = { fontEmbedCSS, pixelRatio, width, height, backgroundColor: '#F5F3EE', includeStyleProperties: copiedProperties(node) };
  // 사파리는 첫 번째 변환에서 글꼴이 빠질 수 있어 한 번 버리고 다시 그린다.
  if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) await toBlob(node, options);
  const blob = await toBlob(node, options);
  if (!blob) throw new Error('이미지를 만들지 못했어요. 다시 시도해 주세요.');
  return blob;
}
