import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { can } from '../api/auth';
import { getErrorMessage } from '../api/client';
import { deleteLivingItem, getLivingItems, saveLivingItem, setNeedBuy, type LivingItem } from '../api/living';
import Icon from '../components/Icons';
import Modal from '../components/Modal';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';

function useLivingMutation<T>(fn: (v: T) => Promise<void>) {
  const qc = useQueryClient();
  // 실패해도 새로 받는다 — 다른 사람이 먼저 바꿨을 수 있다
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['living'] }) });
}

function ItemForm({ item, onClose }: { item: LivingItem | null; onClose: () => void }) {
  const dialog = useDialog();
  const [name, setName] = useState(item?.name ?? '');
  const [needBuy, setNeed] = useState(item?.need_buy ?? false);
  const [note, setNote] = useState(item?.note ?? '');
  const save = useLivingMutation(saveLivingItem);
  const remove = useLivingMutation(deleteLivingItem);
  const error = save.error ?? remove.error;
  const busy = save.isPending || remove.isPending;

  const confirmRemove = async (target: LivingItem) => {
    if (await dialog.confirm({ title: '물품 삭제', message: `"${target.name}" 물품을 목록에서 지울까요? 되돌릴 수 없어요.`, confirmText: '삭제', danger: true })) {
      remove.mutate(target.id, { onSuccess: onClose });
    }
  };

  return (
    <form className="auth-form-stack" onSubmit={e => {
      e.preventDefault();
      save.mutate({ id: item?.id ?? null, input: { name, need_buy: needBuy, note } }, { onSuccess: onClose });
    }}>
      {error && <div className="alert alert-error" role="alert">{getErrorMessage(error)}</div>}
      <div className="form-group">
        <label htmlFor="l-name">물품 이름</label>
        <input id="l-name" type="text" value={name} maxLength={40} onChange={e => setName(e.target.value)} placeholder="종이컵" autoComplete="off" required />
      </div>
      <div className="segment" role="group" aria-label="물품 상태">
        <button type="button" aria-pressed={!needBuy} onClick={() => setNeed(false)}>지금 있어요</button>
        <button type="button" aria-pressed={needBuy} onClick={() => setNeed(true)}>사야 해요</button>
      </div>
      <div className="form-group">
        <label htmlFor="l-note">메모 (선택)</label>
        <input id="l-note" type="text" value={note} maxLength={200} onChange={e => setNote(e.target.value)} placeholder="브랜드, 파는 곳, 보관 위치" autoComplete="off" />
      </div>
      <div className="modal-actions">
        {item && <button type="button" className="btn btn-secondary living-delete" disabled={busy} onClick={() => void confirmRemove(item)}>삭제</button>}
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>{save.isPending ? '저장 중...' : '저장'}</button>
      </div>
    </form>
  );
}

/** 물품 이름 칸. 고칠 수 있는 사람에게는 누르면 수정 창이 열리는 버튼이다. */
function ItemName({ item, onEdit }: { item: LivingItem; onEdit?: () => void }) {
  const text = <><span className="living-name">{item.name}</span>{item.note && <span className="living-note">{item.note}</span>}</>;
  return onEdit
    ? <button type="button" className="living-main" onClick={onEdit} aria-label={`${item.name} 수정`}>{text}</button>
    : <div className="living-main">{text}</div>;
}

/** 리빙박스: 사야 할 것과 지금 있는 것. 보기는 모두, 쓰기는 리빙박스 권한만(DB 의 RLS 가 다시 막는다). */
export default function LivingBoxPage() {
  const { user } = useAuth();
  const dialog = useDialog();
  const canWrite = can(user, 'LIVING_BOX');
  const [editing, setEditing] = useState<LivingItem | 'new' | null>(null);
  // 여러 명이 같이 쓰므로 화면을 열거나 돌아올 때마다 새로 받는다
  const items = useQuery({ queryKey: ['living'], queryFn: getLivingItems, staleTime: 0, refetchOnWindowFocus: true });
  const move = useLivingMutation(setNeedBuy);

  const all = items.data ?? [];
  const buying = all.filter(i => i.need_buy);
  const having = all.filter(i => !i.need_buy);
  const row = (i: LivingItem) => (
    <div key={i.id} className="living-row">
      <ItemName item={i} onEdit={canWrite ? () => setEditing(i) : undefined} />
      {canWrite && (
        <button type="button" className={`btn living-move ${i.need_buy ? 'btn-primary' : 'btn-secondary'}`} disabled={move.isPending}
          aria-label={`${i.name} ${i.need_buy ? '샀어요' : '다 썼어요'}`}
          onClick={() => move.mutate({ id: i.id, needBuy: !i.need_buy }, { onError: e => { void dialog.error(e); } })}>
          {i.need_buy ? '샀어요' : '다 썼어요'}
        </button>
      )}
    </div>
  );

  return (
    <div className="living-page">
      <div className="page-hero"><h1>리빙박스</h1></div>

      {items.isError && <div className="alert alert-error" role="alert">{getErrorMessage(items.error)}</div>}
      {items.isPending && <div className="muted">불러오는 중...</div>}

      {items.isSuccess && (
        <>
          <section className="block">
            <h2 className="section-title">사야 할 것 {buying.length > 0 && <span className="count-badge">{buying.length}</span>}</h2>
            <div className="list-card">
              {buying.length === 0 && <div className="list-empty">지금은 살 것이 없어요.</div>}
              {buying.map(row)}
            </div>
          </section>

          <section className="block">
            <h2 className="section-title">지금 있는 것</h2>
            <div className="list-card">
              {having.length === 0 && <div className="list-empty">지금 있는 물품이 없어요.</div>}
              {having.map(row)}
            </div>
            {canWrite && all.length > 0 && <p className="block-hint">다 쓴 물품은 사야 할 것으로, 산 물품은 지금 있는 것으로 옮겨져요. 이름을 누르면 고칠 수 있어요.</p>}
          </section>
        </>
      )}

      {canWrite && <button type="button" className="fab" onClick={() => setEditing('new')}><Icon name="pencil" size={18} />물품 등록</button>}

      <Modal open={editing !== null} title={editing === 'new' ? '물품 등록' : '물품 수정'} onClose={() => setEditing(null)}>
        <ItemForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      </Modal>
    </div>
  );
}
