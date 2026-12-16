import { useState } from 'react';
import { Navigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  canManage, deleteMeal, getMealBoard, saveMeal, saveTeam, setDish,
  type Meal, type MealBoard, type MealTeamInfo,
} from '../api/meals';
import { getErrorMessage } from '../api/client';
import Icon from '../components/Icons';
import Modal from '../components/Modal';
import { useDialog } from '../contexts/dialog';
import { can } from '../api/auth';
import { useAuth } from '../contexts/auth';
import { addDays, daysBetween, shortDate, todayIso, upcomingSunday, WEEKDAYS } from '../lib/weekly';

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

function DishForm({ meal, name, mine, onClose }: { meal: Meal; name: string; mine: boolean; onClose: () => void }) {
  const saved = meal.dishes[name] ?? '';
  const [text, setText] = useState(saved);
  const save = useMealMutation(setDish, onClose);
  const id = `dish-${meal.id}-${name}`;
  return (
    <form className="dish-form" onSubmit={e => {
      e.preventDefault();
      if (text.trim() === saved) onClose();
      else save.mutate({ id: meal.id, name, dish: text });
    }}>
      <label className="dish-name" htmlFor={id}>{name}</label>
      <input id={id} type="text" value={text} maxLength={200} onChange={e => setText(e.target.value)} autoComplete="off" autoFocus
        placeholder={mine ? '가져올 반찬을 적어 주세요' : '반찬'} />
      <div className="dish-buttons">
        <button type="button" className="btn btn-sm btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-sm btn-primary" disabled={save.isPending}>{save.isPending ? '저장 중...' : '저장'}</button>
      </div>
      {save.isError && <div className="dish-error" role="alert">{getErrorMessage(save.error)}</div>}
    </form>
  );
}

