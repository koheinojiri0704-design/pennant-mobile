import {
  calcPlayerStar,
  conditionLabel,
  getRankStyle,
  getStarTierStyle,
  posLabelJa,
  ratingToRank,
} from '../../engine/ratings';
import type { ConditionLevel, GradeRank, Player, Position, Team } from '../../types';

export function RankBadge({ rank }: { rank: GradeRank }) {
  return <span className={`rank-badge rank-${rank}`}>{rank}</span>;
}

export function ValueRankBadge({ value }: { value: number }) {
  return <RankBadge rank={ratingToRank(value)} />;
}

export function StarBadge({
  player,
  size = 'sm',
}: {
  player: Player;
  size?: 'sm' | 'lg';
}) {
  const star = calcPlayerStar(player);
  const st = getStarTierStyle(star);
  return (
    <span
      className={`star-badge ${size === 'lg' ? 'star-badge-lg' : ''}`}
      style={{
        backgroundColor: st.bg,
        color: st.fg,
        borderColor: st.border,
      }}
      title={`総合力 ★${star}`}
    >
      <span style={{ color: st.starColor }}>★</span>
      <span className="tabular">{star}</span>
    </span>
  );
}

export function MiniRankStat({
  label,
  value,
  rankOverride,
  displayText,
}: {
  label: string;
  value?: number;
  rankOverride?: GradeRank;
  displayText?: string;
}) {
  const rank = rankOverride ?? ratingToRank(value ?? 50);
  const style = getRankStyle(rank);
  return (
    <span className="mini-rank-pill">
      <span>{label}</span>
      {displayText ? (
        <span
          className="tabular"
          style={{
            padding: '0 4px',
            borderRadius: '3px',
            backgroundColor: style.bg,
            color: style.fg,
            border: rank === 'S' ? `1px solid ${style.border}` : undefined,
            fontSize: '10px',
            fontWeight: 900,
          }}
        >
          {displayText}
        </span>
      ) : (
        <span
          className="mini-rank-letter"
          style={{
            backgroundColor: style.bg,
            color: style.fg,
            border: rank === 'S' ? `1px solid ${style.border}` : undefined,
          }}
        >
          {rank}
        </span>
      )}
    </span>
  );
}

export function ConditionBadge({ condition }: { condition: ConditionLevel }) {
  const info = conditionLabel(condition);
  const fill =
    condition === 2
      ? '#EC4899'
      : condition === 1
        ? '#F97316'
        : condition === 0
          ? '#FACC15'
          : condition === -1
            ? '#38BDF8'
            : '#6366F1';
  const stroke = condition === 0 ? '#A16207' : '#FFFFFF';

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        flexShrink: 0,
      }}
      title={`${info.text} (${info.emoji})`}
    >
      <svg width="17" height="17" viewBox="0 0 20 20" aria-label={info.text}>
        <circle cx="10" cy="10" r="9" fill={fill} stroke="rgba(15,23,42,0.18)" strokeWidth="1" />
        <circle cx="6.8" cy="8.2" r="1.3" fill={stroke} />
        <circle cx="13.2" cy="8.2" r="1.3" fill={stroke} />
        {condition === 2 && (
          <path d="M 5.5 11.5 Q 10 16.5 14.5 11.5 Z" fill={stroke} />
        )}
        {condition === 1 && (
          <path d="M 6 12 Q 10 15 14 12" fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        )}
        {condition === 0 && (
          <line x1="6.5" y1="13" x2="13.5" y2="13" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        )}
        {condition === -1 && (
          <path d="M 6.2 14 Q 10 11.5 13.8 14" fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        )}
        {condition === -2 && (
          <>
            <path d="M 6 14.5 Q 10 11 14 14.5" fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
            <line x1="5.5" y1="6.2" x2="8.2" y2="7.2" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
            <line x1="14.5" y1="6.2" x2="11.8" y2="7.2" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
          </>
        )}
      </svg>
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

export function AgeBadge({ age }: { age: number }) {
  const cls =
    age <= 22
      ? 'age-young'
      : age <= 28
        ? 'age-prime'
        : age <= 33
          ? 'age-mid'
          : 'age-vet';
  return <span className={`age-badge ${cls}`}>{age}歳</span>;
}
