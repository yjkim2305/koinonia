import { useState } from 'react';
import { Navigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { canMembers } from '../api/auth';
import { getErrorMessage } from '../api/client';
import { deleteMember, deletePrayer, getMembers, saveMember, savePrayer, type Member, type MemberInput, type Prayer } from '../api/members';
import Icon from '../components/Icons';
import Modal from '../components/Modal';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import { daysToBirthday, DEPT_GROUPS, deptOf, digits, matchMember, memberText, prayersText } from '../lib/members';
import { CARE_DEPTS } from '../lib/titles';
import { todayIso } from '../lib/weekly';
import { copyText } from '../utils/share';

const ALL = '전체';
const BIRTHDAY_DAYS = 30;
const dday = (days: number) => (days === 0 ? '오늘' : `D-${days}`);

function useMemberMutation<T, R>(fn: (v: T) => Promise<R>) {
  const qc = useQueryClient();
  // 실패해도 새로 받는다 — 다른 사람이 먼저 바꿨을 수 있다
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['members'] }) });
}

function CopyButton({ text, label, className = 'btn btn-secondary' }: { text: string; label: string; className?: string }) {
  const [result, setResult] = useState<string | null>(null);
  const copy = async () => {
    setResult(await copyText(text) ? '복사됨 ✓' : '복사 실패');
    setTimeout(() => setResult(null), 1500);
  };
  return <button type="button" className={className} disabled={!text} onClick={() => void copy()}>{result ?? label}</button>;
}

function MemberForm({ member, onSaved, onClose }: { member: Member | null; onSaved: (id: number) => void; onClose: () => void }) {
  const [v, setV] = useState<MemberInput>({
    name: member?.name ?? '', dept: member?.dept ?? null, position: member?.position ?? '', birthday: member?.birthday ?? null,
    phone: member?.phone ?? '', address: member?.address ?? '', note: member?.note ?? '',
  });
  const save = useMemberMutation(saveMember);
  const linked = !!member?.profile_id;
  return (
    <form className="auth-form-stack members-form" onSubmit={e => {
      e.preventDefault();
      save.mutate({ id: member?.id ?? null, input: v }, { onSuccess: onSaved });
    }}>
      {save.isError && <div className="alert alert-error" role="alert">{getErrorMessage(save.error)}</div>}
      <div className="form-group">
        <label htmlFor="m-name">이름</label>
        <input id="m-name" type="text" value={v.name} maxLength={20} disabled={linked} onChange={e => setV({ ...v, name: e.target.value })} autoComplete="off" required />
      </div>
      <div className="member-form-pair">
        <div className="form-group">
          <label htmlFor="m-dept">부</label>
          <select id="m-dept" value={v.dept ?? ''} disabled={linked} onChange={e => setV({ ...v, dept: e.target.value || null })}>
            <option value="">미배정</option>
            {CARE_DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="m-position">직분</label>
          <input id="m-position" type="text" value={v.position} maxLength={40} disabled={linked} onChange={e => setV({ ...v, position: e.target.value })} autoComplete="off" />
        </div>
      </div>
      {linked && <span className="form-hint muted">앱 계정이 있는 회원이라 이름·부·직분은 관리 화면에서 바꿔요.</span>}
      <div className="form-group">
        <label htmlFor="m-phone">전화번호</label>
        <input id="m-phone" type="tel" value={v.phone} maxLength={30} onChange={e => setV({ ...v, phone: e.target.value })} placeholder="010-0000-0000" autoComplete="off" />
      </div>
      <div className="form-group">
        <label htmlFor="m-birthday">생일</label>
        <input id="m-birthday" type="date" min="1900-01-01" max={todayIso()} value={v.birthday ?? ''} onChange={e => setV({ ...v, birthday: e.target.value || null })} />
      </div>
      <div className="form-group">
        <label htmlFor="m-address">집주소</label>
        <input id="m-address" type="text" value={v.address} maxLength={300} onChange={e => setV({ ...v, address: e.target.value })} autoComplete="off" />
      </div>
      <div className="form-group">
        <label htmlFor="m-note">비고</label>
        <textarea id="m-note" rows={2} value={v.note} maxLength={300} onChange={e => setV({ ...v, note: e.target.value })} />
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending || !v.name.trim()}>{save.isPending ? '저장 중...' : '저장'}</button>
      </div>
    </form>
  );
}

function PrayerForm({ memberId, prayer, onClose }: { memberId: number; prayer: Prayer | null; onClose: () => void }) {
  const [content, setContent] = useState(prayer?.content ?? '');
  const save = useMemberMutation(savePrayer);
  return (
    <form className="prayer-form" onSubmit={e => {
      e.preventDefault();
      save.mutate({ id: prayer?.id ?? null, memberId, content }, { onSuccess: onClose });
    }}>
      {save.isError && <div className="alert alert-error" role="alert">{getErrorMessage(save.error)}</div>}
      <textarea aria-label="기도제목" rows={3} maxLength={600} value={content} onChange={e => setContent(e.target.value)} placeholder="기도제목을 적어 주세요" autoFocus required />
      <div className="prayer-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending || !content.trim()}>저장</button>
      </div>
    </form>
  );
}

