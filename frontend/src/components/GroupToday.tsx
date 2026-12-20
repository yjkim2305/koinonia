import { Link } from 'react-router';
import type { GroupToday } from '../lib/useGroupToday';

/** 본문 위 한 줄 띠 — 오늘 읽을 곳과 진행 정도. 범위 밖에 있으면 '읽으러 가기'. */
export function GroupTodayBanner({ group, onGo }: {
  group: GroupToday;
  onGo: (abbr: string, chapter: number) => void;
}) {
  const head = group.upcoming ? `기관읽기 ${group.dateLabel} 시작` : '오늘 기관읽기';
  return (
    <div className={`group-today${group.allRead ? ' done' : ''}`}>
      <Link to="/bible/group" className="group-today-text">
        <span className="group-today-head">{group.allRead ? `✓ ${head} 다 읽었어요` : head}</span>
        <span className="group-today-range">{group.label}</span>
      </Link>
      {group.index >= 0 ? (
        <span className="group-today-count">{group.index + 1}/{group.chapters.length}장</span>
      ) : !group.allRead && (
        <button type="button" className="group-today-go"
          onClick={() => onGo(group.firstUnread.abbr, group.firstUnread.chapter)}>
          읽으러 가기 →
        </button>
      )}
    </div>
  );
}
