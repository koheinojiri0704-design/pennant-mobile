import type {
  FieldPosition,
  LineupSlot,
  Player,
  Position,
  Team,
} from '../types';
import {
  calcBatterOverall,
  calcDefenseAtPos,
  calcPitcherOverall,
  calcPlayerOverall,
  conditionModifier,
} from './ratings';

const FIELD_POSITIONS: FieldPosition[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

export const MAX_ICHIGUN_PLAYERS = 31;
export const MAX_ICHIGUN_FOREIGN = 4;
export const MAX_ROSTER_PLAYERS = 70;

function scorePlayerAtPos(p: Player, pos: FieldPosition): number {
  const def = calcDefenseAtPos(p, pos);
  const off =
    p.batter.contact * 0.34 +
    p.batter.power * 0.36 +
    p.batter.speed * 0.14 +
    p.batter.eye * 0.12 +
    conditionModifier(p.condition) * 0.5;
  const posWeight = pos === 'C' || pos === 'SS' ? 0.45 : pos === '2B' || pos === 'CF' || pos === '3B' ? 0.34 : 0.20;
  const profBonus = def.proficiency >= 90 ? 12 : def.proficiency >= 70 ? 2 : -22;
  const leadBonus = pos === 'C' ? (p.traits.catcherLead === 'A' ? 8 : p.traits.catcherLead === 'B' ? 5 : 0) : 0;
  return off * (1 - posWeight) + def.fielding * posWeight + profBonus + leadBonus;
}

export function buildOptimalLineup(
  ichigunBatters: Player[],
  useDH: boolean,
): LineupSlot[] {
  const available = ichigunBatters.filter((p) => p.primaryPos !== 'P' && !p.injury);
  const chosen: Record<FieldPosition, Player | null> = {
    C: null,
    '1B': null,
    '2B': null,
    '3B': null,
    SS: null,
    LF: null,
    CF: null,
    RF: null,
  };
  const usedIds = new Set<string>();

  // Assign scarce positions first: C -> SS -> CF -> 2B -> 3B -> LF -> RF -> 1B
  const orderOfScarcity: FieldPosition[] = ['C', 'SS', 'CF', '2B', '3B', 'LF', 'RF', '1B'];
  for (const pos of orderOfScarcity) {
    const candidates = available
      .filter((p) => !usedIds.has(p.id))
      .sort((a, b) => scorePlayerAtPos(b, pos) - scorePlayerAtPos(a, pos));
    if (candidates.length > 0) {
      chosen[pos] = candidates[0];
      usedIds.add(candidates[0].id);
    }
  }

  let dhPlayer: Player | null = null;
  if (useDH) {
    const dhCandidates = available
      .filter((p) => !usedIds.has(p.id))
      .sort((a, b) => {
        const offA = a.batter.contact * 0.42 + a.batter.power * 0.48 + a.batter.eye * 0.1;
        const offB = b.batter.contact * 0.42 + b.batter.power * 0.48 + b.batter.eye * 0.1;
        return offB - offA;
      });
    if (dhCandidates.length > 0) {
      dhPlayer = dhCandidates[0];
      usedIds.add(dhPlayer.id);
    }
  }

  const starters: { player: Player; pos: Position | 'DH' }[] = [];
  for (const pos of FIELD_POSITIONS) {
    const p = chosen[pos];
    if (p) starters.push({ player: p, pos });
  }
  if (useDH && dhPlayer) {
    starters.push({ player: dhPlayer, pos: 'DH' });
  }

  // Fallback if fewer than 8 position players available
  while (starters.length < (useDH ? 9 : 8)) {
    const extra = available.find((p) => !usedIds.has(p.id));
    if (!extra) break;
    const missingPos = FIELD_POSITIONS.find((pos) => !starters.some((s) => s.pos === pos)) ?? 'DH';
    starters.push({ player: extra, pos: missingPos });
    usedIds.add(extra.id);
  }

  // Order batters 1..9 (or 1..8 + P slot)
  const sortedByOffense = [...starters].sort((a, b) => {
    const sA = a.player.batter.contact + a.player.batter.power + conditionModifier(a.player.condition);
    const sB = b.player.batter.contact + b.player.batter.power + conditionModifier(b.player.condition);
    return sB - sA;
  });

  // Assign batting slots: #1 fast+OBP, #2 balanced, #3 best contact/power, #4 highest power, #5 good power
  const pool = [...sortedByOffense];
  const takeBest = (scorer: (item: { player: Player; pos: Position | 'DH' }) => number) => {
    if (pool.length === 0) return null;
    let bestIdx = 0;
    let bestVal = -1e9;
    for (let i = 0; i < pool.length; i++) {
      const v = scorer(pool[i]);
      if (v > bestVal) {
        bestVal = v;
        bestIdx = i;
      }
    }
    return pool.splice(bestIdx, 1)[0];
  };

  const slot4 = takeBest((x) => x.player.batter.power * 1.4 + x.player.batter.contact * 0.7);
  const slot3 = takeBest((x) => x.player.batter.contact * 1.2 + x.player.batter.power * 1.0);
  const slot1 = takeBest((x) => x.player.batter.speed * 1.1 + x.player.batter.contact * 0.9 + x.player.batter.eye * 0.7);
  const slot5 = takeBest((x) => x.player.batter.power * 1.15 + x.player.batter.contact * 0.85);
  const slot2 = takeBest((x) => x.player.batter.contact * 1.0 + x.player.batter.speed * 0.7 + x.player.batter.eye * 0.5);
  const slot6 = takeBest((x) => x.player.batter.contact + x.player.batter.power * 0.8);
  const slot7 = takeBest((x) => x.player.batter.contact + x.player.batter.power * 0.7);
  const slot8 = takeBest((x) => x.player.batter.contact + x.player.batter.speed * 0.4);
  const slot9 = takeBest((x) => x.player.batter.speed + x.player.batter.contact);

  const ordered = [slot1, slot2, slot3, slot4, slot5, slot6, slot7, slot8, slot9].filter(
    (s): s is { player: Player; pos: Position | 'DH' } => s !== null,
  );

  if (!useDH) {
    // 9th slot is Pitcher placeholder (filled at game time by starting pitcher)
    const slots = ordered.slice(0, 8).map((s) => ({ playerId: s.player.id, position: s.pos }));
    slots.push({ playerId: 'PITCHER_SLOT', position: 'P' });
    return slots;
  }

  return ordered.slice(0, 9).map((s) => ({ playerId: s.player.id, position: s.pos }));
}

export function buildOptimalPitchingStaff(ichigunPitchers: Player[]): {
  rotation: string[];
  bullpen: Team['bullpen'];
} {
  const healthy = ichigunPitchers.filter((p) => p.primaryPos === 'P' && !p.injury);

  // Starters: high stamina & SP preference
  const spScored = [...healthy].sort((a, b) => {
    const sA =
      calcPitcherOverall(a) +
      (a.pitcherRole === 'SP' ? 12 : -8) +
      (a.pitcher.stamina - 50) * 0.6;
    const sB =
      calcPitcherOverall(b) +
      (b.pitcherRole === 'SP' ? 12 : -8) +
      (b.pitcher.stamina - 50) * 0.6;
    return sB - sA;
  });

  const rotation = spScored.slice(0, Math.min(6, spScored.length)).map((p) => p.id);
  const rotSet = new Set(rotation);

  const relievers = healthy
    .filter((p) => !rotSet.has(p.id))
    .sort((a, b) => {
      const rA = calcPitcherOverall(a) + (a.pitcherRole === 'CL' ? 8 : 0);
      const rB = calcPitcherOverall(b) + (b.pitcherRole === 'CL' ? 8 : 0);
      return rB - rA;
    });

  const closer =
    relievers.find((p) => p.pitcherRole === 'CL') ??
    relievers[0] ??
    null;
  const remaining = relievers.filter((p) => p.id !== closer?.id);

  const setupIds = remaining.slice(0, 3).map((p) => p.id);
  const middleIds = remaining.slice(3, 6).map((p) => p.id);
  const longIds = remaining.slice(6).map((p) => p.id);

  return {
    rotation,
    bullpen: {
      closerId: closer ? closer.id : null,
      setupIds,
      middleIds,
      longIds,
    },
  };
}

/**
 * Ensures team has healthy 1軍 roster up to 31 players (max 4 foreigners),
 * respecting 10-day cooldown if possible and keeping balanced position + pitcher counts.
 */
export function autoManageTeamRoster(
  team: Team,
  allPlayers: Record<string, Player>,
  currentDay: number,
): void {
  const roster = Object.values(allPlayers).filter(
    (p) => p.teamId === team.id && p.rosterStatus !== 'retired',
  );

  // Move injured 1軍 players to 2軍 (if injury >= 5 days)
  for (const p of roster) {
    if (p.rosterStatus === 'ichigun' && p.injury && p.injury.daysRemaining >= 4) {
      p.rosterStatus = 'nigun';
      p.demotedUntilDay = currentDay + 10;
    }
  }

  // Enforce foreign cap <= 4 in 1軍
  const ichigunForeign = roster
    .filter((p) => p.rosterStatus === 'ichigun' && p.isForeign)
    .sort((a, b) => calcPlayerOverall(a) - calcPlayerOverall(b));
  while (ichigunForeign.length > MAX_ICHIGUN_FOREIGN) {
    const drop = ichigunForeign.shift()!;
    drop.rosterStatus = 'nigun';
    drop.demotedUntilDay = currentDay + 10;
  }

  // Enforce 1軍 <= 31
  const ichigunAll = roster
    .filter((p) => p.rosterStatus === 'ichigun')
    .sort((a, b) => calcPlayerOverall(a) - calcPlayerOverall(b));
  while (ichigunAll.length > MAX_ICHIGUN_PLAYERS) {
    const drop = ichigunAll.shift()!;
    drop.rosterStatus = 'nigun';
    drop.demotedUntilDay = currentDay + 10;
  }

  // Target: ~14 pitchers + ~16-17 batters = 30-31 in 1軍
  const countStatus = () => {
    const ig = roster.filter((p) => p.rosterStatus === 'ichigun');
    return {
      total: ig.length,
      pitchers: ig.filter((p) => p.primaryPos === 'P').length,
      batters: ig.filter((p) => p.primaryPos !== 'P').length,
      catchers: ig.filter((p) => p.primaryPos === 'C').length,
      foreign: ig.filter((p) => p.isForeign).length,
    };
  };

  let counts = countStatus();

  const eligibleForCallup = (p: Player, ignoreCooldown = false) =>
    p.rosterStatus === 'nigun' &&
    !p.injury &&
    (ignoreCooldown || p.demotedUntilDay <= currentDay) &&
    (!p.isForeign || counts.foreign < MAX_ICHIGUN_FOREIGN);

  // Ensure at least 2 catchers in 1軍
  while (counts.catchers < 2 && counts.total < MAX_ICHIGUN_PLAYERS) {
    const cand = roster
      .filter((p) => p.primaryPos === 'C' && eligibleForCallup(p))
      .sort((a, b) => calcBatterOverall(b) - calcBatterOverall(a))[0];
    if (!cand) break;
    cand.rosterStatus = 'ichigun';
    counts = countStatus();
  }

  // Fill pitchers up to 14
  while (counts.pitchers < 14 && counts.total < MAX_ICHIGUN_PLAYERS) {
    const needSP = roster.filter((p) => p.rosterStatus === 'ichigun' && p.primaryPos === 'P' && p.pitcherRole === 'SP').length < 6;
    const cand = roster
      .filter((p) => p.primaryPos === 'P' && eligibleForCallup(p))
      .sort((a, b) => {
        const sA = calcPitcherOverall(a) + (needSP && a.pitcherRole === 'SP' ? 10 : 0);
        const sB = calcPitcherOverall(b) + (needSP && b.pitcherRole === 'SP' ? 10 : 0);
        return sB - sA;
      })[0];
    if (!cand) break;
    cand.rosterStatus = 'ichigun';
    counts = countStatus();
  }

  // Fill batters up to 16
  while (counts.batters < 16 && counts.total < MAX_ICHIGUN_PLAYERS) {
    const cand = roster
      .filter((p) => p.primaryPos !== 'P' && eligibleForCallup(p))
      .sort((a, b) => calcBatterOverall(b) - calcBatterOverall(a))[0];
    if (!cand) break;
    cand.rosterStatus = 'ichigun';
    counts = countStatus();
  }

  // Fill remaining up to 31 (or emergency fallback ignoring cooldown if roster critically short)
  while (counts.total < 29) {
    const cand = roster
      .filter((p) => eligibleForCallup(p, counts.total < 23))
      .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a))[0];
    if (!cand) break;
    cand.rosterStatus = 'ichigun';
    counts = countStatus();
  }

  // Rebuild lineups & pitching staff
  const igPlayers = roster.filter((p) => p.rosterStatus === 'ichigun' && !p.injury);
  const igBatters = igPlayers.filter((p) => p.primaryPos !== 'P');
  const igPitchers = igPlayers.filter((p) => p.primaryPos === 'P');

  team.lineupNoDH = buildOptimalLineup(igBatters, false);
  team.lineupDH = buildOptimalLineup(igBatters, true);
  const staff = buildOptimalPitchingStaff(igPitchers);
  team.rotation = staff.rotation;
  team.bullpen = staff.bullpen;
  if (team.rotation.length > 0) {
    team.rotationIndex = team.rotationIndex % team.rotation.length;
  }
}

