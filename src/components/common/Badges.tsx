import type { ConditionLevel, GradeRank, Player, Position, Team } from '../../types';
import { conditionLabel, posLabelJa, ratingToRank } from '../../engine/ratings';

export function RankBadge({ rank }: { rank: GradeRank }) {
  return <span className={`rank-badge rank-${rank}`}>{rank}</span>;
}

export function ValueRankBadge({ value }: { value: number }) {
  return <RankBadge rank={ratingToRank(value)} />;
}

export function ConditionBadge({ condition }: { condition: ConditionLevel }) {
  const info = conditionLabel(condition);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '2px',
        fontSize: '11px',
        fontWeight: 800,
        color: info.color,
      }}
      title={info.text}
    >
      <span>{info.emoji}</span>
    </span>
  );
}

export function PosPill({ pos }: { pos: Position | 'DH' }) {
  const cls =
    pos === 'P'
      ? 'p-pitcher'
      : pos === 'C'
        ? 'p-catcher'
        : pos === 'DH'
          ? 'p-dh'
          : ['1B', '2B', '3B', 'SS'].includes(pos)
            ? 'p-infield'
            : 'p-outfield';
  return <span className={`pos-pill ${cls}`}>{posLabelJa(pos)}</span>;
}

export function TeamBadge({ team }: { team: Pick<Team, 'code' | 'color'> }) {
  return (
    <span className="team-code-badge" style={{ backgroundColor: team.color }}>
      {team.code}
    </span>
  );
}

export function InjuryPill({ player }: { player: Player }) {
  if (!player.injury) return null;
  const sevColor =
    player.injury.severity === 'severe'
      ? '#B91C1C'
      : player.injury.severity === 'moderate'
        ? '#D97706'
        : '#EA580C';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '1px 6px',
        borderRadius: '4px',
        fontSize: '10px',
        fontWeight: 800,
        backgroundColor: '#FEE2E2',
        color: sevColor,
      }}
    >
      負傷 残{player.injury.daysRemaining}日
    </span>
  );
}
