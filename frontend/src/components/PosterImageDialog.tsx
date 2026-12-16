import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../api/client';
import type { Weekly } from '../lib/weekly';
import { posterToPng } from '../utils/posterImage';
import WeeklyPoster from './WeeklyPoster';

/**
 * 포스터를 화면 밖에서 1080px 폭으로 그려 PNG 로 바꾸고, 공유·저장 버튼을 보여준다.
 * view: 이미지 대신 화면 크기에 맞는 포스터를 바로 보여 주고, 이미지는 뒤에서 만든다.
 */
export default function PosterImageDialog({ date, weekly, view = false }: { date: string; weekly: Weekly; view?: boolean }) {
  const hidden = useRef<HTMLDivElement>(null);
  const [image, setImage] = useState<{ url: string; file: File } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    let url = '';
    const node = hidden.current?.querySelector<HTMLElement>('.poster-wrap');
    if (!node) return;
    posterToPng(node).then(blob => {
      if (!alive) return;
      url = URL.createObjectURL(blob);
      setImage({ url, file: new File([blob], `주간공지-${date}.png`, { type: 'image/png' }) });
    }, (e: unknown) => { if (alive) setError(getErrorMessage(e)); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [date, weekly]);

  const canShare = !!image && !!navigator.canShare?.({ files: [image.file] });
  const share = () => {
    // 공유 창을 그냥 닫으면 AbortError — 알릴 필요 없다.
    if (image) navigator.share({ files: [image.file] }).catch(() => {});
  };

  return (
    <>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!image && !error && <p className="modal-text">{view ? '공유할 이미지를 준비하는 중이에요...' : '이미지를 만드는 중이에요...'}</p>}
      {image && (
        <div className="poster-actions">
          {canShare && <button type="button" className="btn btn-primary" onClick={share}>공유</button>}
          <a className={`btn ${canShare ? 'btn-secondary' : 'btn-primary'}`} href={image.url} download={image.file.name}>저장</a>
        </div>
      )}
      {view && <div className="poster-view"><WeeklyPoster date={date} weekly={weekly} /></div>}
      {!view && image && <img className="poster-image" src={image.url} alt="주간 공지 이미지" />}
      <div className="poster-offscreen" ref={hidden} aria-hidden="true">
        <WeeklyPoster date={date} weekly={weekly} className="export" />
      </div>
    </>
  );
}
