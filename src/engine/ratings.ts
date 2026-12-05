import { TRAIT_CATALOG } from '../data/traits';
import type {
  ConditionLevel,
  GameResult,
  GameState,
  GradeRank,
  LeagueId,
  Player,
  Position,
  SubGrade,
  TeamStanding,
} from '../types';
import { clamp } from './rng';

export interface RankColorStyle {
  bg: string;
  fg: string;
  border: string;
  bar: string;
}

export const PAWAPURO_RANK_COLORS: Record<GradeRank, RankColorStyle> = {
  S: { bg: '#FCE7F3', fg: '#9D174D', border: '#F472B6', bar: '#F472B6' }, // 薄ピンク
  A: { bg: '#EC4899', fg: '#FFFFFF', border: '#DB2777', bar: '#EC4899' }, // ピンク
  B: { bg: '#EF4444', fg: '#FFFFFF', border: '#DC2626', bar: '#EF4444' }, // 赤
  C: { bg: '#F97316', fg: '#FFFFFF', border: '#EA580C', bar: '#F97316' }, // オレンジ
  D: { bg: '#FACC15', fg: '#1E293B', border: '#EAB308', bar: '#EAB308' }, // 黄色
  E: { bg: '#22C55E', fg: '#FFFFFF', border: '#16A34A', bar: '#22C55E' }, // 緑
  F: { bg: '#3B82F6', fg: '#FFFFFF', border: '#2563EB', bar: '#3B82F6' }, // 青
  G: { bg: '#94A3B8', fg: '#FFFFFF', border: '#64748B', bar: '#94A3B8' }, // 灰色
};

export function getRankStyle(rank: GradeRank): RankColorStyle {
  return PAWAPURO_RANK_COLORS[rank];
}

export function ratingToRank(val: number): GradeRank {
  if (val >= 90) return 'S';
  if (val >= 80) return 'A';
  if (val >= 70) return 'B';
  if (val >= 60) return 'C';
  if (val >= 50) return 'D';
  if (val >= 40) return 'E';
  if (val >= 30) return 'F';
  return 'G';
}

export function velocityToRank(kmh: number): GradeRank {
  if (kmh >= 158) return 'S';
  if (kmh >= 153) return 'A';
  if (kmh >= 149) return 'B';
  if (kmh >= 145) return 'C';
  if (kmh >= 141) return 'D';
  if (kmh >= 137) return 'E';
  return 'F';
}

export function subGradeBonus(g: SubGrade): number {
  switch (g) {
    case 'A':
      return 9;
    case 'B':
      return 6;
    case 'C':
      return 3;
    case 'D':
      return 0;
    case 'E':
      return -3;
    case 'F':
      return -6;
    case 'G':
      return -9;
  }
}

export function conditionModifier(cond: ConditionLevel): number {
  switch (cond) {
    case 2:
      return 6.5;
    case 1:
      return 3.2;
    case 0:
      return 0;
    case -1:
      return -3.2;
    case -2:
      return -6.5;
  }
}

export function conditionLabel(cond: ConditionLevel): { text: string; color: string; emoji: string } {
  switch (cond) {
    case 2:
      return { text: '絶好調', color: '#EC4899', emoji: '▲▲' };
    case 1:
      return { text: '好調', color: '#F97316', emoji: '▲' };
    case 0:
      return { text: '普通', color: '#64748B', emoji: '―' };
    case -1:
      return { text: '不調', color: '#3B82F6', emoji: '▼' };
    case -2:
      return { text: '絶不調', color: '#6366F1', emoji: '▼▼' };
  }
}

export function calcPitcherStuff(player: Player): number {
  const velScore = clamp(((player.pitcher.velocity - 134) / 28) * 55 + 32, 20, 96);
  const totalBreak = player.pitcher.pitches.reduce((acc, p) => acc + p.level, 0);
  const varietyBonus = Math.max(0, player.pitcher.pitches.length - 1) * 3.5;
  const breakScore = clamp(24 + totalBreak * 4.5 + varietyBonus, 20, 98);
  let traitAdj = 0;
  if (player.traits.specials.includes('ノビ○')) traitAdj += 4;
  if (player.traits.specials.includes('キレ○')) traitAdj += 4;
  if (player.traits.specials.includes('重い球')) traitAdj += 3;
  if (player.traits.specials.includes('奪三振')) traitAdj += 3;
  if (player.traits.specials.includes('緩急○')) traitAdj += 2;
  if (player.traits.specials.includes('一発(赤)')) traitAdj -= 4;
  return clamp(Math.round(velScore * 0.52 + breakScore * 0.48 + traitAdj), 15, 99);
}

