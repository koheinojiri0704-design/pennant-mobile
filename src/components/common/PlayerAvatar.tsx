interface AvatarInput {
  id: string;
  name: string;
  age?: number;
  isForeign?: boolean;
  awakened?: boolean;
}

interface Props {
  player: AvatarInput;
  teamColor?: string;
  secondaryColor?: string;
  size?: number;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickFromHash<T>(hash: number, shift: number, list: readonly T[]): T {
  const idx = ((hash >>> shift) ^ (hash >>> (shift + 7))) % list.length;
  return list[Math.abs(idx)];
}

const JP_SKINS = ['#F7D5B8', '#F2C7A5', '#E8B892', '#DDA880'] as const;
const FOREIGN_SKINS = ['#F8D9C0', '#E5B48C', '#C98E63', '#9B643D', '#754829'] as const;

const JP_HAIR_COLORS = ['#1E222B', '#282422', '#3B2F2F', '#2C2623'] as const;
const FOREIGN_HAIR_COLORS = ['#1E222B', '#4A3423', '#7A5434', '#A67C46', '#2A2220'] as const;

export function PlayerAvatar({
  player,
  teamColor = '#1E3A8A',
  secondaryColor = '#0F172A',
  size = 36,
}: Props) {
  const h1 = hashString(player.id);
  const h2 = hashString(`${player.name}_${player.id}`);
  const age = player.age ?? 25;

  const skin = player.isForeign
    ? pickFromHash(h1, 0, FOREIGN_SKINS)
    : pickFromHash(h1, 0, JP_SKINS);
  const hairBase = player.isForeign
    ? pickFromHash(h2, 3, FOREIGN_HAIR_COLORS)
    : pickFromHash(h2, 3, JP_HAIR_COLORS);
  const hairColor = age >= 37 && (h1 & 1) === 1 ? '#575E6B' : hairBase;

  const eyeStyle = (h1 >>> 5) % 6; // 0..5
  const browStyle = (h2 >>> 8) % 4; // 0..3
  const mouthStyle = (h1 >>> 11) % 4; // 0..3
  const hairStyle = (h2 >>> 14) % 5; // 0..4 (sideburns / bangs peeking under cap)
  const hasEyeBlack = ((h1 >>> 17) % 100) < 18;
  const hasGlasses = !hasEyeBlack && ((h2 >>> 19) % 100) < 9;
  const beardMode =
    age >= 25 || player.isForeign
      ? ((h1 >>> 21) % 100) < 22
        ? ((h2 >>> 23) % 3) + 1 // 1=goatee, 2=mustache, 3=chin beard
        : 0
      : 0;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      style={{
        display: 'block',
        flexShrink: 0,
        borderRadius: '10px',
        background: 'linear-gradient(180deg, #E2E8F0 0%, #CBD5E1 100%)',
        border: player.awakened ? '1.5px solid #F59E0B' : '1px solid #CBD5E1',
      }}
      aria-hidden="true"
    >
      {/* Jersey & Collar */}
      <path d="M 10 64 C 12 49, 20 46, 32 46 C 44 46, 52 49, 54 64 Z" fill={teamColor} />
      <path d="M 24 47 L 32 58 L 40 47" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M 27 47 L 32 55 L 37 47 Z" fill={secondaryColor} />

      {/* Neck */}
      <rect x="26" y="39" width="12" height="10" rx="4" fill={skin} />
      <path d="M 26 42 Q 32 45 38 42" fill="rgba(0,0,0,0.12)" />

      {/* Ears */}
      <ellipse cx="15" cy="31" rx="3.4" ry="5" fill={skin} stroke="rgba(0,0,0,0.14)" strokeWidth="0.8" />
      <ellipse cx="49" cy="31" rx="3.4" ry="5" fill={skin} stroke="rgba(0,0,0,0.14)" strokeWidth="0.8" />

      {/* Head (Pawapuro rounded-jaw silhouette) */}
      <path
        d="M 16 24 C 16 14, 48 14, 48 24 L 47.5 34 C 47 41.5, 40 45, 32 45 C 24 45, 17 41.5, 16.5 34 Z"
        fill={skin}
        stroke="rgba(0,0,0,0.16)"
        strokeWidth="0.9"
      />

      {/* Side hair / bangs under cap */}
      <path d="M 16 24 L 18.5 29 L 17 31 L 15.5 27 Z" fill={hairColor} />
      <path d="M 48 24 L 45.5 29 L 47 31 L 48.5 27 Z" fill={hairColor} />
      {hairStyle === 1 && (
        <path d="M 20 20 Q 25 25 29 20 Q 35 25 44 20" fill={hairColor} />
      )}
      {hairStyle === 2 && (
        <path d="M 18 21 L 24 25 L 28 21 L 34 25 L 40 21 L 46 22 L 46 19 L 18 19 Z" fill={hairColor} />
      )}
      {hairStyle === 3 && (
        <>
          <rect x="15.8" y="25" width="2.8" height="8" rx="1.2" fill={hairColor} />
          <rect x="45.4" y="25" width="2.8" height="8" rx="1.2" fill={hairColor} />
        </>
      )}

      {/* Baseball Cap */}
      <path d="M 14.5 22 C 15 9, 49 9, 49.5 22 Z" fill={teamColor} stroke={secondaryColor} strokeWidth="0.8" />
      {/* Cap front panel & emblem */}
      <path d="M 26 11.5 L 38 11.5 L 36.5 19.5 L 27.5 19.5 Z" fill={secondaryColor} opacity="0.35" />
      <circle cx="32" cy="15.5" r="2.2" fill="#FFFFFF" opacity="0.92" />
      {/* Cap Brim */}
      <path d="M 13.5 21.5 Q 32 16.5 50.5 21.5 Q 32 23.8 13.5 21.5 Z" fill={secondaryColor} />
      <path d="M 15.5 21.5 Q 32 18.5 48.5 21.5" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" />

      {/* Eyebrows */}
      {browStyle === 0 && (
        <>
          <path d="M 20 26.5 L 27.5 27.5" stroke={hairColor} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M 44 26.5 L 36.5 27.5" stroke={hairColor} strokeWidth="2.1" strokeLinecap="round" />
        </>
      )}
      {browStyle === 1 && (
        <>
          <path d="M 20 27.5 Q 24 25.2 27.5 27.2" fill="none" stroke={hairColor} strokeWidth="1.9" strokeLinecap="round" />
          <path d="M 36.5 27.2 Q 40 25.2 44 27.5" fill="none" stroke={hairColor} strokeWidth="1.9" strokeLinecap="round" />
        </>
      )}
      {browStyle === 2 && (
        <>
          <path d="M 19.5 27.2 L 28 27.2" stroke={hairColor} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M 36 27.2 L 44.5 27.2" stroke={hairColor} strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
      {browStyle === 3 && (
        <>
          <path d="M 20 27.8 L 27.5 26.4" stroke={hairColor} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M 44 27.8 L 36.5 26.4" stroke={hairColor} strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {/* Eyes (Pawapuro expressive eyes) */}
      {eyeStyle === 0 && (
        <>
          <ellipse cx="24" cy="31" rx="2.6" ry="3.1" fill="#111827" />
          <ellipse cx="40" cy="31" rx="2.6" ry="3.1" fill="#111827" />
          <circle cx="24.8" cy="30" r="0.9" fill="#FFFFFF" />
          <circle cx="40.8" cy="30" r="0.9" fill="#FFFFFF" />
        </>
      )}
      {eyeStyle === 1 && (
        <>
          <rect x="20.8" y="29.5" width="6.2" height="3.2" rx="1.4" fill="#111827" />
          <rect x="37" y="29.5" width="6.2" height="3.2" rx="1.4" fill="#111827" />
          <circle cx="24.6" cy="30.5" r="0.8" fill="#FFFFFF" />
          <circle cx="40.8" cy="30.5" r="0.8" fill="#FFFFFF" />
        </>
      )}
      {eyeStyle === 2 && (
        <>
          <circle cx="24" cy="31" r="2.7" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1" />
          <circle cx="40" cy="31" r="2.7" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1" />
          <circle cx="24" cy="31" r="1.5" fill="#111827" />
          <circle cx="40" cy="31" r="1.5" fill="#111827" />
        </>
      )}
      {eyeStyle === 3 && (
        <>
          <path d="M 20.5 31 Q 24 29.2 27.5 31" fill="none" stroke="#111827" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M 36.5 31 Q 40 29.2 43.5 31" fill="none" stroke="#111827" strokeWidth="2.1" strokeLinecap="round" />
        </>
      )}
      {eyeStyle === 4 && (
        <>
          <ellipse cx="24" cy="31.2" rx="2.8" ry="2.2" fill="#111827" />
          <ellipse cx="40" cy="31.2" rx="2.8" ry="2.2" fill="#111827" />
          <circle cx="24.6" cy="30.6" r="0.8" fill="#FFFFFF" />
          <circle cx="40.6" cy="30.6" r="0.8" fill="#FFFFFF" />
        </>
      )}
      {eyeStyle === 5 && (
        <>
          <path d="M 20.5 31.5 Q 24 28.5 27.5 31.5" fill="none" stroke="#111827" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M 36.5 31.5 Q 40 28.5 43.5 31.5" fill="none" stroke="#111827" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="24" cy="31.5" r="1.3" fill="#111827" />
          <circle cx="40" cy="31.5" r="1.3" fill="#111827" />
        </>
      )}

      {/* Eye Black */}
      {hasEyeBlack && (
        <>
          <rect x="20.5" y="34.2" width="6.5" height="1.8" rx="0.8" fill="#1E293B" opacity="0.82" />
          <rect x="37" y="34.2" width="6.5" height="1.8" rx="0.8" fill="#1E293B" opacity="0.82" />
        </>
      )}

      {/* Sports Glasses */}
      {hasGlasses && (
        <g stroke="#1E293B" strokeWidth="1.2" fill="rgba(255,255,255,0.18)">
          <rect x="19" y="28" width="9.5" height="6.2" rx="2" />
          <rect x="35.5" y="28" width="9.5" height="6.2" rx="2" />
          <line x1="28.5" y1="30.8" x2="35.5" y2="30.8" />
        </g>
      )}

      {/* Nose */}
      <path d="M 32 32.5 L 31 35.5 L 33 35.8" fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="1.1" strokeLinecap="round" />

      {/* Facial Hair */}
      {beardMode === 1 && (
        <path d="M 28.5 41.5 Q 32 45.2 35.5 41.5 L 34.5 44.5 Q 32 45.5 29.5 44.5 Z" fill={hairColor} opacity="0.85" />
      )}
      {beardMode === 2 && (
        <path d="M 27.5 37.4 Q 32 35.8 36.5 37.4" fill="none" stroke={hairColor} strokeWidth="2.1" strokeLinecap="round" />
      )}
      {beardMode === 3 && (
        <path d="M 22 38.5 Q 32 47 42 38.5 Q 38 45 32 45 Q 26 45 22 38.5 Z" fill={hairColor} opacity="0.65" />
      )}

      {/* Mouth */}
      {mouthStyle === 0 && (
        <path d="M 27.5 38.8 Q 32 42 36.5 38.8" fill="none" stroke="#991B1B" strokeWidth="1.6" strokeLinecap="round" />
      )}
      {mouthStyle === 1 && (
        <path d="M 28 39.2 L 36 39.2" stroke="#7F1D1D" strokeWidth="1.6" strokeLinecap="round" />
      )}
      {mouthStyle === 2 && (
        <path d="M 27 38.5 Q 32 43 37 38.5 Z" fill="#FFFFFF" stroke="#991B1B" strokeWidth="1.2" />
      )}
      {mouthStyle === 3 && (
        <path d="M 28.5 39.6 Q 32 38.4 35.8 39.2" fill="none" stroke="#7F1D1D" strokeWidth="1.6" strokeLinecap="round" />
      )}

      {/* Awakened Sparkle */}
      {player.awakened && (
        <g transform="translate(51, 5)">
          <circle cx="5" cy="5" r="6" fill="#F59E0B" />
          <path d="M 5 1 L 6.1 3.9 L 9 5 L 6.1 6.1 L 5 9 L 3.9 6.1 L 1 5 L 3.9 3.9 Z" fill="#FFFFFF" />
        </g>
      )}
    </svg>
  );
}
