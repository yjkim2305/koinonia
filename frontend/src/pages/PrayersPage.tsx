import { useState } from 'react';
import { Navigate } from 'react-router';
import { canPrayers } from '../api/auth';
import { getErrorMessage } from '../api/client';
import type { Prayer } from '../api/members';
import { useAuth } from '../contexts/auth';
import { useDialog } from '../contexts/dialog';
import { usePrayers, useSavePrayer } from '../hooks/useMembers';
import { ALL_DEPTS, groupByDept, prayersText, splitPrayers } from '../lib/members';
import { CARE_DEPTS } from '../lib/titles';
import { copyText } from '../utils/share';

function CopyButton({ text }: { text: string }) {
  const [result, setResult] = useState<string | null>(null);
  const copy = async () => {
    setResult(await copyText(text) ? '복사됨 ✓' : '복사 실패');
    setTimeout(() => setResult(null), 1500);
  };
  return <button type="button" className="prayer-copy" onClick={() => void copy()}>{result ?? '복사'}</button>;
}

/** 지금 고치는 한 줄. index 가 null 이면 새로 추가하는 중이다. original 은 고치기 전 글. */
interface Draft { id: number; index: number | null; original: string; text: string }

/** 목록 안에서 바로 적는 칸. 엔터로도 저장한다. */
function PrayerEditor({ draft, pending, error, onChange, onSave, onCancel, onDelete }: {
  draft: Draft; pending: boolean; error: unknown; onChange: (text: string) => void;
  onSave: (next: boolean) => void; onCancel: () => void; onDelete: () => void;
}) {
  const adding = draft.index === null;
  return (
    <form className="prayer-editor" onSubmit={e => { e.preventDefault(); onSave(false); }}>
      <textarea aria-label={adding ? '새 기도제목' : `기도제목 ${draft.index! + 1}번`} value={draft.text} maxLength={1000} readOnly={pending} autoFocus enterKeyHint="done"
        rows={Math.min(8, Math.max(2, Math.ceil(draft.text.length / 20)))} placeholder="기도제목을 적어 주세요"
        onFocus={e => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') onCancel();
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return; // 한글 조합 중의 엔터는 넘긴다
          e.preventDefault();
          onSave(adding);
        }} />
      {!!error && <div className="field-error" role="alert">{getErrorMessage(error)}</div>}
      <div className="prayer-editor-actions">
        {!adding && <button type="button" className="prayer-delete" disabled={pending} onClick={onDelete}>삭제</button>}
        <button type="button" className="btn btn-secondary" disabled={pending} onClick={onCancel}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? '저장 중...' : '저장'}</button>
      </div>
    </form>
  );
}

/** 기도제목: 부별로 모아 보고, 누른 줄을 그 자리에서 고친다. 관리자, 회장, 1·2·3부 부장, 따로 체크한 회원만 쓴다(DB 함수가 다시 막는다). */
export default function PrayersPage() {
  const { user } = useAuth();
  const allowed = canPrayers(user);
  const [dept, setDept] = useState(ALL_DEPTS);
  const [draft, setDraft] = useState<Draft | null>(null);
  const dialog = useDialog();
  const save = useSavePrayer();
  const members = usePrayers(allowed);

  if (!allowed) return <Navigate to="/" replace />;

  const groups = groupByDept(members.data ?? [], dept);

  /** 고치던 줄을 text 로 바꿔 저장한다(빈 글이면 지운다). 여러 줄을 붙여 넣으면 나눠 넣는다. 성공하면 true. */
  const commit = async (d: Draft, text: string): Promise<boolean> => {
    const items = splitPrayers(members.data?.find(m => m.id === d.id)?.prayer ?? '');
    const added = splitPrayers(text);
    // 그사이 다른 사람이 바꿔 순서가 밀렸으면 고치기 전 글로 찾는다. 없어졌으면 맨 뒤에 넣는다.
    const at = d.index === null ? -1 : items[d.index] === d.original ? d.index : items.indexOf(d.original);
    if (at >= 0) items.splice(at, 1, ...added);
    else items.push(...added);
    try {
      await save.mutateAsync({ id: d.id, prayer: items.join('\n') });
      return true;
    } catch {
      return false; // 오류는 입력칸 아래에 보이고 적던 글은 남는다
    }
  };
  const isDirty = (d: Draft) => d.text.trim() !== d.original && !!d.text.trim();
  const saveDraft = async (next: boolean) => {
    if (!draft || save.isPending) return;
    if (!isDirty(draft)) setDraft(null);
    else if (await commit(draft, draft.text)) setDraft(next ? { ...draft, text: '' } : null);
  };
  /** 적던 것이 있으면 먼저 저장하고 다른 줄을 연다. */
  const open = async (m: Prayer, index: number | null, original = '') => {
    if (save.isPending || (draft && isDirty(draft) && !(await commit(draft, draft.text)))) return;
    save.reset();
    setDraft({ id: m.id, index, original, text: original });
  };
  const cancel = () => { save.reset(); setDraft(null); };
  const remove = async (d: Draft) => {
    if (!await dialog.confirm({ title: '기도제목 삭제', message: d.original, confirmText: '삭제', danger: true })) return;
    if (await commit(d, '')) setDraft(null);
  };
  const editor = draft && <PrayerEditor draft={draft} pending={save.isPending} error={save.error} onChange={text => setDraft({ ...draft, text })}
    onSave={next => void saveDraft(next)} onCancel={cancel} onDelete={() => void remove(draft)} />;

  return (
    <div className="members-page">
      <div className="page-hero"><h1>기도제목</h1></div>
      <div className="segment" role="group" aria-label="부">
        {[ALL_DEPTS, ...CARE_DEPTS].map(name => <button key={name} type="button" aria-pressed={dept === name} onClick={() => setDept(name)}>{name}</button>)}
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
            {g.members.map(m => {
              const items = splitPrayers(m.prayer);
              const editing = draft?.id === m.id ? draft : null;
              return (
                <div key={m.id} className="prayer-item">
                  <div className="prayer-head">
                    <span className="contact-name">{m.name}</span>
                    <button type="button" className="prayer-add" aria-label={`${m.name} 기도제목 추가`} onClick={() => void open(m, null)}>+ 추가</button>
                  </div>
                  {items.map((t, i) => (editing?.index === i ? <div key={i}>{editor}</div> : (
                    <button key={i} type="button" className="prayer-text" onClick={() => void open(m, i, t)}><span className="prayer-no">{i + 1}.</span><span>{t}</span></button>
                  )))}
                  {editing && (editing.index === null || editing.index >= items.length) && editor}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
