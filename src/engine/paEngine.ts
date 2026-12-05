import type {
  FieldPosition,
  PitcherRole,
  Player,
  StadiumInfo,
} from '../types';
import {
  calcDefenseAtPos,
  calcPitcherStuff,
  conditionModifier,
  subGradeBonus,
} from './ratings';
import { clamp, SeededRng } from './rng';

export type PaOutcome =
  | 'SO'
  | 'BB'
  | 'HBP'
  | 'SINGLE'
  | 'DOUBLE'
  | 'TRIPLE'
  | 'HR'
  | 'OUT'
  | 'GIDP'
  | 'SAC_FLY'
  | 'SAC_BUNT'
  | 'ERROR';

export interface PaContext {
  batter: Player;
  pitcher: Player;
  catcher: Player;
  defenseByPos: Partial<Record<FieldPosition, Player>>;
  bases: [Player | null, Player | null, Player | null];
  outs: number;
  inning: number;
  scoreDiff: number; // batting team score - pitching team score
  pitcherPitches: number;
  pitcherRole: PitcherRole;
  stadium: StadiumInfo;
  isPinchHit?: boolean;
  batterHitsToday?: number;
  buntFreq?: 'high' | 'normal' | 'low';
}

export interface PaResolution {
  outcome: PaOutcome;
  pitches: number;
  zonePos?: FieldPosition;
  fielderId?: string;
  outfieldArmStrong?: boolean;
  battedType?: 'ground' | 'line' | 'fly';
}

function sigmoid(x: number): number {
  if (x > 12) return 1;
  if (x < -12) return 0;
  return 1 / (1 + Math.exp(-x));
}

const INFIELD_ZONES: FieldPosition[] = ['2B', 'SS', '3B', '1B'];
const OUTFIELD_ZONES: FieldPosition[] = ['CF', 'LF', 'RF'];

function pickFieldZone(rng: SeededRng, trajectory: number, power: number): {
  zone: FieldPosition;
  battedType: 'ground' | 'line' | 'fly';
} {
  // Higher trajectory/power yields more outfield flyballs
  const flyWeight = 0.36 + (trajectory - 2) * 0.08 + (power - 55) * 0.002;
  const lineWeight = 0.20;
  const r = rng.next();
  if (r < flyWeight) {
    const zRoll = rng.next();
    const zone: FieldPosition = zRoll < 0.38 ? 'CF' : zRoll < 0.69 ? 'LF' : 'RF';
    return { zone, battedType: 'fly' };
  }
  if (r < flyWeight + lineWeight) {
    const allZones: FieldPosition[] = ['SS', '2B', '3B', '1B', 'CF', 'LF', 'RF'];
    return { zone: rng.pick(allZones), battedType: 'line' };
  }
  const gRoll = rng.next();
  const zone: FieldPosition =
    gRoll < 0.34 ? 'SS' : gRoll < 0.66 ? '2B' : gRoll < 0.85 ? '3B' : '1B';
  return { zone, battedType: 'ground' };
}

export function attemptStealPrePa(
  runner: Player,
  catcher: Player,
  pitcher: Player,
  stealAggression: 'high' | 'normal' | 'low',
  outs: number,
  nextBaseOccupied: boolean,
  scoreDiff: number,
  rng: SeededRng,
): { attempted: boolean; success: boolean } {
  if (nextBaseOccupied || outs >= 2 || Math.abs(scoreDiff) > 5) {
    return { attempted: false, success: false };
  }
  const speed = runner.batter.speed;
  if (speed < 56) return { attempted: false, success: false };

  const stealTrait = subGradeBonus(runner.traits.steal);
  const aggBonus = stealAggression === 'high' ? 0.032 : stealAggression === 'low' ? -0.025 : 0;
  const attemptProb = clamp(
    0.015 + (speed - 56) * 0.0022 + stealTrait * 0.003 + aggBonus,
    0,
    0.24,
  );
  if (!rng.chance(attemptProb)) return { attempted: false, success: false };

  const catcherArm = catcher.batter.arm + (catcher.traits.specials.includes('レーザービーム') ? 6 : 0);
  const catcherSub = subGradeBonus(catcher.traits.catcherLead) * 0.3;
  const pitcherHold = (pitcher.pitcher.control - 55) * 0.15;
  const successLogit =
    0.85 +
    (speed - 65) * 0.035 +
    stealTrait * 0.08 -
    (catcherArm - 60) * 0.028 -
    catcherSub * 0.04 -
    pitcherHold * 0.04;
  const successProb = clamp(sigmoid(successLogit), 0.32, 0.90);
  return { attempted: true, success: rng.chance(successProb) };
}

