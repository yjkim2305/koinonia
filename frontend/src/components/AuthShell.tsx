import type { ReactNode } from 'react';

/**
 * 로그인·가입·비밀번호 재설정이 함께 쓰는 틀.
 * 은은한 그라데이션 배경 위에 반투명 카드 한 장 — 카드 제목(h1) 아래 금빛 짧은 선, 설명, 폼 순.
 * footer 는 카드 밖 아래에 놓이는 안내 문구.
 */
export default function AuthShell({ title, sub, children, footer }: {
  title: string;
  sub?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="auth2">
      <div className="auth2-bg" aria-hidden="true" />
      <header className="auth2-header">
        <div className="auth2-brand">코이노니아</div>
        <div className="auth2-tag">함께 먹고, 나누고, 섬기는 공동체</div>
      </header>
      <main className="auth2-main">
        <div className="auth2-card">
          <div className="auth2-head">
            <h1 className="auth2-title">{title}</h1>
            <div className="auth2-rule" aria-hidden="true" />
            {sub && <p className="auth2-sub">{sub}</p>}
          </div>
          {children}
        </div>
        {footer && <div className="auth2-footer">{footer}</div>}
      </main>
    </div>
  );
}
