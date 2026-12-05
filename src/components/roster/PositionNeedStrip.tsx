import { useMemo } from 'react';
import { analyzeTeamRoster } from '../../engine/teamAnalysis';
import type { GameState } from '../../types';

interface Props {
  state: GameState;
  teamId?: string;
  title?: string;
}

export function PositionNeedStrip({
  state,
  teamId,
  title = '自球団ポジション編成状況',
}: Props) {
  const targetId = teamId ?? state.userTeamId;
  const analysis = useMemo(() => {
    const list = Object.values(state.players).filter(
      (p) => p.teamId === targetId && p.rosterStatus !== 'retired',
    );
    return analyzeTeamRoster(list);
  }, [state.players, targetId]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)' }}>{title}</span>
        <span className="tabular section-sub">
          計{analysis.totalCount}人（平均{analysis.avgAge}歳）
        </span>
      </div>
      <div className="pos-need-strip">
        {analysis.buckets.map((b) => {
          const tag =
            b.status === 'short'
              ? '少'
              : b.status === 'aging'
                ? '高'
                : b.status === 'surplus'
                  ? '多'
                  : '';
          return (
            <span
              key={b.key}
              className={`pos-need-chip pos-need-${b.status}`}
              title={`${b.label}: ${b.count}人 / 平均${b.avgAge}歳 (${b.statusLabel})`}
            >
              <span>{b.shortLabel}</span>
              <span className="tabular">{b.count}</span>
              {tag && <span style={{ fontSize: '9px', opacity: 0.9 }}>({tag})</span>}
            </span>
          );
        })}
      </div>
    </div>
  );
}