export function calcBatterOverall(player: Player): number {
  const b = player.batter;
  const trajBonus = (b.trajectory - 2) * 3;
  let base =
    b.contact * 0.28 +
    b.power * 0.28 +
    b.speed * 0.12 +
    b.eye * 0.11 +
    b.fielding * 0.11 +
    b.arm * 0.05 +
    b.catching * 0.05 +
    trajBonus;
  if (player.primaryPos === 'C') {
    base += subGradeBonus(player.traits.catcherLead) * 0.65;
  }
  if (player.traits.specials.includes('アベレージヒッター')) base += 3.5;
  if (player.traits.specials.includes('パワーヒッター')) base += 3.5;
  if (player.traits.specials.includes('広角打法')) base += 2.5;
  if (player.traits.specials.includes('守備職人')) base += 2;
  if (player.traits.specials.includes('選球眼')) base += 2;
  if (player.traits.specials.includes('三振(赤)')) base -= 2.5;
  if (player.traits.specials.includes('エラー(赤)')) base -= 2;
  return clamp(Math.round(base), 15, 99);
}

export function calcPitcherOverall(player: Player): number {
  const stuff = calcPitcherStuff(player);
  const ctrl = player.pitcher.control;
  const stam = player.pitcher.stamina;
  const stamWeight = player.pitcherRole === 'SP' ? 0.24 : 0.08;
  const ctrlWeight = player.pitcherRole === 'SP' ? 0.34 : 0.38;
  const stuffWeight = 1 - stamWeight - ctrlWeight;
  let base = stuff * stuffWeight + ctrl * ctrlWeight + stam * stamWeight;
  base += subGradeBonus(player.traits.pinch) * 0.28;
  base += subGradeBonus(player.traits.poise) * 0.2;
  if (player.traits.specials.includes('四球(赤)')) base -= 3.5;
  if (player.traits.specials.includes('スロースターター(赤)')) base -= 2;
  return clamp(Math.round(base), 15, 99);
}

export function calcPlayerOverall(player: Player): number {
  return player.primaryPos === 'P' ? calcPitcherOverall(player) : calcBatterOverall(player);
}

/**
 * Pawapuro-style star power number (★60 ~ ★799) for instant visual player recognition.
 */
export function calcPlayerStar(player: Player): number {
  const ovr = calcPlayerOverall(player);
  let star = Math.pow(clamp(ovr, 18, 99), 1.35) * 1.22;

  for (const sp of player.traits.specials) {
    const info = TRAIT_CATALOG[sp];
    if (info?.polarity === 'negative') star -= 10;
    else star += 8;
  }

  if (player.primaryPos === 'P') {
    const totalBreak = player.pitcher.pitches.reduce((s, p) => s + p.level, 0);
    star += (totalBreak - 6) * 4;
  } else {
    star += (player.batter.trajectory - 2) * 8;
  }

  return clamp(Math.round(star), 60, 799);
}

export function getStarTierStyle(star: number): { bg: string; fg: string; border: string; starColor: string } {
  if (star >= 480) {
    return { bg: '#FCE7F3', fg: '#9D174D', border: '#F472B6', starColor: '#EC4899' };
  }
  if (star >= 380) {
    return { bg: '#FEE2E2', fg: '#991B1B', border: '#FCA5A5', starColor: '#EF4444' };
  }
  if (star >= 290) {
    return { bg: '#FEF3C7', fg: '#92400E', border: '#FCD34D', starColor: '#F59E0B' };
  }
  if (star >= 210) {
    return { bg: '#DCFCE7', fg: '#166534', border: '#86EFAC', starColor: '#22C55E' };
  }
  return { bg: '#F1F5F9', fg: '#475569', border: '#CBD5E1', starColor: '#64748B' };
}

/**
 * Proficiency-adjusted fielding & catching when a player plays a specific position.
 */