export function validateUserLineup(
  team: Team,
  players: Record<string, Player>,
): string[] {
  const warnings: string[] = [];
  const checkSlots = (slots: LineupSlot[], useDH: boolean, label: string) => {
    const seen = new Set<string>();
    const requiredPositions: Position[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
    const covered = new Set<string>();
    for (const s of slots) {
      if (s.playerId === 'PITCHER_SLOT') {
        covered.add('P');
        continue;
      }
      const p = players[s.playerId];
      if (!p || p.teamId !== team.id || p.rosterStatus !== 'ichigun' || p.injury) {
        warnings.push(`${label}に出場不可の選手が登録されています`);
        break;
      }
      if (seen.has(s.playerId)) {
        warnings.push(`${label}に同じ選手が重複しています`);
        break;
      }
      seen.add(s.playerId);
      covered.add(s.position);
    }
    for (const req of requiredPositions) {
      if (!covered.has(req)) {
        warnings.push(`${label}の守備位置(${req})が未設定です`);
        break;
      }
    }
    if (useDH && slots.length !== 9) {
      warnings.push(`${label}は9人設定してください`);
    }
  };
  checkSlots(team.lineupNoDH, false, 'DHなしオーダー');
  checkSlots(team.lineupDH, true, 'DHありオーダー');

  const validRot = team.rotation.filter((id) => {
    const p = players[id];
    return p && p.teamId === team.id && p.rosterStatus === 'ichigun' && !p.injury;
  });
  if (validRot.length === 0) {
    warnings.push('先発ローテーションに登板可能な投手がいません');
  }
  return warnings;
}

export function syncPlayerLineupsAfterRosterChange(
  team: Team,
  players: Record<string, Player>,
): void {
  const igPlayers = Object.values(players).filter(
    (p) => p.teamId === team.id && p.rosterStatus === 'ichigun' && !p.injury,
  );
  const igBatters = igPlayers.filter((p) => p.primaryPos !== 'P');
  const igPitchers = igPlayers.filter((p) => p.primaryPos === 'P');

  const fixLineup = (slots: LineupSlot[], useDH: boolean): LineupSlot[] => {
    const invalid = slots.some((s) => {
      if (s.playerId === 'PITCHER_SLOT') return false;
      const p = players[s.playerId];
      return !p || p.teamId !== team.id || p.rosterStatus !== 'ichigun' || Boolean(p.injury);
    });
    if (invalid || slots.length < 9) {
      return buildOptimalLineup(igBatters, useDH);
    }
    return slots;
  };

  team.lineupNoDH = fixLineup(team.lineupNoDH, false);
  team.lineupDH = fixLineup(team.lineupDH, true);

  team.rotation = team.rotation.filter((id) => {
    const p = players[id];
    return p && p.teamId === team.id && p.rosterStatus === 'ichigun' && !p.injury;
  });
  if (team.rotation.length < 3) {
    const staff = buildOptimalPitchingStaff(igPitchers);
    team.rotation = staff.rotation;
    team.bullpen = staff.bullpen;
  } else {
    const cleanIds = (ids: string[]) =>
      ids.filter((id) => {
        const p = players[id];
        return p && p.teamId === team.id && p.rosterStatus === 'ichigun' && !p.injury;
      });
    team.bullpen.setupIds = cleanIds(team.bullpen.setupIds);
    team.bullpen.middleIds = cleanIds(team.bullpen.middleIds);
    team.bullpen.longIds = cleanIds(team.bullpen.longIds);
    if (team.bullpen.closerId) {
      const cp = players[team.bullpen.closerId];
      if (!cp || cp.teamId !== team.id || cp.rosterStatus !== 'ichigun' || cp.injury) {
        team.bullpen.closerId = null;
      }
    }
  }
}
