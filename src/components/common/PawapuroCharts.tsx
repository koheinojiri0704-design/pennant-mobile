import type { BreakingPitch, Handedness, PitchType } from '../../types';

export function TrajectoryArrow({ trajectory }: { trajectory: 1 | 2 | 3 | 4 }) {
  const color =
    trajectory === 4
      ? '#EC4899'
      : trajectory === 3
        ? '#F97316'
        : trajectory === 2
          ? '#EAB308'
          : '#22C55E';

  const paths: Record<1 | 2 | 3 | 4, string> = {
    1: 'M 4 22 Q 16 20 26 17',
    2: 'M 4 22 Q 15 16 25 11',
    3: 'M 4 22 Q 13 12 24 6',
    4: 'M 4 23 Q 11 8 23 3',
  };

  const heads: Record<1 | 2 | 3 | 4, string> = {
    1: '22,14 28,16.5 23.5,21',
    2: '20.5,8.5 27.5,10 23.5,15',
    3: '19,4.5 26.5,5 23,11',
    4: '18,2 25.5,2 23,8.5',
  };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
      <svg width="30" height="26" viewBox="0 0 32 26" aria-hidden="true">
        <rect x="1" y="1" width="30" height="24" rx="5" fill="#F1F5F9" stroke="#CBD5E1" />
        <path d={paths[trajectory]} fill="none" stroke={color} strokeWidth="3.2" strokeLinecap="round" />
        <polygon points={heads[trajectory]} fill={color} />
      </svg>
      <span className="tabular" style={{ fontWeight: 900, fontSize: '14px', color }}>
        {trajectory}
      </span>
    </div>
  );
}

interface AxisSpec {
  key: 'left' | 'downLeft' | 'down' | 'downRight' | 'right';
  dx: number;
  dy: number;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
}

const AXES: Record<AxisSpec['key'], AxisSpec> = {
  left: { key: 'left', dx: -1, dy: 0, labelX: 10, labelY: 78, anchor: 'start' },
  downLeft: { key: 'downLeft', dx: -0.72, dy: 0.72, labelX: 14, labelY: 144, anchor: 'start' },
  down: { key: 'down', dx: 0, dy: 1, labelX: 125, labelY: 158, anchor: 'middle' },
  downRight: { key: 'downRight', dx: 0.72, dy: 0.72, labelX: 236, labelY: 144, anchor: 'end' },
  right: { key: 'right', dx: 1, dy: 0, labelX: 240, labelY: 78, anchor: 'end' },
};

function getPitchAxis(type: PitchType, throwsHand: Handedness): AxisSpec['key'] {
  const flip = (k: AxisSpec['key']): AxisSpec['key'] => {
    if (throwsHand === 'R') return k;
    if (k === 'left') return 'right';
    if (k === 'right') return 'left';
    if (k === 'downLeft') return 'downRight';
    if (k === 'downRight') return 'downLeft';
    return 'down';
  };
  switch (type) {
    case 'slider':
    case 'cutter':
      return flip('right');
    case 'curve':
      return flip('downRight');
    case 'fork':
      return 'down';
    case 'changeup':
    case 'sinker':
      return flip('downLeft');
    case 'shuuto':
      return flip('left');
  }
}

export function PitchCompass({
  pitches,
  throwsHand,
}: {
  pitches: BreakingPitch[];
  throwsHand: Handedness;
}) {
  const cx = 125;
  const cy = 62;
  const startR = 16;
  const stepLen = 8;

  // Group by axis (if two pitches share an axis, display primary higher level on compass and list all below)
  const axisPitchMap: Partial<Record<AxisSpec['key'], BreakingPitch>> = {};
  for (const pt of pitches) {
    const ax = getPitchAxis(pt.type, throwsHand);
    const cur = axisPitchMap[ax];
    if (!cur || pt.level > cur.level) {
      axisPitchMap[ax] = pt;
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
      <svg
        viewBox="0 0 250 166"
        width="100%"
        style={{ maxWidth: '280px', display: 'block', background: '#0F1D33', borderRadius: '12px', padding: '4px' }}
        aria-label="変化球チャート"
      >
        {/* Subtle rings */}
        <circle cx={cx} cy={cy} r="44" fill="none" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
        <circle cx={cx} cy={cy} r="68" fill="none" stroke="rgba(255,255,255,0.06)" />

        {/* Empty 5 axes */}
        {(Object.values(AXES) as AxisSpec[]).map((ax) => {
          const pitch = axisPitchMap[ax.key];
          return (
            <g key={ax.key}>
              <line
                x1={cx + ax.dx * startR}
                y1={cy + ax.dy * startR}
                x2={cx + ax.dx * (startR + stepLen * 7)}
                y2={cy + ax.dy * (startR + stepLen * 7)}
                stroke="rgba(148, 163, 184, 0.25)"
                strokeWidth="4"
                strokeLinecap="round"
              />
              {/* 7 segmented bars */}
              {Array.from({ length: 7 }, (_, i) => {
                const active = pitch ? i < pitch.level : false;
                const r1 = startR + i * stepLen + 1;
                const r2 = startR + (i + 1) * stepLen - 1.5;
                const segColor =
                  i >= 5 ? '#EC4899' : i >= 3 ? '#F97316' : '#38BDF8';
                return (
                  <line
                    key={i}
                    x1={cx + ax.dx * r1}
                    y1={cy + ax.dy * r1}
                    x2={cx + ax.dx * r2}
                    y2={cy + ax.dy * r2}
                    stroke={active ? segColor : 'rgba(255,255,255,0.08)'}
                    strokeWidth="6"
                    strokeLinecap="butt"
                  />
                );
              })}

              {pitch && (
                <text
                  x={ax.labelX}
                  y={ax.labelY}
                  fill="#F8FAFC"
                  fontSize="9.5"
                  fontWeight="800"
                  textAnchor={ax.anchor}
                >
                  {pitch.name} {pitch.level}
                </text>
              )}
            </g>
          );
        })}

        {/* Central Baseball */}
        <circle cx={cx} cy={cy} r="13" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
        <path d={`M ${cx - 5} ${cy - 9} Q ${cx - 1} ${cy} ${cx - 5} ${cy + 9}`} fill="none" stroke="#DC2626" strokeWidth="1.4" />
        <path d={`M ${cx + 5} ${cy - 9} Q ${cx + 1} ${cy} ${cx + 5} ${cy + 9}`} fill="none" stroke="#DC2626" strokeWidth="1.4" />
        <text x={cx} y="24" fill="#94A3B8" fontSize="9" fontWeight="700" textAnchor="middle">
          {throwsHand === 'L' ? '左投' : '右投'}
        </text>
      </svg>

      {/* Full pitch list chips */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', justifyContent: 'center' }}>
        {pitches.map((pt, i) => (
          <span
            key={i}
            style={{
              padding: '3px 9px',
              borderRadius: '7px',
              background: '#EFF6FF',
              border: '1px solid #BFDBFE',
              fontSize: '12px',
              fontWeight: 800,
              color: '#1E3A8A',
            }}
          >
            {pt.name} <span className="tabular">Lv.{pt.level}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