function MemberDetail({ member: m, today, onEdit, onClose }: { member: Member; today: string; onEdit: () => void; onClose: () => void }) {
  const dialog = useDialog();
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const onError = (e: unknown) => { void dialog.error(e); };
  const removePrayer = useMemberMutation(deletePrayer);
  const removeMember = useMemberMutation(deleteMember);
  const tel = digits(m.phone);
  const query = encodeURIComponent(m.address);

  const confirmPrayer = async (p: Prayer) => {
    if (await dialog.confirm({ title: '기도제목 삭제', message: '이 기도제목을 지울까요? 되돌릴 수 없어요.', confirmText: '삭제', danger: true })) {
      removePrayer.mutate(p.id, { onError });
    }
  };
  const confirmMember = async () => {
    if (await dialog.confirm({ title: '회원 삭제', message: `${m.name} 님의 정보와 기도제목을 모두 지울까요? 되돌릴 수 없어요.`, confirmText: '삭제', danger: true })) {
      removeMember.mutate(m.id, { onSuccess: onClose, onError });
    }
  };

  return (
    <div className="member-detail">
      <p className="member-detail-sub">{[deptOf(m), m.position].filter(Boolean).join(' · ')}</p>
      {(tel || m.address) && (
        <div className="member-quick">
          {tel && <a className="btn btn-primary" href={`tel:${tel}`}>전화</a>}
          {tel && <a className="btn btn-secondary" href={`sms:${tel}`}>문자</a>}
          {m.address && <a className="btn btn-secondary" href={`https://map.naver.com/p/search/${query}`} target="_blank" rel="noreferrer">네이버지도</a>}
          {m.address && <a className="btn btn-secondary" href={`https://map.kakao.com/?q=${query}`} target="_blank" rel="noreferrer">카카오맵</a>}
        </div>
      )}
      <dl className="member-info">
        <div><dt>전화번호</dt><dd>{m.phone || '-'}</dd></div>
        <div><dt>생일</dt><dd>{m.birthday ? `${m.birthday.replaceAll('-', '.')} (${dday(daysToBirthday(m.birthday, today))})` : '-'}</dd></div>
        <div><dt>집주소</dt><dd>{m.address || '-'}</dd>{m.address && <CopyButton text={m.address} label="복사" className="text-btn" />}</div>
        <div><dt>비고</dt><dd>{m.note || '-'}</dd>{m.note && <CopyButton text={m.note} label="복사" className="text-btn" />}</div>
      </dl>

      <div className="block-head">
        <h4 className="section-title">기도제목</h4>
        {editing !== 'new' && <button type="button" className="text-btn" onClick={() => setEditing('new')}>추가</button>}
      </div>
      {m.prayers.length === 0 && editing !== 'new' && <p className="muted">아직 기도제목이 없어요.</p>}
      <ol className="prayer-list">
        {m.prayers.map(p => (
          <li key={p.id}>
            {editing === p.id ? <PrayerForm memberId={m.id} prayer={p} onClose={() => setEditing(null)} /> : (
              <>
                <p>{p.content}</p>
                <button type="button" className="text-btn" onClick={() => setEditing(p.id)}>수정</button>
                <button type="button" className="text-btn danger" disabled={removePrayer.isPending} onClick={() => void confirmPrayer(p)}>삭제</button>
              </>
            )}
          </li>
        ))}
      </ol>
      {editing === 'new' && <PrayerForm memberId={m.id} prayer={null} onClose={() => setEditing(null)} />}

      <div className="modal-actions">
        {!m.profile_id && <button type="button" className="btn btn-secondary living-delete" disabled={removeMember.isPending} onClick={() => void confirmMember()}>삭제</button>}
        <CopyButton text={memberText(m)} label="정보 복사" />
        <button type="button" className="btn btn-primary" onClick={onEdit}>정보 수정</button>
      </div>
    </div>
  );
}

