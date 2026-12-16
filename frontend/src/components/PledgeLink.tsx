import { useState } from 'react';
import { copyText } from '../utils/share';

/** 회비 작정서: 로그인 없이 여는 회비 작정 화면(/pledge)의 주소. 복사해 단톡방 등에 보낸다. */
export default function PledgeLink() {
  const url = `${window.location.origin}${import.meta.env.BASE_URL}pledge`;
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async () => {
    setCopied(await copyText(url) ? '복사됨 ✓' : '복사 실패');
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <section className="block">
      <h2 className="section-title">회비 작정서</h2>
      <div className="list-card pledge-url">
        <a href={url} target="_blank" rel="noreferrer">{url}</a>
        <button type="button" className="btn btn-secondary" onClick={() => void copy()}>{copied ?? '주소 복사'}</button>
        <span>로그인 없이 기관회비와 특별회비를 작정하는 주소예요.</span>
      </div>
    </section>
  );
}