export function resolvePlateAppearance(ctx: PaContext, rng: SeededRng): PaResolution {
  const {
    batter,
    pitcher,
    catcher,
    defenseByPos,
    bases,
    outs,
    inning,
    scoreDiff,
    pitcherPitches,
    pitcherRole,
    stadium,
    isPinchHit,
    batterHitsToday = 0,
    buntFreq = 'normal',
  } = ctx;

  // Check tactical sacrifice bunt (runner on 1B or 1B+2B, < 2 outs, close game, weak/contact batter or pitcher)
  const runnerOn1 = bases[0] !== null;
  const runnerOn2 = bases[1] !== null;
  if (
    outs < 2 &&
    (runnerOn1 || runnerOn2) &&
    !bases[2] &&
    Math.abs(scoreDiff) <= 2 &&
    inning >= 2
  ) {
    const isPitcherBatting = batter.primaryPos === 'P';
    const isBuntCandidate =
      isPitcherBatting ||
      (batter.batter.power < 48 && batter.batter.contact < 64 && inning >= 6);
    if (isBuntCandidate) {
      const freqMult = buntFreq === 'high' ? 1.45 : buntFreq === 'low' ? 0.55 : 1.0;
      const buntAttemptProb = isPitcherBatting
        ? clamp((outs === 0 ? 0.58 : 0.38) * freqMult, 0.15, 0.85)
        : clamp((outs === 0 ? 0.24 : 0.08) * freqMult, 0.02, 0.45);
      if (rng.chance(buntAttemptProb)) {
        const buntSkill = isPitcherBatting
          ? 0.72 + (batter.batter.contact - 25) * 0.004
          : 0.78 + (batter.batter.contact - 50) * 0.003;
        const pitches = clamp(Math.round(rng.normal(2.6, 1.0)), 1, 5);
        if (rng.chance(clamp(buntSkill, 0.55, 0.93))) {
          return { outcome: 'SAC_BUNT', pitches, zonePos: '1B', battedType: 'ground' };
        }
        return { outcome: 'OUT', pitches, zonePos: '1B', battedType: 'ground' };
      }
    }
  }

  // Condition adjustments
  const batCond = conditionModifier(batter.condition);
  const pitCond = conditionModifier(pitcher.condition);

  // Platoon adjustment
  let platoonEdge = 0;
  if (batter.bats === 'S') {
    platoonEdge = 1.8;
  } else if (batter.bats !== pitcher.throws) {
    platoonEdge = 2.4;
  } else {
    platoonEdge = -2.4;
  }
  if (pitcher.throws === 'L') {
    platoonEdge += subGradeBonus(batter.traits.vsLeft) * 0.55;
  }
  if (batter.bats === 'L') {
    platoonEdge -= subGradeBonus(pitcher.traits.vsLeft) * 0.45;
  }

  // RISP & special situational traits
  const risp = bases[1] !== null || bases[2] !== null;
  let sitContact = 0;
  let sitPower = 0;
  let sitPitcher = 0;

  if (risp) {
    sitContact += subGradeBonus(batter.traits.chance) * 0.65;
    sitPower += subGradeBonus(batter.traits.chance) * 0.45;
    sitPitcher += subGradeBonus(pitcher.traits.pinch) * 0.65;
  } else if (!bases[0] && batter.traits.specials.includes('チャンスメーカー')) {
    sitContact += 5;
  }

  if (bases[0] && bases[1] && bases[2] && batter.traits.specials.includes('満塁男')) {
    sitContact += 11;
    sitPower += 10;
  }
  if (inning >= 7 && scoreDiff <= 0 && scoreDiff >= -3 && batter.traits.specials.includes('サヨナラ男')) {
    sitContact += 7;
    sitPower += 7;
  }
  if (isPinchHit && batter.traits.specials.includes('代打○')) {
    sitContact += 8;
    sitPower += 8;
  }
  if (batterHitsToday >= 1 && batter.traits.specials.includes('固め打ち')) {
    sitContact += 5;
  }
  if (batter.traits.specials.includes('初球○')) {
    sitContact += 2.5;
    sitPower += 3;
  }

  // Pitcher stamina & fatigue degradation
  const pitchThreshold =
    pitcherRole === 'SP'
      ? 60 + pitcher.pitcher.stamina * 0.72
      : 18 + pitcher.pitcher.stamina * 0.35;
  const overPitches = Math.max(0, pitcherPitches - pitchThreshold);
  const fatigueDrop = overPitches * 0.42 + Math.max(0, pitcher.fatigue - 25) * 0.16;

  if (pitcherRole === 'SP' && inning >= 5 && pitcher.traits.specials.includes('尻上がり')) {
    sitPitcher += 5;
  }
  if (pitcherRole === 'SP' && inning <= 2 && pitcher.traits.specials.includes('スロースターター(赤)')) {
    sitPitcher -= 6;
  }

  // Catcher lead
  const catcherLeadBonus = subGradeBonus(catcher.traits.catcherLead) * 0.42;

  const isPitcherBatter = batter.primaryPos === 'P';
  const effContact = clamp(
    batter.batter.contact + batCond + platoonEdge + sitContact,
    isPitcherBatter ? 10 : 20,
    105,
  );
  const effPower = clamp(
    batter.batter.power + batCond * 0.8 + platoonEdge * 0.5 + sitPower,
    isPitcherBatter ? 8 : 18,
    105,
  );
  const effEye = clamp(
    batter.batter.eye + batCond * 0.5 + (batter.traits.specials.includes('選球眼') ? 8 : 0),
    12,
    105,
  );
  const effSpeed = clamp(batter.batter.speed + batCond * 0.3, 15, 102);

  const baseStuff = calcPitcherStuff(pitcher);
  const effStuff = clamp(
    baseStuff + pitCond + sitPitcher + catcherLeadBonus * 0.5 - fatigueDrop,
    20,
    108,
  );
  const effControl = clamp(
    pitcher.pitcher.control +
      pitCond * 0.8 +
      sitPitcher * 0.7 +
      catcherLeadBonus * 0.7 -
      fatigueDrop * 0.85,
    18,
    108,
  );

  // Pitch count estimation
  const pitchAvg =
    3.78 +
    (effEye - 55) * 0.013 +
    (batter.traits.specials.includes('粘り打ち') ? 0.65 : 0) -
    (batter.traits.specials.includes('初球○') ? 0.45 : 0);
  const pitches = clamp(Math.round(rng.normal(pitchAvg, 1.35)), 1, 10);

  // 1) Strikeout probability (target NPB ~19.5-21%)
  let kLogit =
    -1.60 +
    (effStuff - 67) * 0.016 +
    (effControl - 64) * 0.006 -
    (effContact - 64) * 0.015 -
    (effEye - 64) * 0.006;
  if (pitcher.traits.specials.includes('奪三振')) kLogit += 0.16;
  if (pitcher.traits.specials.includes('キレ○')) kLogit += 0.08;
  if (pitcher.traits.specials.includes('ノビ○')) kLogit += 0.08;
  if (pitcher.traits.specials.includes('クロスファイヤー')) kLogit += 0.07;
  if (batter.traits.specials.includes('アベレージヒッター')) kLogit -= 0.09;
  if (batter.traits.specials.includes('粘り打ち')) kLogit -= 0.15;
  if (batter.traits.specials.includes('選球眼')) kLogit -= 0.08;
  if (batter.traits.specials.includes('三振(赤)')) kLogit += 0.22;
  if (isPitcherBatter) kLogit += 0.55;

  const pSO = clamp(sigmoid(kLogit), 0.06, 0.50);
  if (rng.chance(pSO)) {
    return { outcome: 'SO', pitches };
  }

  // 2) Walk / HBP (target ~8.0% BB + ~0.8% HBP overall)
  let bbLogit =
    -2.20 +
    (effEye - 64) * 0.018 +
    (effPower - 64) * 0.004 -
    (effControl - 64) * 0.019 -
    catcherLeadBonus * 0.012;
  if (batter.traits.specials.includes('選球眼')) bbLogit += 0.18;
  if (pitcher.traits.specials.includes('四球(赤)')) bbLogit += 0.30;
  if (batter.traits.specials.includes('初球○')) bbLogit -= 0.12;
  if (isPitcherBatter) bbLogit -= 0.45;

  const pBB = clamp(sigmoid(bbLogit), 0.025, 0.26);
  if (rng.chance(pBB)) {
    return { outcome: 'BB', pitches };
  }

  const pHBP = clamp(0.009 + Math.max(0, 60 - effControl) * 0.00018, 0.004, 0.025);
  if (rng.chance(pHBP)) {
    return { outcome: 'HBP', pitches };
  }

  // 3) Ball in Play -> Home Run check (target ~2.1% of PAs => ~3.0% of BIP => ~95-115 HR/team/143G)
  let hrLogit =
    -3.70 +
    (effPower - 64) * 0.026 +
    (batter.batter.trajectory - 2) * 0.15 -
    (effStuff - 67) * 0.014 -
    (effControl - 64) * 0.005 +
    Math.log(stadium.hrFactor);
  if (batter.traits.specials.includes('パワーヒッター')) hrLogit += 0.22;
  if (batter.traits.specials.includes('広角打法')) hrLogit += 0.11;
  if (pitcher.traits.specials.includes('重い球')) hrLogit -= 0.18;
  if (pitcher.traits.specials.includes('逃げ球')) hrLogit -= 0.16;
  if (pitcher.traits.specials.includes('ノビ○')) hrLogit -= 0.08;
  if (pitcher.traits.specials.includes('一発(赤)')) hrLogit += 0.26;
  if (isPitcherBatter) hrLogit -= 1.5;

  const pHR = clamp(sigmoid(hrLogit), 0.001, 0.12);
  if (rng.chance(pHR)) {
    return { outcome: 'HR', pitches, battedType: 'fly' };
  }

  // 4) Non-HR Ball in Play: route to specific defensive zone
  const { zone, battedType } = pickFieldZone(rng, batter.batter.trajectory, effPower);
  const fielder = defenseByPos[zone] ?? catcher;
  const defStats = calcDefenseAtPos(fielder, zone);

  // Team average defense rating for overall coverage & range
  let teamDefSum = 0;
  let teamDefCount = 0;
  const checkZones: FieldPosition[] = [...INFIELD_ZONES, ...OUTFIELD_ZONES];
  for (const z of checkZones) {
    const p = defenseByPos[z];
    if (p) {
      teamDefSum += calcDefenseAtPos(p, z).fielding;
      teamDefCount++;
    }
  }
  const teamDefAvg = teamDefCount > 0 ? teamDefSum / teamDefCount : 64;

  // Target BABIP around .290-.300 for league average (~.250 BA)
  let babipLogit =
    -0.86 +
    (effContact - 64) * 0.0082 +
    (effPower - 64) * 0.002 +
    (effSpeed - 60) * 0.0075 -
    (effStuff - 67) * 0.008 -
    (defStats.fielding - 64) * 0.011 -
    (teamDefAvg - 64) * 0.005 +
    Math.log(stadium.hitFactor);

  if (battedType === 'line') babipLogit += 0.25;
  if (batter.traits.specials.includes('アベレージヒッター')) babipLogit += 0.10;
  if (batter.traits.specials.includes('流し打ち')) babipLogit += 0.07;
  if (batter.traits.specials.includes('ヘッスラ')) babipLogit += 0.04;
  if (fielder.traits.specials.includes('守備職人')) babipLogit -= 0.14;
  if (battedType === 'ground' && fielder.traits.specials.includes('高速チャージ')) babipLogit -= 0.10;
  if (isPitcherBatter) babipLogit -= 0.45;

  const pHit = clamp(sigmoid(babipLogit), 0.08, 0.54);
  if (rng.chance(pHit)) {
    const pTriple = clamp(0.020 + (effSpeed - 60) * 0.0010 + (effPower - 64) * 0.0002, 0.004, 0.075);
    const pDouble = clamp(
      0.185 +
        (effPower - 64) * 0.0022 +
        (effSpeed - 60) * 0.0009 +
        (batter.traits.specials.includes('広角打法') ? 0.03 : 0) -
        (fielder.traits.specials.includes('レーザービーム') ? 0.025 : 0),
      0.08,
      0.34,
    );
    const r = rng.next();
    if (r < pTriple) {
      return {
        outcome: 'TRIPLE',
        pitches,
        zonePos: zone,
        fielderId: fielder.id,
        battedType,
        outfieldArmStrong: defStats.arm >= 75,
      };
    }
    if (r < pTriple + pDouble) {
      return {
        outcome: 'DOUBLE',
        pitches,
        zonePos: zone,
        fielderId: fielder.id,
        battedType,
        outfieldArmStrong: defStats.arm >= 75,
      };
    }
    return {
      outcome: 'SINGLE',
      pitches,
      zonePos: zone,
      fielderId: fielder.id,
      battedType,
      outfieldArmStrong: defStats.arm >= 75,
    };
  }

  // 5) Out on Ball in Play -> check Error, GIDP, Sac Fly
  const errBase =
    0.024 +
    (64 - defStats.catching) * 0.00065 +
    (fielder.traits.specials.includes('エラー(赤)') ? 0.014 : 0) -
    (fielder.traits.specials.includes('守備職人') ? 0.008 : 0);
  if (rng.chance(clamp(errBase, 0.006, 0.060))) {
    return {
      outcome: 'ERROR',
      pitches,
      zonePos: zone,
      fielderId: fielder.id,
      battedType,
    };
  }

  if (
    outs < 2 &&
    bases[0] !== null &&
    battedType === 'ground' &&
    INFIELD_ZONES.includes(zone)
  ) {
    const pGidp = clamp(
      0.165 + (56 - effSpeed) * 0.0028 + (teamDefAvg - 56) * 0.0022,
      0.05,
      0.34,
    );
    if (rng.chance(pGidp)) {
      return {
        outcome: 'GIDP',
        pitches,
        zonePos: zone,
        fielderId: fielder.id,
        battedType,
      };
    }
  }

  if (
    outs < 2 &&
    bases[2] !== null &&
    battedType === 'fly' &&
    OUTFIELD_ZONES.includes(zone)
  ) {
    const runner3 = bases[2];
    const pSf = clamp(
      0.56 + (runner3.batter.speed - 55) * 0.004 - (defStats.arm - 56) * 0.005,
      0.22,
      0.85,
    );
    if (rng.chance(pSf)) {
      return {
        outcome: 'SAC_FLY',
        pitches,
        zonePos: zone,
        fielderId: fielder.id,
        battedType,
        outfieldArmStrong: defStats.arm >= 75,
      };
    }
  }

  return {
    outcome: 'OUT',
    pitches,
    zonePos: zone,
    fielderId: fielder.id,
    battedType,
    outfieldArmStrong: defStats.arm >= 75,
  };
}
