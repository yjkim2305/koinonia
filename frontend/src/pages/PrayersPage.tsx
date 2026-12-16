import { useState } from 'react';
import { Navigate } from 'react-router';
import { canMembers } from '../api/auth';
import { getErrorMessage } from '../api/client';
import { savePrayer, type Member } from '../api/members';
import Modal from '../components/Modal';
import { useAuth } from '../contexts/auth';
import { useMemberMutation, useMembers } from '../hooks/useMembers';
import { groupByDept, prayersText } from '../lib/members';
import { CARE_DEPTS } from '../lib/titles';
import { copyText } from '../utils/share';

const ALL = '전체';

function CopyButton({ text }: { text: string }) {
  const [result, setResult] = useState<string | null>(null);
  const copy = async () => {
    setResult(await copyText(text) ? '복사됨 ✓' : '복사 실패');
    setTimeout(() => setResult(null), 1500);
  };
  return <button type="button" className="prayer-copy" onClick={() => void copy()}>{result ?? '복사'}</button>;
}

function PrayerForm({ member, onClose }: { member: Member; onClose: () => void }) {
  const [prayer, setPrayer] = useState(member.prayer);
  const save = useMemberMutation(savePrayer);
  return (
    <form className="auth-form-stack" onSubmit={e => { e.preventDefault(); save.mutate({ id: member.id, prayer }, { onSuccess: onClose }); }}>
      {save.isError && <div className="alert alert-error" role="alert">{getErrorMessage(save.error)}</div>}
      <div className="form-group">
        <textarea aria-label="기도제목" rows={7} maxLength={5000} value={prayer} onChange={e => setPrayer(e.target.value)} placeholder="기도제목을 적어 주세요" autoFocus />
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? '저장 중...' : '저장'}</button>
      </div>
    </form>
  );
}

/** 기도제목: 부별로 모아 보고, 누르면 고친다. 볼 수 있는 사람은 회원관리와 같다(DB 의 RLS 가 다시 막는다). */
export default function PrayersPage() {
  const { user } = useAuth();
  const allowed = canMembers(user);
  const [dept, setDept] = useState(ALL);
  const [editing, setEditing] = useState<Member | null>(null);
  const members = useMembers(allowed);

  if (!allowed) return <Navigate to="/" replace />;

  const groups = groupByDept(members.data ?? []).filter(g => dept === ALL || g.name === dept);

  return (
    <div className="members-page">
      <div className="page-hero"><h1>기도제목</h1></div>
      <div className="segment" role="group" aria-label="부">
        {[ALL, ...CARE_DEPTS].map(name => <button key={name} type="button" aria-pressed={dept === name} onClick={() => setDept(name)}>{name}</button>)}
      </div>

      {members.isError && <div className="alert alert-error" role="alert">{getErrorMessage(members.error)}</div>}
      {members.isPending && <div className="muted">불러오는 중...</div>}
      {members.isSuccess && groups.length === 0 && <div className="list-card block"><div className="list-empty">아직 등록된 회원이 없어요.</div></div>}

      {groups.map(g => (
        <section key={g.name} className="block">
          <div className="block-head">
            <h2 className="section-title">{g.name}</h2>
            {g.members.some(m => m.prayer) && <CopyButton text={prayersText(g.name, g.members)} />}
          </div>
          <div className="list-card">
            {g.members.map(m => (
              <button key={m.id} type="button" className="prayer-item" onClick={() => setEditing(m)}>
                <span className="contact-name">{m.name}</span>
                <span className={m.prayer ? 'prayer-text' : 'prayer-text empty'}>{m.prayer || '눌러서 적기'}</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      <Modal open={!!editing} title={editing ? `${editing.name} 기도제목` : undefined} onClose={() => setEditing(null)}>
        {editing && <PrayerForm member={editing} onClose={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}
