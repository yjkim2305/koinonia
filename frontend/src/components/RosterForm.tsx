import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { saveRoster } from '../api/notices';
import { getErrorMessage } from '../api/client';
import { formatBirthdays, formatTeams, parseBirthdays, parseTeams, splitNames, type Roster } from '../lib/weekly';

/** 식조·리빙박스·생일 명단. 다음에 쓰는 주간 공지부터 반영된다. */
export default function RosterForm({ roster, onClose }: { roster: Roster; onClose: () => void }) {
  const qc = useQueryClient();
  const [teams, setTeams] = useState(() => formatTeams(roster.mealTeams));
  const [box, setBox] = useState(() => roster.livingbox.join(', '));
  const [birthdays, setBirthdays] = useState(() => formatBirthdays(roster.birthdays));
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: saveRoster,
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['roster'] }); onClose(); },
    onError: e => setError(getErrorMessage(e)),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = parseTeams(teams);
    const b = parseBirthdays(birthdays);
    if (t.badLine) { setError(`식조 "${t.badLine}" 줄을 "1조: 이름(식조장), 이름" 처럼 써 주세요. 식조장은 조마다 한 명이에요.`); return; }
    if (b.badLine) { setError(`생일 "${b.badLine}" 줄을 "이름 12/09" 처럼 써 주세요.`); return; }
    setError('');
    save.mutate({ mealTeams: t.items, livingbox: splitNames(box), birthdays: b.items });
  };

  return (
    <form className="auth-form-stack" onSubmit={handleSubmit}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <p className="muted">다음에 쓰는 주간 공지부터 반영돼요. 이미 올린 공지는 안 바뀌어요.</p>
      <div className="form-group">
        <label htmlFor="r-teams">식조 (한 줄에 한 조, 순서대로. 식조장은 이름 뒤에 (식조장))</label>
        <textarea id="r-teams" className="member-input" rows={5} value={teams} onChange={e => setTeams(e.target.value)} placeholder={'1조: 김철수(식조장), 이영희\n2조: 박민수'} />
      </div>
      <div className="form-group">
        <label htmlFor="r-box">리빙박스 순서 (쉼표로 구분)</label>
        <textarea id="r-box" className="member-input" rows={3} value={box} onChange={e => setBox(e.target.value)} />
      </div>
      <div className="form-group">
        <label htmlFor="r-bd">생일 (한 줄에 한 명. 회원관리에 생일이 있는 회원은 안 적어도 돼요)</label>
        <textarea id="r-bd" className="member-input" rows={8} value={birthdays} onChange={e => setBirthdays(e.target.value)} placeholder="김철수 12/09" />
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? '저장 중...' : '저장'}</button>
      </div>
    </form>
  );
}
