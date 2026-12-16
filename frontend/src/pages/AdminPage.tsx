import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createUsers, deleteUser, getUsers, resetPassword, setPermissions, setTitles,
  type AdminUser, type NewMember,
} from '../api/admin';
import { PERMISSION_MENUS, permissionLabels, roleLabel, togglePermission, type Permission } from '../api/auth';
import { getErrorMessage } from '../api/client';
import Modal from '../components/Modal';
import { CARE_DEPTS, CARE_ROLES, NO_TITLES, OFFICERS, PRESIDENT, parseTitles, titleLabels, type Titles } from '../lib/titles';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';

/** "김철수 1234 총무, 1부 부장" 한 줄에 한 명. 이름, 초기 비밀번호(숫자 4개), 직분(생략 가능). */
function parseMembers(text: string): { members: NewMember[]; badLine: string | null } {
  const members: NewMember[] = [];
  for (const line of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const m = /^(.+?)[\s,]+(\d{4})(?:[\s,]+(.*))?$/.exec(line);
    const titles = m && parseTitles(m[3] ?? '');
    if (!m || !titles) return { members, badLine: line };
    members.push({ name: m[1], password: m[2], titles });
  }
  return { members, badLine: null };
}

function RegisterForm() {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const create = useMutation({
    mutationFn: createUsers,
    onSuccess: count => {
      setText('');
      setMessage({ ok: true, text: `${count}명을 등록했어요. 이름과 핸드폰 뒷자리로 로그인하면 돼요.` });
      return qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: e => setMessage({ ok: false, text: getErrorMessage(e) }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const { members, badLine } = parseMembers(text);
    if (badLine) {
      setMessage({ ok: false, text: `"${badLine}" 줄을 확인해 주세요. "이름 숫자4개 직분" 순서로 쓰고, 직분과 부(1부·2부·3부)가 맞는지 봐 주세요.` });
      return;
    }
    if (members.length === 0) return;
    setMessage(null);
    create.mutate(members);
  };

  return (
    <section className="form-card admin-section">
      <div className="section-title">회원 등록</div>
      {message && <div className={`alert ${message.ok ? 'alert-success' : 'alert-error'}`} role="status">{message.text}</div>}
      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="members">이름, 핸드폰 뒷자리 4개, 직분·부 (한 줄에 한 명)</label>
          <textarea id="members" className="member-input" rows={4} value={text} onChange={e => setText(e.target.value)}
            placeholder={'김철수 1234 총무, 1부 부장\n이영희 5678 2부'} autoComplete="off" spellCheck={false} required />
          <span className="form-hint muted">직분이 없으면 부(1부·2부·3부)만 쓰거나 비워 두고, 임원과 영혼관리 직분이 둘 다 있으면 쉼표로 이어 쓰세요. 동명이인은 김철수B 처럼 구분해 주세요. 처음 로그인하면 비밀번호를 바꾸게 돼요.</span>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={create.isPending || !text.trim()}>
            {create.isPending ? '등록 중...' : '등록'}
          </button>
        </div>
      </form>
    </section>
  );
}

function ResetForm({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const qc = useQueryClient();
  const [pin, setPin] = useState('');
  const reset = useMutation({
    mutationFn: () => resetPassword(user.id, pin),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['admin'] }); onClose(); },
  });
  return (
    <form className="auth-form-stack" onSubmit={e => { e.preventDefault(); reset.mutate(); }}>
      {reset.isError && <div className="alert alert-error" role="alert">{getErrorMessage(reset.error)}</div>}
      <p className="modal-text">{user.name} 님의 모든 기기가 로그아웃되고, 다음 로그인 때 새 비밀번호를 정하게 돼요.</p>
      <div className="form-group">
        <label htmlFor="reset-pin">핸드폰 뒷자리 4개</label>
        <input id="reset-pin" type="text" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={pin}
          onChange={e => setPin(e.target.value.replace(/\D/g, ''))} autoComplete="off" required />
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={reset.isPending || pin.length !== 4}>초기화</button>
      </div>
    </form>
  );
}

function TitlesForm({ user, isRoot, onClose }: { user: AdminUser; isRoot: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [t, setT] = useState<Titles>(user.titles ?? NO_TITLES);
  const save = useMutation({
    mutationFn: () => setTitles(user.id, t),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['admin'] }); onClose(); },
  });
  return (
    <form className="auth-form-stack" onSubmit={e => { e.preventDefault(); save.mutate(); }}>
      {save.isError && <div className="alert alert-error" role="alert">{getErrorMessage(save.error)}</div>}
      <div className="form-group">
        <label htmlFor="officer">임원 직분</label>
        <select id="officer" value={t.officer ?? ''} disabled={!isRoot && user.titles?.officer === PRESIDENT} onChange={e => setT({ ...t, officer: e.target.value || null })}>
          <option value="">없음</option>
          {OFFICERS.map(o => <option key={o} value={o} disabled={!isRoot && o === PRESIDENT}>{o}</option>)}
        </select>
        <span className="form-hint muted">회장은 관리 메뉴를 쓸 수 있어요. 회장 직분은 관리자 계정만 바꿀 수 있어요. 직분을 바꿔도 권한은 그대로이니 권한에서 따로 체크해 주세요.</span>
      </div>
      <div className="form-group">
        <label htmlFor="care-role">영혼관리 직분</label>
        <select id="care-role" value={t.careRole ?? ''} onChange={e => setT({ ...t, careRole: e.target.value || null })}>
          <option value="">없음</option>
          {CARE_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor="care-dept">영혼관리 부</label>
        <select id="care-dept" value={t.careDept ?? ''} onChange={e => setT({ ...t, careDept: e.target.value || null })}>
          <option value="">없음</option>
          {CARE_DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>저장</button>
      </div>
    </form>
  );
}

/** 메뉴별 권한. 누르는 대로 저장한다. */
function PermissionForm({ user, pending, onToggle, onClose }: { user: AdminUser; pending: boolean; onToggle: (key: Permission) => void; onClose: () => void }) {
  return (
    <>
      <div className="perm-menus">
        {PERMISSION_MENUS.map(m => (
          <fieldset key={m.menu} className="perm-menu" disabled={pending}>
            <legend>{m.menu}</legend>
            <div className="perm-list">
              {m.levels.map(l => (
                <label key={l.key} className="perm">
                  <input type="checkbox" checked={user.permissions.includes(l.key)} onChange={() => onToggle(l.key)} />{l.label}
                </label>
              ))}
            </div>
            {m.hint && <span className="form-hint muted">{m.hint}</span>}
          </fieldset>
        ))}
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-primary" onClick={onClose}>닫기</button>
      </div>
    </>
  );
}

export default function AdminPage() {
  const { user: me } = useAuth();
  const isRoot = me?.role === 'ADMIN';
  // 관리자·회장 계정의 초기화·삭제는 관리자 계정만(DB 도 막는다)
  const canTouch = (u: AdminUser) => u.role !== 'ADMIN' && (isRoot || u.titles?.officer !== PRESIDENT);
  const qc = useQueryClient();
  const dialog = useDialog();
  const [resetting, setResetting] = useState<AdminUser | null>(null);
  const [editingTitles, setEditingTitles] = useState<AdminUser | null>(null);
  const [permittingId, setPermittingId] = useState<string | null>(null);

  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: getUsers });
  const permitting = users.data?.find(u => u.id === permittingId); // 저장한 값이 바로 보이게 목록에서 찾는다
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const onError = (e: unknown) => { void dialog.error(e); };

  const permissionMutation = useMutation({
    mutationFn: ({ id, permissions }: { id: string; permissions: Permission[] }) => setPermissions(id, permissions),
    onSuccess: refresh, onError,
  });
  const deleteMutation = useMutation({ mutationFn: (u: AdminUser) => deleteUser(u.id), onSuccess: refresh, onError });

  const confirmDelete = async (u: AdminUser) => {
    if (await dialog.confirm({
      title: '회원 삭제', message: `${u.name} 님을 삭제할까요? 읽기표와 형광펜 기록도 지워지고 되돌릴 수 없어요.`,
      confirmText: '삭제', danger: true,
    })) deleteMutation.mutate(u);
  };

  return (
    <div className="admin-page">
      <div className="page-hero">
        <h1>관리</h1>
      </div>

      <RegisterForm />

      <section className="admin-section">
        <div className="section-title">회원 {users.data ? `(${users.data.length}명)` : ''}</div>
        <p className="muted">메뉴는 권한에서 체크한 것만 쓸 수 있어요. 관리자는 모든 메뉴를, 회장은 관리 메뉴를 체크 없이 써요.</p>
        {users.isError && <div className="alert alert-error" role="alert">{getErrorMessage(users.error)}</div>}
        {users.isPending ? <div className="muted">불러오는 중...</div> : (
          <div className="admin-list">
            {(users.data ?? []).map(u => (
              <div key={u.id} className="admin-row">
                <div className="admin-main">
                  <span className="admin-name">{u.name}</span>
                  {titleLabels(u.titles).map(o => <span key={o} className="badge office-badge">{o}</span>)}
                  {u.mustChangePassword && <span className="badge admin-status">비밀번호 변경 전</span>}
                  {u.locked && <span className="badge admin-status admin-status-revoked">잠김</span>}
                </div>
                <div className="admin-meta">
                  {u.role === 'ADMIN' ? <span className="badge role-admin">{roleLabel(u.role)}</span>
                    : <span className="perm-summary">{permissionLabels(u.permissions).join(' · ') || '권한 없음'}</span>}
                </div>
                <div className="admin-actions">
                  {u.role !== 'ADMIN' && <button type="button" className="btn btn-sm btn-secondary" aria-label={`${u.name} 권한`} onClick={() => setPermittingId(u.id)}>권한</button>}
                  {(isRoot || u.role !== 'ADMIN') && <button type="button" className="btn btn-sm btn-secondary" onClick={() => setEditingTitles(u)}>직분·부</button>}
                  {canTouch(u) && (
                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => setResetting(u)}>비밀번호 초기화</button>
                  )}
                  {canTouch(u) && (
                    <button type="button" className="btn btn-sm btn-secondary" disabled={deleteMutation.isPending}
                      onClick={() => void confirmDelete(u)}>삭제</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal open={!!permitting} title={`${permitting?.name ?? ''} 님 권한`} onClose={() => setPermittingId(null)}>
        {permitting && <PermissionForm user={permitting} pending={permissionMutation.isPending} onClose={() => setPermittingId(null)}
          onToggle={key => permissionMutation.mutate({ id: permitting.id, permissions: togglePermission(permitting.permissions, key) })} />}
      </Modal>
      <Modal open={!!editingTitles} title={`${editingTitles?.name ?? ''} 님 직분·부`} onClose={() => setEditingTitles(null)}>
        {editingTitles && <TitlesForm user={editingTitles} isRoot={isRoot} onClose={() => setEditingTitles(null)} />}
      </Modal>
      <Modal open={!!resetting} title="비밀번호 초기화" onClose={() => setResetting(null)}>
        {resetting && <ResetForm user={resetting} onClose={() => setResetting(null)} />}
      </Modal>
    </div>
  );
}
