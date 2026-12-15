import { type ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface ModalProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  children: ReactNode;
}

/** 화면 중앙에 뜨는 재사용 모달. 오버레이/X/Esc 로 닫힌다. */
export default function Modal({ open, title, onClose, children }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  // document.body 로 포털한다 — .main-content(position:relative; z-index:1)가 쌓임 맥락을 만들어서
  // 그 안에 그리면 z-index 1000 이 부모의 1 안에 갇힌다 → 하단 탭바(.bottom-nav, z-index 100)가
  // 모달 아랫부분(보내기 버튼)을 덮는다. PhotoLightbox 와 같은 이유.
  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          {title && <h3 className="modal-title">{title}</h3>}
          <button className="modal-close" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** 값 + 복사 버튼. 클립보드 API 실패 시 execCommand 폴백. */
export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="copy-field">
      <code className="copy-value">{value}</code>
      <button className="btn btn-secondary btn-sm" onClick={copy}>{copied ? '복사됨 ✓' : '복사'}</button>
    </div>
  );
}
