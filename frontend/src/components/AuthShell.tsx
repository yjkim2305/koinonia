import type { ReactNode } from 'react';
import { BrandMark } from './Icons';

/**
 * 로그인·첫 비밀번호 화면이 함께 쓰는 틀.
 * 남색 머리 영역 위로 흰 카드가 겹친다 — 카드 제목, 설명, 폼 순. footer 는 카드 아래 안내 상자.
 */
export default function AuthShell({ title, sub, children, footer }: {
  title: string;
  sub?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="auth2">
      <header className="auth2-hero">
        <div className="auth2-inner">
          <div className="auth2-mark"><BrandMark size={50} /></div>
          <div className="auth2-eyebrow">KOINONIA</div>
          <h1>통합관리시스템</h1>
        </div>
      </header>
      <main className="auth2-inner auth2-main">
        <div className="auth2-card">
          <h2 className="auth2-title">{title}</h2>
          {sub && <p className="auth2-sub">{sub}</p>}
          {children}
        </div>
        {footer && <div className="auth2-note">{footer}</div>}
      </main>
      <p className="auth2-org">코이노니아 공동체</p>
    </div>
  );
}