export function calcDefenseAtPos(
  player: Player,
  pos: Position | 'DH',
): { fielding: number; catching: number; arm: number; proficiency: number } {
  if (pos === 'DH') {
    return { fielding: 50, catching: 50, arm: 50, proficiency: 100 };
  }
  let prof = 100;
  if (player.primaryPos !== pos) {
    const sub = player.subPositions[pos];
    if (sub !== undefined) {
      prof = sub;
    } else if (
      (['LF', 'CF', 'RF'].includes(player.primaryPos) && ['LF', 'CF', 'RF'].includes(pos)) ||
      (['1B', '3B'].includes(player.primaryPos) && ['1B', '3B'].includes(pos)) ||
      (['2B', 'SS'].includes(player.primaryPos) && ['2B', 'SS'].includes(pos))
    ) {
      prof = 55;
    } else {
      prof = pos === 'C' || pos === 'SS' ? 28 : 40;
    }
  }
  const factor = 0.45 + 0.55 * (prof / 100);
  const cond = conditionModifier(player.condition) * 0.45;
  const traitField = player.traits.specials.includes('守備職人') ? 8 : 0;
  const traitArm = player.traits.specials.includes('レーザービーム') ? 8 : 0;
  const traitErr = player.traits.specials.includes('エラー(赤)') ? -10 : 0;
  return {
    fielding: clamp(player.batter.fielding * factor + cond + traitField, 10, 105),
    catching: clamp(player.batter.catching * factor + cond + traitErr, 10, 105),
    arm: clamp(player.batter.arm * (0.65 + 0.35 * (prof / 100)) + traitArm, 15, 105),
    proficiency: prof,
  };
}

export function calcTeamRatings(
  players: Player[],
): { offense: number; pitching: number; defense: number; overall: number } {
  const healthy = players.filter(
    (p) => !p.injury && p.rosterStatus !== 'retired' && p.rosterStatus !== 'mlb',
  );
  const batters = healthy
    .filter((p) => p.primaryPos !== 'P')
    .sort((a, b) => calcBatterOverall(b) - calcBatterOverall(a))
    .slice(0, 11);
  const pitchers = healthy
    .filter((p) => p.primaryPos === 'P')
    .sort((a, b) => calcPitcherOverall(b) - calcPitcherOverall(a))
    .slice(0, 11);

  const offense =
    batters.length > 0
      ? Math.round(
          batters.reduce(
            (s, p) => s + p.batter.contact * 0.42 + p.batter.power * 0.44 + p.batter.speed * 0.14,
            0,
          ) / batters.length,
        )
      : 50;
  const defense =
    batters.length > 0
      ? Math.round(
          batters.reduce(
            (s, p) => s + p.batter.fielding * 0.5 + p.batter.catching * 0.3 + p.batter.arm * 0.2,
            0,
          ) / batters.length,
        )
      : 50;
  const pitching =
    pitchers.length > 0
      ? Math.round(pitchers.reduce((s, p) => s + calcPitcherOverall(p), 0) / pitchers.length)
      : 50;

  return {
    offense: clamp(offense, 20, 99),
    pitching: clamp(pitching, 20, 99),
    defense: clamp(defense, 20, 99),
    overall: clamp(Math.round(offense * 0.4 + pitching * 0.42 + defense * 0.18), 20, 99),
  };
}

export function formatSalary(manYen: number): string {
  if (manYen >= 10000) {
    const oku = Math.floor(manYen / 10000);
    const man = manYen % 10000;
    return man > 0 ? `${oku}億${man.toLocaleString()}万円` : `${oku}億円`;
  }
  return `${manYen.toLocaleString()}万円`;
}

export function formatFunds(manYen: number): string {
  const sign = manYen < 0 ? '-' : '';
  const abs = Math.abs(Math.round(manYen));
  if (abs >= 10000) {
    const oku = (abs / 10000).toFixed(1);
    return `${sign}${oku}億円`;
  }
  return `${sign}${abs.toLocaleString()}万円`;
}

export function formatInnings(outs: number): string {
  const whole = Math.floor(outs / 3);
  const rem = outs % 3;
  return rem === 0 ? `${whole}` : `${whole}.${rem}`;
}

export function formatAvg(hits: number, ab: number): string {
  if (ab <= 0) return '.---';
  const val = hits / ab;
  if (val >= 1) return val.toFixed(3);
  return val.toFixed(3).slice(1); // ".285"
}

