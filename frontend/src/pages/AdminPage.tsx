import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInvite, createResetLink, getInvites, getUsers, linkUrl, logoutAll, revokeInvite, setPermissions,
  type AdminUser, type InviteStatus, type IssuedLink,
} from '../api/admin';
import { PERMISSIONS, roleLabel, type Permission } from '../api/auth';
import { getErrorMessage } from '../api/client';
import { copyText } from '../utils/share';
import { useDialog } from '../contexts/dialog';

const STATUS_LABEL: Record<InviteStatus, string> = {
  ACTIVE: '사용 가능', USED_UP: '사용 완료', EXPIRED: '만료', REVOKED: '취소',
};

/** 만료 시각 표시. null 은 무제한. */
function expiryText(iso: string | null) {
  return iso ? `${fmt(iso)}까지` : '기한 없음';
}

const VALIDITY_OPTIONS = [
  { value: '1', label: '1일' },
  { value: '3', label: '3일' },
  { value: '7', label: '7일' },
  { value: '14', label: '14일' },
  { value: '30', label: '30일' },
  { value: 'unlimited', label: '무제한' },
];

function fmt(iso: string) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 방금 만든 링크. 코드 원문은 지금만 볼 수 있다(서버는 해시만 가진다). */
function IssuedLinkBox({ link, label, onClose }: { link: IssuedLink; label: string; onClose: () => void }) {
  const url = linkUrl(link);
  const [copied, setCopied] = useState(false);
  return (
    <div className="alert alert-success admin-issued">
      <div><b>{label}</b> · {expiryText(link.expiresAt)} · 이 창을 닫으면 다시 볼 수 없어요.</div>
      <div className="copy-field">
        <code className="copy-value">{url}</code>
        <button type="button" className="btn btn-sm btn-primary"
          onClick={async () => { setCopied(await copyText(url)); }}>
          {copied ? '복사됨' : '복사'}
        </button>
        <button type="button" className="btn btn-sm btn-secondary" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const qc = useQueryClient();
  const dialog = useDialog();
  const [memo, setMemo] = useState('');
  const [maxUses, setMaxUses] = useState(1);
  const [validity, setValidity] = useState('7');
  const [issued, setIssued] = useState<{ link: IssuedLink; label: string } | null>(null);
  const [error, setError] = useState('');

  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: getUsers });
  const invites = useQuery({ queryKey: ['admin', 'invites'], queryFn: getInvites });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const onError = (e: unknown) => setError(getErrorMessage(e));

  const inviteMutation = useMutation({
    mutationFn: () => createInvite({
      memo: memo.trim() || undefined,
      maxUses,
      validDays: validity === 'unlimited' ? null : Number(validity),
    }),
    onSuccess: link => {
      setIssued({ link, label: maxUses > 1 ? `가입 초대 링크(${maxUses}명)` : '가입 초대 링크(1명)' });
      setMemo(''); setError('');
      refresh();
    },
    onError,
  });
  const revokeMutation = useMutation({ mutationFn: revokeInvite, onSuccess: refresh, onError });
  const permissionMutation = useMutation({
    mutationFn: ({ id, permissions }: { id: string; permissions: Permission[] }) => setPermissions(id, permissions),
    onSuccess: () => { setError(''); return refresh(); },
    onError,
  });
  const togglePermission = (u: AdminUser, key: Permission) => permissionMutation.mutate({
    id: u.id,
    permissions: u.permissions.includes(key) ? u.permissions.filter(p => p !== key) : [...u.permissions, key],
  });
  const resetMutation = useMutation({
    mutationFn: (u: AdminUser) => createResetLink(u.id),
    onSuccess: (link, u) => { setIssued({ link, label: `${u.name} 비밀번호 재설정 링크` }); refresh(); },
    onError,
  });
  const logoutMutation = useMutation({
    mutationFn: (u: AdminUser) => logoutAll(u.id),
    onSuccess: (_, u) => { void dialog.alert({ message: `${u.name} 님의 모든 기기를 로그아웃했어요.`, tone: 'success' }); },
    onError,
  });

  return (
    <div className="admin-page">
      <div className="page-hero">
        <h1>관리</h1>
        <p>초대 링크로 회원을 받고, 비밀번호를 잊은 회원에게 재설정 링크를 보내요.</p>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {issued && <IssuedLinkBox link={issued.link} label={issued.label} onClose={() => setIssued(null)} />}

      <section className="form-card admin-section">
        <div className="section-title">가입 초대 링크 만들기</div>
        <form className="form-row admin-invite-form"
          onSubmit={e => { e.preventDefault(); inviteMutation.mutate(); }}>
          <div className="form-group">
            <label htmlFor="memo">메모 (누구에게)</label>
            <input id="memo" type="text" value={memo} maxLength={100} onChange={e => setMemo(e.target.value)} />
          </div>
          <div className="form-group admin-num">
            <label htmlFor="maxUses">사용 인원</label>
            <input id="maxUses" type="number" min={1} max={200} value={maxUses}
              onChange={e => setMaxUses(Math.max(1, Math.min(200, Number(e.target.value) || 1)))} />
          </div>
          <div className="form-group admin-num">
            <label htmlFor="validDays">유효 기간</label>
            <select id="validDays" value={validity} onChange={e => setValidity(e.target.value)}>
              {VALIDITY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="form-group admin-submit">
            <button type="submit" className="btn btn-primary" disabled={inviteMutation.isPending}>링크 만들기</button>
          </div>
        </form>
        <p className="muted">여러 명이 쓰거나 기한이 없는 링크는 단톡방 등에 퍼지면 누구나 가입할 수 있어요. 필요 없어지면 아래 목록에서 취소하세요.</p>
      </section>

      <section className="admin-section">
        <div className="section-title">발급한 링크</div>
        {invites.isPending ? <div className="muted">불러오는 중...</div> : (
          <div className="admin-list">
            {(invites.data ?? []).length === 0 && <div className="admin-row muted">아직 없어요.</div>}
            {(invites.data ?? []).map(i => (
              <div key={i.id} className="admin-row">
                <div className="admin-main">
                  <span className={`badge admin-status admin-status-${i.status.toLowerCase()}`}>{STATUS_LABEL[i.status]}</span>
                  <span className="admin-name">
                    {i.purpose === 'SIGNUP' ? (i.memo ?? '가입 초대') : `비밀번호 재설정 · ${i.targetName ?? ''}`}
                  </span>
                </div>
                <div className="admin-meta muted">
                  {i.usedCount}/{i.maxUses}명 · {expiryText(i.expiresAt)}
                </div>
                <div className="admin-actions">
                  {i.status === 'ACTIVE' && (
                    <button type="button" className="btn btn-sm btn-secondary"
                      onClick={async () => { if (await dialog.confirm({ message: '이 링크를 취소할까요? 더 이상 쓸 수 없게 돼요.' })) revokeMutation.mutate(i.id); }}>
                      취소
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="admin-section">
        <div className="section-title">회원 {users.data ? `(${users.data.length}명)` : ''}</div>
        <p className="muted">체크한 기능은 그 회원이 글을 쓰고 고칠 수 있어요. 흐린 항목은 준비 중인 기능이에요.</p>
        {users.isPending ? <div className="muted">불러오는 중...</div> : (
          <div className="admin-list">
            {(users.data ?? []).map(u => (
              <div key={u.id} className="admin-row">
                <div className="admin-main">
                  <span className="admin-name">{u.name}</span>
                  {u.locked && <span className="badge admin-status admin-status-revoked">잠김</span>}
                </div>
                <div className="admin-meta">
                  {u.role === 'ADMIN' ? <span className="badge role-admin">{roleLabel(u.role)}</span> : (
                    <div className="perm-list" role="group" aria-label={`${u.name} 권한`}>
                      {PERMISSIONS.map(p => (
                        <label key={p.key} className={`perm ${p.ready ? '' : 'perm-soon'}`} title={p.ready ? undefined : '준비 중인 기능'}>
                          <input type="checkbox" checked={u.permissions.includes(p.key)}
                            disabled={!p.ready || permissionMutation.isPending} onChange={() => togglePermission(u, p.key)} />
                          {p.label}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
                <div className="admin-actions">
                  <button type="button" className="btn btn-sm btn-secondary"
                    onClick={async () => { if (await dialog.confirm({ message: `${u.name} 님의 비밀번호 재설정 링크를 만들까요? 이전 재설정 링크는 무효가 돼요.` })) resetMutation.mutate(u); }}>
                    재설정 링크
                  </button>
                  <button type="button" className="btn btn-sm btn-secondary"
                    onClick={async () => { if (await dialog.confirm({ message: `${u.name} 님의 모든 기기를 로그아웃할까요?` })) logoutMutation.mutate(u); }}>
                    전체 로그아웃
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