/** 회원관리: 명단·연락처와 부별 기도제목. 회장과 1·2·3부 부장만 보고 쓴다(DB 의 RLS 가 다시 막는다). */
export default function MembersPage() {
  const { user } = useAuth();
  const allowed = canMembers(user);
  const [tab, setTab] = useState<'list' | 'prayers'>('list');
  const [dept, setDept] = useState(ALL);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const [form, setForm] = useState<'new' | 'edit' | null>(null);
  // 개인정보라 화면을 떠나면 캐시에 남기지 않는다(gcTime 0)
  const members = useQuery({ queryKey: ['members'], queryFn: getMembers, staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, enabled: allowed });

  if (!allowed) return <Navigate to="/" replace />;

  const today = todayIso();
  const all = members.data ?? [];
  const groups = DEPT_GROUPS.map(name => ({ name, members: all.filter(m => deptOf(m) === name) })).filter(g => g.members.length > 0);
  const shown = all.filter(m => (dept === ALL || deptOf(m) === dept) && matchMember(m, search));
  const birthdays = all.flatMap(m => (m.birthday ? [{ m, days: daysToBirthday(m.birthday, today) }] : []))
    .filter(b => b.days <= BIRTHDAY_DAYS).sort((a, b) => a.days - b.days);
  const opened = all.find(m => m.id === openId) ?? null;
  const close = () => { setOpenId(null); setForm(null); };

  return (
    <div className="members-page">
      <div className="page-hero"><h1>회원관리</h1></div>
      <div className="segment" role="group" aria-label="보기">
        <button type="button" aria-pressed={tab === 'list'} onClick={() => setTab('list')}>회원</button>
        <button type="button" aria-pressed={tab === 'prayers'} onClick={() => setTab('prayers')}>부별 기도제목</button>
      </div>

      {members.isError && <div className="alert alert-error" role="alert">{getErrorMessage(members.error)}</div>}
      {members.isPending && <div className="muted">불러오는 중...</div>}

      {members.isSuccess && tab === 'list' && (
        <>
          <div className="search-box">
            <Icon name="search" size={18} />
            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="이름·전화·주소·기도제목 검색" aria-label="회원 검색" />
          </div>
          <div className="dept-filter" role="group" aria-label="부">
            {[{ name: ALL, members: all }, ...groups].map(g => (
              <button key={g.name} type="button" aria-pressed={dept === g.name} onClick={() => setDept(g.name)}>{g.name} <span>{g.members.length}</span></button>
            ))}
          </div>

          {birthdays.length > 0 && !search && (
            <section className="block">
              <h2 className="section-title">다가오는 생일</h2>
              <div className="birthday-strip">
                {birthdays.map(({ m, days }) => (
                  <button key={m.id} type="button" onClick={() => setOpenId(m.id)}>
                    <strong>{m.name}</strong> {m.birthday?.slice(5).replace('-', '.')} <span className="birthday-dday">{dday(days)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="block">
            <h2 className="section-title">회원 {shown.length}명</h2>
            <div className="list-card">
              {shown.length === 0 && <div className="list-empty">{all.length ? '찾는 회원이 없어요.' : '아직 등록된 회원이 없어요.'}</div>}
              {shown.map(m => (
                <button key={m.id} type="button" className="member-row" onClick={() => setOpenId(m.id)}>
                  <span className="member-main">
                    <span className="member-name">{m.name}{m.position && <small>{m.position}</small>}</span>
                    <span className="member-sub">{[m.phone, m.address].filter(Boolean).join(' · ') || '연락처 없음'}</span>
                  </span>
                  <span className="member-dept">{deptOf(m)}</span>
                  <Icon name="chevron" size={16} />
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {members.isSuccess && tab === 'prayers' && (
        <>
          {groups.length === 0 && <div className="list-card block"><div className="list-empty">아직 등록된 회원이 없어요.</div></div>}
          {groups.length > 1 && <div className="prayer-copy-all"><CopyButton text={groups.map(g => prayersText(g.name, g.members)).join('\n\n\n')} label="전체 기도제목 복사" /></div>}
          {groups.map(g => (
            <section key={g.name} className="block">
              <div className="block-head">
                <h2 className="section-title">{g.name}<small className="muted">{g.members.filter(m => m.prayers.length).length}/{g.members.length}명 작성</small></h2>
                <CopyButton text={prayersText(g.name, g.members)} label="복사" className="text-btn" />
              </div>
              <div className="list-card">
                {g.members.map(m => (
                  <button key={m.id} type="button" className="prayer-row" onClick={() => setOpenId(m.id)}>
                    <span className="member-name">{m.name}{m.position && <small>{m.position}</small>}</span>
                    {m.prayers.length === 0 && <span className="muted">아직 없어요. 눌러서 적기</span>}
                    {m.prayers.map((p, i) => <span key={p.id} className="prayer-text">{i + 1}. {p.content}</span>)}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </>
      )}

      {tab === 'list' && <button type="button" className="fab" onClick={() => setForm('new')}><Icon name="pencil" size={18} />회원 추가</button>}

      <Modal open={form === 'new' || !!opened} onClose={close}
        title={form === 'new' ? '회원 추가' : form === 'edit' ? '회원 정보 수정' : opened?.name}>
        {form === 'new' || (form === 'edit' && opened)
          ? <MemberForm member={form === 'new' ? null : opened} onClose={() => setForm(null)} onSaved={id => { setForm(null); setOpenId(id); }} />
          : opened && <MemberDetail key={opened.id} member={opened} today={today} onEdit={() => setForm('edit')} onClose={close} />}
      </Modal>
    </div>
  );
}