export function formatEra(er: number, outs: number): string {
  if (outs <= 0) return er > 0 ? '99.99' : '-.--';
  return ((er * 27) / outs).toFixed(2);
}

export function formatOps(
  hits: number,
  doubles: number,
  triples: number,
  hr: number,
  bb: number,
  hbp: number,
  ab: number,
  sf: number,
): string {
  const obpDen = ab + bb + hbp + sf;
  if (ab <= 0 || obpDen <= 0) return '.---';
  const obp = (hits + bb + hbp) / obpDen;
  const singles = hits - doubles - triples - hr;
  const tb = singles + doubles * 2 + triples * 3 + hr * 4;
  const slg = tb / ab;
  const ops = obp + slg;
  return ops >= 1 ? ops.toFixed(3) : ops.toFixed(3).slice(1);
}

export function posLabelJa(pos: Position | 'DH'): string {
  switch (pos) {
    case 'P':
      return '投';
    case 'C':
      return '捕';
    case '1B':
      return '一';
    case '2B':
      return '二';
    case '3B':
      return '三';
    case 'SS':
      return '遊';
    case 'LF':
      return '左';
    case 'CF':
      return '中';
    case 'RF':
      return '右';
    case 'DH':
      return '指';
  }
}

export function calcStandingsFromResults(
  state: Pick<GameState, 'teams' | 'teamOrder'>,
  results: readonly GameResult[],
  league: LeagueId,
): TeamStanding[] {
  const leagueTeams = state.teamOrder
    .map((id) => state.teams[id])
    .filter((t) => t && t.league === league);

  const map: Record<
    string,
    {
      wins: number;
      losses: number;
      draws: number;
      runsScored: number;
      runsAllowed: number;
      history: ('W' | 'L' | 'D')[];
    }
  > = {};

  for (const t of leagueTeams) {
    map[t.id] = { wins: 0, losses: 0, draws: 0, runsScored: 0, runsAllowed: 0, history: [] };
  }

  for (const g of results) {
    if (g.stage !== 'regular') continue;
    const h = map[g.homeTeamId];
    const a = map[g.awayTeamId];
    if (h) {
      h.runsScored += g.homeScore;
      h.runsAllowed += g.awayScore;
      if (g.homeScore > g.awayScore) {
        h.wins++;
        h.history.push('W');
      } else if (g.homeScore < g.awayScore) {
        h.losses++;
        h.history.push('L');
      } else {
        h.draws++;
        h.history.push('D');
      }
    }
    if (a) {
      a.runsScored += g.awayScore;
      a.runsAllowed += g.homeScore;
      if (g.awayScore > g.homeScore) {
        a.wins++;
        a.history.push('W');
      } else if (g.awayScore < g.homeScore) {
        a.losses++;
        a.history.push('L');
      } else {
        a.draws++;
        a.history.push('D');
      }
    }
  }

  const standings: TeamStanding[] = leagueTeams.map((t) => {
    const rec = map[t.id];
    const dec = rec.wins + rec.losses;
    const pct = dec > 0 ? rec.wins / dec : 0.5;
    let streak = 0;
    for (let i = rec.history.length - 1; i >= 0; i--) {
      const res = rec.history[i];
      if (res === 'D') continue;
      if (streak === 0) {
        streak = res === 'W' ? 1 : -1;
      } else if (streak > 0 && res === 'W') {
        streak++;
      } else if (streak < 0 && res === 'L') {
        streak--;
      } else {
        break;
      }
    }
    return {
      teamId: t.id,
      league,
      games: rec.wins + rec.losses + rec.draws,
      wins: rec.wins,
      losses: rec.losses,
      draws: rec.draws,
      pct,
      gb: 0,
      runsScored: rec.runsScored,
      runsAllowed: rec.runsAllowed,
      streak,
      last10: rec.history.slice(-10),
    };
  });

  standings.sort((a, b) => {
    if (Math.abs(b.pct - a.pct) > 1e-6) return b.pct - a.pct;
    return b.wins - a.wins;
  });

  if (standings.length > 0) {
    const top = standings[0];
    for (const s of standings) {
      const diff = (top.wins - s.wins + (s.losses - top.losses)) / 2;
      s.gb = Math.max(0, Math.round(diff * 2) / 2);
    }
  }

  return standings;
}