/** 이름 | 반찬. 같은 조 조원이면 누구 줄이든 눌러서 고쳐 쓴다. 조원이 아니면(관리자 등) 읽기만. */
function DishList({ meal, board, onEdit, onDelete }: { meal: Meal; board: MealBoard; onEdit: () => void; onDelete: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const members = board.teams.find(t => t.team === meal.team)?.members ?? [];
  // 적은 뒤 조가 바뀐 사람의 반찬도 남겨 보여 준다
  const names = [...members, ...Object.keys(meal.dishes).filter(n => !members.includes(n))];
  const inTeam = members.includes(board.me);
  return (
    <>
      <div className="list-card">
        {meal.note && <p className="meal-note">{meal.note}</p>}
        {names.length === 0 && <div className="list-empty">아직 조원이 없어요.</div>}
        {names.map(n => {
          if (editing === n) return <DishForm key={n} meal={meal} name={n} mine={n === board.me} onClose={() => setEditing(null)} />;
          const dish = meal.dishes[n];
          const content = (
            <>
              <span className="dish-name">{n}</span>
              <span className={`dish-text ${dish ? '' : 'none'}`}>{dish || '아직 안 적었어요'}</span>
              {n === board.me && <span className="me-badge">나</span>}
            </>
          );
          return inTeam && members.includes(n)
            ? <button key={n} type="button" className="dish-row" onClick={() => setEditing(n)} aria-label={`${n} 반찬 ${dish ? `${dish}, 고치기` : '적기'}`}>{content}</button>
            : <div key={n} className="dish-row">{content}</div>;
        })}
      </div>
      {inTeam && editing === null && (
        <button type="button" className="btn-outline" onClick={() => setEditing(board.me)}>
          <Icon name="pencil" size={18} />내 반찬 {meal.dishes[board.me] ? '고치기' : '적기'}
        </button>
      )}
      {canManage(meal.role) && (
        <div className="meal-manage">
          <button type="button" className="btn btn-sm btn-secondary" onClick={onEdit}>날짜·안내 수정</button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={onDelete}>식조 삭제</button>
        </div>
      )}
    </>
  );
}

function MemberChips({ team }: { team: MealTeamInfo }) {
  return (
    <ul className="chips">
      {team.members.map(n => <li key={n} className={n === team.leader ? 'leader' : ''}>{n}{n === team.leader && ' · 식조장'}</li>)}
    </ul>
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

/** 식조: 우리 조 다음 식조와 반찬(날짜·반찬은 우리 조 것만 내려온다), 조 편성표. */
export default function MealsPage() {
  const dialog = useDialog();
  const { user } = useAuth();
  const allowed = can(user, 'MEAL_VIEW');
  const [mealForm, setMealForm] = useState<Meal | 'new' | null>(null);
  const [teamForm, setTeamForm] = useState<MealTeamInfo | null>(null);
  // 여러 명이 같은 때 적으므로 화면을 열거나 돌아올 때마다 새로 받는다(글자뿐이라 작다)
  const board = useQuery({ queryKey: ['meals'], queryFn: getMealBoard, staleTime: 0, refetchOnWindowFocus: true, enabled: allowed });
  const remove = useMealMutation(deleteMeal);

  const confirmRemove = async (m: Meal) => {
    if (await dialog.confirm({
      title: '식조 삭제', message: `${fmtDate(m.date)} ${m.team} 식조를 지울까요? 적은 반찬도 지워지고 되돌릴 수 없어요.`,
      confirmText: '삭제', danger: true,
    })) remove.mutate(m.id, { onError: e => { void dialog.error(e); } });
  };

  // 권한이 없는 사람이 주소로 들어오면 처음 화면으로
  if (!allowed) return <Navigate to="/" replace />;

  const data = board.data;
  const today = todayIso();
  const managed = data?.teams.filter(t => canManage(t.role)) ?? [];
  const myTeam = data?.teams.find(t => t.members.includes(data.me));
  const recent = addDays(upcomingSunday(), -7);
  const upcoming = data?.meals.filter(m => m.date > recent).reverse() ?? []; // 가까운 날짜부터
  const past = data?.meals.filter(m => m.date <= recent) ?? [];
  const nextOf = (team: string) => upcoming.find(m => m.team === team && m.date >= today);
  const next = myTeam && nextOf(myTeam.team);
  const others = upcoming.filter(m => m !== next);
  const dday = next ? daysBetween(today, next.date) : 0;

  const dishes = (m: Meal) => data && (
    <DishList meal={m} board={data} onEdit={() => setMealForm(m)} onDelete={() => void confirmRemove(m)} />
  );
  const mealList = (title: string, meals: Meal[]) => meals.length > 0 && (
    <section className="block">
      <h2 className="section-title">{title}</h2>
      <div className="list-card">
        {meals.map(m => (
          <details key={m.id} className="meal-item">
            <summary>
              <strong>{fmtDate(m.date)} · {m.team}</strong>
              <span className="meal-count">반찬 {Object.keys(m.dishes).length}개</span>
              <span className="row-arrow"><Icon name="chevron" size={18} /></span>
            </summary>
            <div className="meal-item-body">{dishes(m)}</div>
          </details>
        ))}
      </div>
    </section>
  );

  return (
    <div className="meals-page">
      <div className="page-hero"><h1>식조</h1></div>

      {board.isError && <div className="alert alert-error" role="alert">{getErrorMessage(board.error)}</div>}
      {board.isPending && <div className="muted">불러오는 중...</div>}

      {data && (
        <>
          {myTeam && (
            <section className="list-card">
              <div className="my-team-head"><h2>우리 조</h2><span className="team-badge">{myTeam.team}</span></div>
              <div className="my-team-body">
                <div>
                  <div className="my-team-label">다음 식조</div>
                  <div className="my-team-date">
                    {next
                      ? <>{fmtDate(next.date)}<span className="dday">{dday === 0 ? '오늘' : `D-${dday}`}</span></>
                      : <span className="none">아직 안 정했어요</span>}
                  </div>
                </div>
                <MemberChips team={myTeam} />
              </div>
            </section>
          )}

          {next && (
            <section className="block">
              <h2 className="section-title">반찬 · {shortDate(next.date)}</h2>
              {dishes(next)}
            </section>
          )}

          {mealList(myTeam ? '다른 예정 식조' : '예정된 식조', others)}

          <section className="block">
            <h2 className="section-title">식조 편성표</h2>
            <div className="list-card">
              <div className="team-cols team-cols-head" aria-hidden="true"><span>조</span><span>식조장</span><span>인원</span><span>다음 날짜</span></div>
              {data.teams.length === 0 && <div className="list-empty">아직 편성한 조가 없어요.</div>}
              {data.teams.map(t => {
                const date = nextOf(t.team)?.date;
                return (
                  <details key={t.team} className={`team-row ${t === myTeam ? 'mine' : ''}`}>
                    <summary className="team-cols" aria-label={`${t.team}, 식조장 ${t.leader || '없음'}, ${t.members.length}명${date ? `, 다음 식조 ${fmtDate(date)}` : ''}`}>
                      <strong>{t.team}</strong><span>{t.leader || '-'}</span><span>{t.members.length}명</span><span>{date ? shortDate(date) : '-'}</span>
                    </summary>
                    <div className="team-detail">
                      <MemberChips team={t} />
                      {canManage(t.role) && <button type="button" className="btn btn-sm btn-secondary" onClick={() => setTeamForm(t)}>편성 고치기</button>}
                    </div>
                  </details>
                );
              })}
            </div>
            <p className="block-hint">조를 누르면 조원이 보여요.{data.teams.some(t => t.role === null) && ' 날짜는 우리 조 것만 보여요.'}</p>
          </section>

          {mealList('지난 식조', past)}
        </>
      )}

      {managed.length > 0 && <button type="button" className="fab" onClick={() => setMealForm('new')}><Icon name="pencil" size={18} />식조 만들기</button>}

      <Modal open={mealForm !== null} title={mealForm === 'new' ? '식조 만들기' : '식조 수정'} onClose={() => setMealForm(null)}>
        <MealForm meal={mealForm === 'new' ? null : mealForm} teams={managed} onClose={() => setMealForm(null)} />
      </Modal>
      <Modal open={!!teamForm} title={`${teamForm?.team ?? ''} 편성`} onClose={() => setTeamForm(null)}>
        {teamForm && <TeamForm team={teamForm} candidates={data?.candidates ?? []} onClose={() => setTeamForm(null)} />}
      </Modal>
    </div>
  );
}
