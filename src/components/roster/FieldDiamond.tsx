import { calcDefenseAtPos, getRankStyle, posLabelJa, ratingToRank } from '../../engine/ratings';
import type { LineupSlot, Player, Position } from '../../types';

interface Props {
  lineup: LineupSlot[];
  players: Record<string, Player>;
  useDH: boolean;
  onSelectPlayer: (playerId: string) => void;
}

const POS_COORDS: Record<Exclude<Position, 'P'>, { x: number; y: number }> = {
  CF: { x: 160, y: 40 },
  LF: { x: 64, y: 74 },
  RF: { x: 256, y: 74 },
  SS: { x: 120, y: 120 },
  '2B': { x: 200, y: 120 },
  '3B': { x: 80, y: 168 },
  '1B': { x: 240, y: 168 },
  C: { x: 160, y: 232 },
};

export function FieldDiamond({ lineup, players, useDH, onSelectPlayer }: Props) {
  const byPos: Partial<Record<Position | 'DH', Player>> = {};
  for (const s of lineup) {
    if (s.playerId !== 'PITCHER_SLOT' && players[s.playerId]) {
      byPos[s.position] = players[s.playerId];
    }
  }

  return (
    <div className="diamond-container">
      <svg viewBox="0 0 320 260" width="100%" style={{ display: 'block' }}>
        {/* Outfield grass & foul lines */}
        <path
          d="M 160 228 L 20 88 A 196 196 0 0 1 300 88 Z"
          fill="#1B753D"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.5"
        />
        {/* Infield dirt diamond */}
        <polygon
          points="160,118 228,176 160,232 92,176"
          fill="#A97444"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1.2"
        />
        {/* Infield grass */}
        <polygon points="160,132 208,176 160,218 112,176" fill="#1E7E44" />
        {/* Mound & bases */}
        <circle cx="160" cy="176" r="7" fill="#B68152" />
        <rect x="157" y="116" width="6" height="6" fill="#FFFFFF" transform="rotate(45 160 119)" />
        <rect x="225" y="173" width="6" height="6" fill="#FFFFFF" transform="rotate(45 228 176)" />
        <rect x="89" y="173" width="6" height="6" fill="#FFFFFF" transform="rotate(45 92 176)" />
        <polygon points="156,228 164,228 164,233 160,237 156,233" fill="#FFFFFF" />

        {/* Position Chips */}
        {(Object.keys(POS_COORDS) as Exclude<Position, 'P'>[]).map((pos) => {
          const coord = POS_COORDS[pos];
          const pl = byPos[pos];
          const def = pl ? calcDefenseAtPos(pl, pos) : null;
          const rank = def ? ratingToRank(def.fielding) : 'G';
          const rStyle = getRankStyle(rank);
          const lowProf = def ? def.proficiency < 75 : false;
          const shortSurname = pl ? pl.name.split(' ')[0] : '未設定';

          return (
            <g
              key={pos}
              style={{ cursor: pl ? 'pointer' : 'default' }}
              onClick={() => pl && onSelectPlayer(pl.id)}
            >
              <rect
                x={coord.x - 38}
                y={coord.y - 16}
                width="76"
                height="30"
                rx="7"
                fill={lowProf ? 'rgba(254, 243, 199, 0.96)' : 'rgba(15, 29, 51, 0.90)'}
                stroke={lowProf ? '#F59E0B' : 'rgba(255,255,255,0.35)'}
                strokeWidth="1.2"
              />
              <text
                x={coord.x - 31}
                y={coord.y + 3}
                fill={lowProf ? '#92400E' : '#93C5FD'}
                fontSize="10"
                fontWeight="800"
              >
                {posLabelJa(pos)}
              </text>
              <text
                x={coord.x - 1}
                y={coord.y + 3}
                fill={lowProf ? '#0F172A' : '#FFFFFF'}
                fontSize="11"
                fontWeight="800"
                textAnchor="middle"
              >
                {shortSurname.slice(0, 4)}
              </text>
              {pl && (
                <>
                  <rect
                    x={coord.x + 19}
                    y={coord.y - 9}
                    width="15"
                    height="16"
                    rx="3.5"
                    fill={rStyle.bg}
                    stroke={rank === 'S' ? rStyle.border : undefined}
                    strokeWidth="0.8"
                  />
                  <text
                    x={coord.x + 26.5}
                    y={coord.y + 3}
                    fill={rStyle.fg}
                    fontSize="10"
                    fontWeight="900"
                    textAnchor="middle"
                  >
                    {rank}
                  </text>
                </>
              )}
            </g>
          );
        })}

        {/* DH Badge */}
        {useDH && byPos['DH'] && (
          <g
            style={{ cursor: 'pointer' }}
            onClick={() => byPos['DH'] && onSelectPlayer(byPos['DH'].id)}
          >
            <rect
              x="228"
              y="222"
              width="82"
              height="28"
              rx="7"
              fill="rgba(15, 29, 51, 0.9)"
              stroke="#60A5FA"
              strokeWidth="1.2"
            />
            <text x="236" y="240" fill="#93C5FD" fontSize="10" fontWeight="800">
              DH
            </text>
            <text x="275" y="240" fill="#FFFFFF" fontSize="11" fontWeight="800" textAnchor="middle">
              {byPos['DH'].name.split(' ')[0].slice(0, 4)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
