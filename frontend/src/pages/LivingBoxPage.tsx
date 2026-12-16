import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { can } from '../api/auth';
import { getErrorMessage } from '../api/client';
import {
  addToBuy, adjustLivingItem, buyLivingItem, deleteLivingItem, getLivingItems, saveLivingItem, type LivingItem,
} from '../api/living';
import Icon from '../components/Icons';
import Modal from '../components/Modal';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';

function useLivingMutation<T>(fn: (v: T) => Promise<void>) {
  const qc = useQueryClient();
  // 실패해도 새로 받는다 — 다른 사람이 먼저 바꿨을 수 있다
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['living'] }) });
}

const toQty = (text: string) => Math.min(9999, Math.max(0, Math.floor(Number(text) || 0)));

function ItemForm({ item, onClose }: { item: LivingItem | null; onClose: () => void }) {
  const dialog = useDialog();
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState(item?.unit ?? '개');
  const [qty, setQty] = useState(String(item?.qty ?? 0));
  const [buy, setBuy] = useState(String(item?.buy_qty ?? 0));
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
      save.mutate({ id: item?.id ?? null, input: { name, unit, qty: toQty(qty), buy_qty: toQty(buy), note } }, { onSuccess: onClose });
    }}>
      {error && <div className="alert alert-error" role="alert">{getErrorMessage(error)}</div>}
      <div className="living-form-name">
        <div className="form-group">
          <label htmlFor="l-name">물품 이름</label>
          <input id="l-name" type="text" value={name} maxLength={40} onChange={e => setName(e.target.value)} placeholder="종이컵" autoComplete="off" required />
        </div>
        <div className="form-group">
          <label htmlFor="l-unit">단위</label>
          <input id="l-unit" type="text" value={unit} maxLength={10} onChange={e => setUnit(e.target.value)} placeholder="개" autoComplete="off" />
        </div>
      </div>
      <div className="living-form-qty">
        <div className="form-group">
          <label htmlFor="l-qty">지금 있는 수량</label>
          <input id="l-qty" type="number" inputMode="numeric" min={0} max={9999} value={qty} onChange={e => setQty(e.target.value)} />
        </div>
        <div className="form-group">
          <label htmlFor="l-buy">사야 할 수량</label>
          <input id="l-buy" type="number" inputMode="numeric" min={0} max={9999} value={buy} onChange={e => setBuy(e.target.value)} />
        </div>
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
  const adjust = useLivingMutation(adjustLivingItem);
  const bought = useLivingMutation(buyLivingItem);
  const toBuy = useLivingMutation(addToBuy);
  const onError = (e: unknown) => { void dialog.error(e); };
  const busy = adjust.isPending || bought.isPending || toBuy.isPending;

  const all = items.data ?? [];
  const buying = all.filter(i => i.buy_qty > 0);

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
              {buying.map(i => (
                <div key={i.id} className="living-row">
                  <ItemName item={i} onEdit={canWrite ? () => setEditing(i) : undefined} />
                  <span className="living-need">{i.buy_qty}{i.unit}</span>
                  {canWrite && <button type="button" className="btn btn-primary living-bought" disabled={busy} onClick={() => bought.mutate(i.id, { onError })}>샀어요</button>}
                </div>
              ))}
            </div>
          </section>

          <section className="block">
            <h2 className="section-title">지금 있는 것</h2>
            <div className="list-card">
              {all.length === 0 && <div className="list-empty">아직 등록한 물품이 없어요.{canWrite && ' 물품 등록을 눌러 시작하세요.'}</div>}
              {all.map(i => (
                <div key={i.id} className="living-row">
                  <ItemName item={i} onEdit={canWrite ? () => setEditing(i) : undefined} />
                  <div className="living-controls">
                    {canWrite && i.buy_qty === 0 && (
                      <button type="button" className="living-cart" disabled={busy} onClick={() => toBuy.mutate(i.id, { onError })} aria-label={`${i.name} 살 것에 담기`}>살 것에 담기</button>
                    )}
                    {canWrite && <button type="button" className="living-step" disabled={busy || i.qty === 0} onClick={() => adjust.mutate({ id: i.id, delta: -1 }, { onError })} aria-label={`${i.name} 하나 쓰기`}>−</button>}
                    <span className={`living-qty ${i.qty === 0 ? 'none' : ''}`} aria-live="polite">{i.qty === 0 ? '없음' : `${i.qty}${i.unit}`}</span>
                    {canWrite && <button type="button" className="living-step" disabled={busy} onClick={() => adjust.mutate({ id: i.id, delta: 1 }, { onError })} aria-label={`${i.name} 하나 채우기`}>+</button>}
                  </div>
                </div>
              ))}
            </div>
            {canWrite && all.length > 0 && <p className="block-hint">쓰면 −, 채우면 + 를 누르세요. 이름을 누르면 수량과 메모를 고칠 수 있어요.</p>}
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
