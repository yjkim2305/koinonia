import { useState } from 'react';
import { Navigate } from 'react-router';
import { canMembers } from '../api/auth';
import { getErrorMessage } from '../api/client';
import { deleteMember, saveDept, saveMember, type Member, type MemberInput } from '../api/members';
import Icon from '../components/Icons';
import Modal from '../components/Modal';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import { useMemberMutation, useMembers } from '../hooks/useMembers';
import { ALL_DEPTS, daysToBirthday, digits, groupByDept, isDeptLocked, matchMember, NO_DEPT, parseBirthday } from '../lib/members';
import { CARE_DEPTS } from '../lib/titles';
import { todayIso } from '../lib/weekly';

const BIRTHDAY_DAYS = 14; // 이 안에 생일이면 목록에 표시한다

function MemberForm({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const dialog = useDialog();
  const [v, setV] = useState<MemberInput>({
    name: member?.name ?? '', dept: member?.dept ?? null, position: member?.position ?? '', birthday: member?.birthday ?? null,
    phone: member?.phone ?? '', address: member?.address ?? '', note: member?.note ?? '',
  });
  const [birthday, setBirthday] = useState(member?.birthday?.replaceAll('-', '.') ?? '');
  const [badBirthday, setBadBirthday] = useState(false);
  const save = useMemberMutation(saveMember);
  const remove = useMemberMutation(deleteMember);
  const error = save.error ?? remove.error;
  const busy = save.isPending || remove.isPending;
  const linked = !!member?.profile_id;

  const confirmRemove = async (target: Member) => {
    if (await dialog.confirm({ title: '회원 삭제', message: `${target.name} 님을 명단에서 지울까요? 되돌릴 수 없어요.`, confirmText: '삭제', danger: true })) {
      remove.mutate(target.id, { onSuccess: onClose });
    }
  };

  return (
    <form className="auth-form-stack" onSubmit={e => {
      e.preventDefault();
      const parsed = parseBirthday(birthday);
      setBadBirthday(parsed === undefined);
      if (parsed !== undefined) save.mutate({ id: member?.id ?? null, input: { ...v, birthday: parsed } }, { onSuccess: onClose });
    }}>
      {error && <div className="alert alert-error" role="alert">{getErrorMessage(error)}</div>}
      {linked ? <p className="form-hint muted">이름·직분은 관리 화면에서 바꿔요.</p> : (
        <>
          <div className="form-group">
            <label htmlFor="m-name">이름</label>
            <input id="m-name" type="text" value={v.name} maxLength={20} onChange={e => setV({ ...v, name: e.target.value })} autoComplete="off" required />
          </div>
          <div className="contact-form-pair">
            <div className="form-group">
              <label htmlFor="m-dept">부</label>
              <select id="m-dept" value={v.dept ?? ''} onChange={e => setV({ ...v, dept: e.target.value || null })}>
                <option value="">미배정</option>
                {CARE_DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="m-position">직분</label>
              <input id="m-position" type="text" value={v.position} maxLength={40} onChange={e => setV({ ...v, position: e.target.value })} autoComplete="off" />
            </div>
          </div>
        </>
      )}
      <div className="form-group">
        <label htmlFor="m-phone">전화번호</label>
        <input id="m-phone" type="tel" value={v.phone} maxLength={30} onChange={e => setV({ ...v, phone: e.target.value })} placeholder="010-0000-0000" autoComplete="off" />
      </div>
      <div className="form-group">
        <label htmlFor="m-birthday">생일</label>
        <input id="m-birthday" type="text" value={birthday} maxLength={10} onChange={e => setBirthday(e.target.value)} placeholder="12.09" autoComplete="off" aria-invalid={badBirthday} />
        {badBirthday && <span className="field-error" role="alert">생일을 12.09 또는 1980.12.09 처럼 써 주세요.</span>}
      </div>
      <div className="form-group">
        <label htmlFor="m-address">주소</label>
        <input id="m-address" type="text" value={v.address} maxLength={300} onChange={e => setV({ ...v, address: e.target.value })} autoComplete="off" />
      </div>
      <div className="form-group">
        <label htmlFor="m-note">메모</label>
        <input id="m-note" type="text" value={v.note} maxLength={300} onChange={e => setV({ ...v, note: e.target.value })} autoComplete="off" />
      </div>
      <div className="modal-actions">
        {member && !linked && <button type="button" className="btn btn-secondary living-delete" disabled={busy} onClick={() => void confirmRemove(member)}>삭제</button>}
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={busy || !v.name.trim()}>{save.isPending ? '저장 중...' : '저장'}</button>
      </div>
    </form>
  );
}

/** 회원 한 명. 연락처는 늘 보이고, 누르면 부 배정·문자·지도·수정이 펼쳐진다. 전화는 오른쪽 버튼으로 바로 건다. */
function MemberItem({ member: m, today, open, onToggle, onEdit }: {
  member: Member; today: string; open: boolean; onToggle: () => void; onEdit: () => void;
}) {
  const dialog = useDialog();
  const assign = useMemberMutation(saveDept);
  const tel = digits(m.phone);
  const days = m.birthday ? daysToBirthday(m.birthday, today) : null;
  const contact = [m.phone, m.birthday && `생일 ${m.birthday.replaceAll('-', '.')}`].filter(Boolean).join(' · ');

  return (
    <div className={`contact-item ${open ? 'open' : ''}`}>
      <div className="contact-row">
        <button type="button" className="contact-toggle" aria-expanded={open} onClick={onToggle}>
          <span className="contact-head">
            <span className="contact-name">{m.name}</span>
            {m.position && <span className="contact-position">{m.position}</span>}
            {days !== null && days <= BIRTHDAY_DAYS && <span className="contact-birthday">{days === 0 ? '오늘 생일' : `생일 D-${days}`}</span>}
          </span>
          {contact && <span className="contact-line">{contact}</span>}
          {m.address && <span className="contact-line">{m.address}</span>}
          {m.note && <span className="contact-line contact-note">{m.note}</span>}
        </button>
        {tel && <a className="contact-call" href={`tel:${tel}`} aria-label={`${m.name} 전화 걸기`}><Icon name="phone" /></a>}
      </div>
      {open && (
        <div className="contact-detail">
          {isDeptLocked(m) ? <p className="form-hint muted">부장·차장의 부는 관리 화면에서 바꿔요.</p> : (
            <div className="segment" role="group" aria-label={`${m.name} 부 배정`}>
              {[null, ...CARE_DEPTS].map(d => (
                <button key={d ?? NO_DEPT} type="button" aria-pressed={m.dept === d} disabled={assign.isPending}
                  onClick={() => { if (m.dept !== d) assign.mutate({ id: m.id, dept: d }, { onError: e => { void dialog.error(e); } }); }}>{d ?? NO_DEPT}</button>
              ))}
            </div>
          )}
          <div className="contact-actions">
            {tel && <a className="btn btn-secondary" href={`sms:${tel}`}>문자</a>}
            {m.address && <a className="btn btn-secondary" href={`https://map.naver.com/p/search/${encodeURIComponent(m.address)}`} target="_blank" rel="noreferrer">지도</a>}
            <button type="button" className="btn btn-secondary" onClick={onEdit}>수정</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** 회원관리: 부별 연락처. 관리자, 회장, 1·2·3부 부장, 체크한 회원만 보고 쓴다(DB 의 RLS 가 다시 막는다). */
export default function MembersPage() {
  const { user } = useAuth();
  const allowed = canMembers(user);
  const [dept, setDept] = useState(ALL_DEPTS);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Member | 'new' | null>(null);
  const members = useMembers(allowed);

  if (!allowed) return <Navigate to="/" replace />;

  const today = todayIso();
  const groups = groupByDept((members.data ?? []).filter(m => matchMember(m, search)), dept);

  return (
    <div className="members-page">
      <div className="page-hero"><h1>회원관리</h1></div>
      <div className="search-box">
        <Icon name="search" size={18} />
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="이름·전화번호 검색" aria-label="회원 검색" />
      </div>
      <div className="segment" role="group" aria-label="부">
        {[ALL_DEPTS, ...CARE_DEPTS].map(name => <button key={name} type="button" aria-pressed={dept === name} onClick={() => setDept(name)}>{name}</button>)}
      </div>

      {members.isError && <div className="alert alert-error" role="alert">{getErrorMessage(members.error)}</div>}
      {members.isPending && <div className="muted">불러오는 중...</div>}
      {members.isSuccess && groups.length === 0 && (
        <div className="list-card block"><div className="list-empty">{search ? '찾는 회원이 없어요.' : '아직 등록된 회원이 없어요.'}</div></div>
      )}

      {groups.map(g => (
        <section key={g.name} className="block">
          <h2 className="section-title">{g.name}<span className="contact-count">{g.members.length}명</span></h2>
          <div className="list-card">
            {g.members.map(m => (
              <MemberItem key={m.id} member={m} today={today} open={openId === m.id}
                onToggle={() => setOpenId(openId === m.id ? null : m.id)} onEdit={() => setEditing(m)} />
            ))}
          </div>
        </section>
      ))}

      <button type="button" className="fab" onClick={() => setEditing('new')}><Icon name="pencil" size={18} />회원 추가</button>

      <Modal open={editing !== null} title={editing === 'new' || !editing ? '회원 추가' : editing.name} onClose={() => setEditing(null)}>
        <MemberForm member={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      </Modal>
    </div>
  );
}
