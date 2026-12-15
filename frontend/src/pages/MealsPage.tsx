import { useState } from 'react';
import { Navigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  canManage, deleteMeal, getMealBoard, saveMeal, saveTeam, setDish,
  type Meal, type MealBoard, type MealTeamInfo,
} from '../api/meals';
import { getErrorMessage } from '../api/client';
import Modal from '../components/Modal';
import { useDialog } from '../contexts/dialog';
import { useCanMeals } from '../hooks/useMyInfo';
import { addDays, upcomingSunday, WEEKDAYS } from '../lib/weekly';

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일 (${WEEKDAYS[new Date(y, m - 1, d).getDay()]})`;
};

/** 저장하면 식조 화면을 새로 받는다. 편성은 주간 공지·내 정보도 같은 명단을 쓰므로 같이 비운다. */
function useMealMutation<T>(fn: (v: T) => Promise<void>, onDone?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all(['meals', 'roster', 'my-info'].map(k => qc.invalidateQueries({ queryKey: [k] })));
      onDone?.();
    },
  });
}

/** 반찬 한 줄. 같은 조 조원이면 누구 줄이든 고쳐 쓴다. 조원이 아니면(관리자 등) 읽기만. */
function DishRow({ meal, name, leader, mine, editable }: { meal: Meal; name: string; leader: boolean; mine: boolean; editable: boolean }) {
  const saved = meal.dishes[name] ?? '';
  const [text, setText] = useState(saved);
  const save = useMealMutation(setDish);
  const changed = text.trim() !== saved;

  return (
    <form className={`dish-row ${mine ? 'mine' : ''}`} onSubmit={e => { e.preventDefault(); if (changed) save.mutate({ id: meal.id, name, dish: text }); }}>
      <span className="dish-name">{name}{leader && <span className="badge office-badge">식조장</span>}</span>
      {editable ? (
        <span className="dish-edit">
          <input type="text" value={text} maxLength={200} onChange={e => setText(e.target.value)} autoComplete="off"
            aria-label={`${name} 반찬`} placeholder={mine ? '가져올 반찬을 적어 주세요' : '아직 안 적음'} />
          {changed && <button type="submit" className="btn btn-sm btn-primary" disabled={save.isPending}>저장</button>}
        </span>
      ) : <span className={saved ? 'dish-text' : 'dish-text muted'}>{saved || '아직 안 적음'}</span>}
      {save.isError && <div className="dish-error" role="alert">{getErrorMessage(save.error)}</div>}
    </form>
  );
}

function MealCard({ meal, board, open, onEdit, onDelete }: {
  meal: Meal; board: MealBoard; open: boolean; onEdit: () => void; onDelete: () => void;
}) {
  const team = board.teams.find(t => t.team === meal.team);
  const members = team?.members ?? [];
  // 적은 뒤 조가 바뀐 사람의 반찬도 남겨 보여 준다
  const names = [...members, ...Object.keys(meal.dishes).filter(n => !members.includes(n))];
  return (
    <details className="notice-card" open={open}>
      <summary>
        <div className="notice-title">{fmtDate(meal.date)} · {meal.team}</div>
        <div className="notice-meta muted">{names.length}명 중 {Object.keys(meal.dishes).length}명 적음</div>
      </summary>
      <div className="meal-body">
        {meal.note && <p className="meal-note">{meal.note}</p>}
        {names.map(n => (
          // 저장된 값이 바뀌면 다시 마운트해 입력칸을 새 값으로 맞춘다
          <DishRow key={`${n}:${meal.dishes[n] ?? ''}`} meal={meal} name={n} leader={n === team?.leader} mine={n === board.me}
            editable={members.includes(board.me) && members.includes(n)} />
        ))}
      </div>
      {canManage(meal.role) && (
        <div className="notice-actions">
          <button type="button" className="btn btn-sm btn-secondary" onClick={onEdit}>날짜·안내 수정</button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={onDelete}>삭제</button>
        </div>
      )}
    </details>
  );
}

function MealForm({ meal, teams, onClose }: { meal: Meal | null; teams: MealTeamInfo[]; onClose: () => void }) {
  const [team, setTeam] = useState(meal?.team ?? teams[0]?.team ?? '');
  const [date, setDate] = useState(meal?.date ?? upcomingSunday());
  const [note, setNote] = useState(meal?.note ?? '');
  const save = useMealMutation(saveMeal, onClose);
  return (
    <form className="auth-form-stack" onSubmit={e => { e.preventDefault(); save.mutate({ id: meal?.id ?? null, team, date, note }); }}>
      {save.isError && <div className="alert alert-error" role="alert">{getErrorMessage(save.error)}</div>}
      {!meal && teams.length > 1 && (
        <div className="form-group">
          <label htmlFor="m-team">조</label>
          <select id="m-team" value={team} onChange={e => setTeam(e.target.value)}>
            {teams.map(t => <option key={t.team} value={t.team}>{t.team}</option>)}
          </select>
        </div>
      )}
      <div className="form-group">
        <label htmlFor="m-date">식조 날짜</label>
        <input id="m-date" type="date" value={date} onChange={e => setDate(e.target.value)} required />
      </div>
      <div className="form-group">
        <label htmlFor="m-note">안내 (선택)</label>
        <textarea id="m-note" rows={3} value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="밥과 국은 식조장이 준비해요" />
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? '저장 중...' : '저장'}</button>
      </div>
    </form>
  );
}

function TeamForm({ team, candidates, onClose }: { team: MealTeamInfo; candidates: string[]; onClose: () => void }) {
  const [members, setMembers] = useState(team.members);
  const [leader, setLeader] = useState(team.leader);
  const save = useMealMutation(saveTeam, onClose);
  // 방금 뺀 사람도 다시 넣을 수 있게
  const addable = [...candidates, ...team.members].filter(n => !members.includes(n));
  return (
    <form className="auth-form-stack" onSubmit={e => { e.preventDefault(); save.mutate({ team: team.team, members, leader }); }}>
      {save.isError && <div className="alert alert-error" role="alert">{getErrorMessage(save.error)}</div>}
      <div className="team-edit">
        {members.map(n => (
          <div key={n} className="team-edit-row">
            <span>{n}{n === leader && <span className="badge office-badge">식조장</span>}</span>
            {n !== leader && <button type="button" className="btn btn-sm btn-secondary" aria-label={`${n} 빼기`} onClick={() => setMembers(members.filter(x => x !== n))}>빼기</button>}
          </div>
        ))}
      </div>
      <div className="form-group">
        <label htmlFor="t-add">조원 넣기</label>
        <select id="t-add" value="" disabled={addable.length === 0} onChange={e => setMembers([...members, e.target.value])}>
          <option value="">{addable.length ? '이름 선택' : '조가 없는 회원이 없어요'}</option>
          {addable.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <span className="form-hint muted">다른 조에 있는 사람은 그 조에서 먼저 빼야 나와요.</span>
      </div>
      {team.role === 'MANAGER' && (
        <div className="form-group">
          <label htmlFor="t-leader">식조장</label>
          <select id="t-leader" value={leader} onChange={e => setLeader(e.target.value)}>
            <option value="">없음</option>
            {members.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      )}
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? '저장 중...' : '저장'}</button>
      </div>
    </form>
  );
}

/** 식조: 날짜별 반찬(우리 조 것만 내려온다)과 조 편성. */
export default function MealsPage() {
  const dialog = useDialog();
  const allowed = useCanMeals();
  const [mealForm, setMealForm] = useState<Meal | 'new' | null>(null);
  const [teamForm, setTeamForm] = useState<MealTeamInfo | null>(null);
  // 여러 명이 같은 때 적으므로 화면을 열거나 돌아올 때마다 새로 받는다(글자뿐이라 작다)
  const board = useQuery({ queryKey: ['meals'], queryFn: getMealBoard, staleTime: 0, refetchOnWindowFocus: true, enabled: !!allowed });
  const remove = useMealMutation(deleteMeal);

  const confirmRemove = async (m: Meal) => {
    if (await dialog.confirm({
      title: '식조 삭제', message: `${fmtDate(m.date)} ${m.team} 식조를 지울까요? 적은 반찬도 지워지고 되돌릴 수 없어요.`,
      confirmText: '삭제', danger: true,
    })) remove.mutate(m.id, { onError: e => { void dialog.error(e); } });
  };

  // 조가 없는 사람이 주소로 들어오면 처음 화면으로
  if (allowed === false) return <Navigate to="/" replace />;

  const data = board.data;
  const managed = data?.teams.filter(t => canManage(t.role)) ?? [];
  const recent = addDays(upcomingSunday(), -7);
  const upcoming = data?.meals.filter(m => m.date > recent).reverse() ?? []; // 가까운 날짜부터
  const past = data?.meals.filter(m => m.date <= recent) ?? [];
  const card = (m: Meal, open: boolean) => data && (
    <MealCard key={m.id} meal={m} board={data} open={open} onEdit={() => setMealForm(m)} onDelete={() => void confirmRemove(m)} />
  );

  return (
    <div className="meals-page">
      <div className="page-hero notices-head">
        <h1>식조</h1>
        {managed.length > 0 && <button type="button" className="btn btn-primary" onClick={() => setMealForm('new')}>식조 만들기</button>}
      </div>

      {board.isError && <div className="alert alert-error" role="alert">{getErrorMessage(board.error)}</div>}
      {board.isPending && <div className="muted">불러오는 중...</div>}

      {data && (
        <>
          <div className="notice-list">
            {upcoming.length === 0 && <div className="empty-state">예정된 식조가 없어요. 우리 조 식조장이 만들면 여기에 반찬을 적을 수 있어요.</div>}
            {upcoming.map(m => card(m, true))}
          </div>

          <div className="section-title meal-section">식조 편성</div>
          <div className="team-grid">
            {data.teams.map(t => (
              <section key={t.team} className="form-card team-card">
                <div className="team-head">
                  <strong>{t.team}</strong>
                  {canManage(t.role) && <button type="button" className="btn btn-sm btn-secondary" onClick={() => setTeamForm(t)}>편성</button>}
                </div>
                <ul>
                  {t.members.map(n => <li key={n} className={n === data.me ? 'mine' : ''}>{n}{n === t.leader && <span className="badge office-badge">식조장</span>}</li>)}
                </ul>
              </section>
            ))}
          </div>

          {past.length > 0 && (
            <>
              <div className="section-title meal-section">지난 식조</div>
              <div className="notice-list">{past.map(m => card(m, false))}</div>
            </>
          )}
        </>
      )}

      <Modal open={mealForm !== null} title={mealForm === 'new' ? '식조 만들기' : '식조 수정'} onClose={() => setMealForm(null)}>
        <MealForm meal={mealForm === 'new' ? null : mealForm} teams={managed} onClose={() => setMealForm(null)} />
      </Modal>
      <Modal open={!!teamForm} title={`${teamForm?.team ?? ''} 편성`} onClose={() => setTeamForm(null)}>
        {teamForm && <TeamForm team={teamForm} candidates={data?.candidates ?? []} onClose={() => setTeamForm(null)} />}
      </Modal>
    </div>
  );
}
