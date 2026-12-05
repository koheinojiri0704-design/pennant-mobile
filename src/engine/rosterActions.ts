import type {
  GameState,
  LineupSlot,
  Player,
  Position,
  TeamFacilities,
  TeamStrategy,
  TrainingFocus,
} from '../types';
import {
  buildOptimalLineup,
  buildOptimalPitchingStaff,
  MAX_ICHIGUN_FOREIGN,
  MAX_ICHIGUN_PLAYERS,
  syncPlayerLineupsAfterRosterChange,
} from './aiManager';
import { FACILITY_UPGRADE_COSTS } from './finance';
import { calcDefenseAtPos, calcPlayerOverall, conditionModifier } from './ratings';
import { executeTrade } from './trade';

export function promotePlayerToIchigun(
  state: GameState,
  playerId: string,
): { ok: boolean; error?: string } {
  const p = state.players[playerId];
  const team = state.teams[state.userTeamId];
  if (!p || p.teamId !== team.id) return { ok: false, error: '選手が見つかりません。' };
  if (p.rosterStatus === 'ichigun') return { ok: true };
  if (p.injury) {
    return {
      ok: false,
      error: `負傷療養中です（残り約${p.injury.daysRemaining}日）。`,
    };
  }
  if (state.phase === 'regular' && p.demotedUntilDay > state.seasonDay) {
    const wait = p.demotedUntilDay - state.seasonDay;
    return {
      ok: false,
      error: `登録抹消後10日間ルールにより、あと${wait}日再登録できません。`,
    };
  }

  const igPlayers = Object.values(state.players).filter(
    (x) => x.teamId === team.id && x.rosterStatus === 'ichigun',
  );
  if (igPlayers.length >= MAX_ICHIGUN_PLAYERS) {
    return {
      ok: false,
      error: `1軍登録枠が上限（${MAX_ICHIGUN_PLAYERS}人）に達しています。先に1軍選手を抹消してください。`,
    };
  }
  if (p.isForeign && igPlayers.filter((x) => x.isForeign).length >= MAX_ICHIGUN_FOREIGN) {
    return {
      ok: false,
      error: `1軍外国人枠が上限（${MAX_ICHIGUN_FOREIGN}人）に達しています。`,
    };
  }

  p.rosterStatus = 'ichigun';
  syncPlayerLineupsAfterRosterChange(team, state.players);
  return { ok: true };
}

export function demotePlayerToNigun(
  state: GameState,
  playerId: string,
): { ok: boolean; error?: string } {
  const p = state.players[playerId];
  const team = state.teams[state.userTeamId];
  if (!p || p.teamId !== team.id) return { ok: false, error: '選手が見つかりません。' };
  if (p.rosterStatus === 'nigun') return { ok: true };

  const igPlayers = Object.values(state.players).filter(
    (x) => x.teamId === team.id && x.rosterStatus === 'ichigun',
  );
  if (p.primaryPos === 'P' && igPlayers.filter((x) => x.primaryPos === 'P').length <= 6) {
    return { ok: false, error: '1軍投手は最低6人必要です。先に2軍投手を昇格させてください。' };
  }
  if (p.primaryPos !== 'P' && igPlayers.filter((x) => x.primaryPos !== 'P').length <= 9) {
    return { ok: false, error: '1軍野手は最低9人必要です。先に2軍野手を昇格させてください。' };
  }

  p.rosterStatus = 'nigun';
  if (state.phase === 'regular') {
    p.demotedUntilDay = state.seasonDay + 10;
  }
  syncPlayerLineupsAfterRosterChange(team, state.players);
  return { ok: true };
}

export function autoOptimizeUserLineups(state: GameState): void {
  const team = state.teams[state.userTeamId];
  const igBatters = Object.values(state.players).filter(
    (p) => p.teamId === team.id && p.rosterStatus === 'ichigun' && !p.injury && p.primaryPos !== 'P',
  );
  team.lineupNoDH = buildOptimalLineup(igBatters, false);
  team.lineupDH = buildOptimalLineup(igBatters, true);
}

export function autoOptimizeUserPitching(state: GameState): void {
  const team = state.teams[state.userTeamId];
  const igPitchers = Object.values(state.players).filter(
    (p) => p.teamId === team.id && p.rosterStatus === 'ichigun' && !p.injury && p.primaryPos === 'P',
  );
  const staff = buildOptimalPitchingStaff(igPitchers);
  team.rotation = staff.rotation;
  team.bullpen = staff.bullpen;
  team.rotationIndex = 0;
}

export function updateUserLineupSlots(
  state: GameState,
  useDH: boolean,
  slots: LineupSlot[],
): void {
  const team = state.teams[state.userTeamId];
  if (useDH) team.lineupDH = slots;
  else team.lineupNoDH = slots;
}

export function swapUserLineupSlot(
  state: GameState,
  useDH: boolean,
  idxA: number,
  idxB: number,
): void {
  const team = state.teams[state.userTeamId];
  const list = useDH ? [...team.lineupDH] : [...team.lineupNoDH];
  if (idxA < 0 || idxB < 0 || idxA >= list.length || idxB >= list.length) return;
  const tmp = list[idxA];
  list[idxA] = list[idxB];
  list[idxB] = tmp;
  updateUserLineupSlots(state, useDH, list);
}

export function assignBenchPlayerToLineupSlot(
  state: GameState,
  useDH: boolean,
  slotIndex: number,
  newPlayerId: string,
  newPosition?: Position | 'DH',
): void {
  const team = state.teams[state.userTeamId];
  const list = useDH ? [...team.lineupDH] : [...team.lineupNoDH];
  if (slotIndex < 0 || slotIndex >= list.length) return;
  const existingIdx = list.findIndex((s) => s.playerId === newPlayerId);
  const oldSlot = list[slotIndex];
  if (existingIdx >= 0) {
    // Swap players while preserving slot positions unless specified
    list[existingIdx] = {
      playerId: oldSlot.playerId,
      position: list[existingIdx].position,
    };
    list[slotIndex] = {
      playerId: newPlayerId,
      position: newPosition ?? oldSlot.position,
    };
  } else {
    list[slotIndex] = {
      playerId: newPlayerId,
      position: newPosition ?? oldSlot.position,
    };
  }
  updateUserLineupSlots(state, useDH, list);
}

export function setLineupSlotPosition(
  state: GameState,
  useDH: boolean,
  slotIndex: number,
  pos: Position | 'DH',
): void {
  const team = state.teams[state.userTeamId];
  const list = useDH ? [...team.lineupDH] : [...team.lineupNoDH];
  const target = list[slotIndex];
  if (!target) return;
  // If another slot currently holds that defensive position, swap their positions!
  const otherIdx = list.findIndex((s, i) => i !== slotIndex && s.position === pos);
  const prevPos = target.position;
  list[slotIndex] = { ...target, position: pos };
  if (otherIdx >= 0) {
    list[otherIdx] = { ...list[otherIdx], position: prevPos };
  }
  updateUserLineupSlots(state, useDH, list);
}

export function upgradeUserFacility(
  state: GameState,
  key: keyof TeamFacilities,
): { ok: boolean; error?: string } {
  const team = state.teams[state.userTeamId];
  const currentLv = team.facilities[key];
  if (currentLv >= 5) return { ok: false, error: 'すでに最大レベル（Lv.5）です。' };
  const cost = FACILITY_UPGRADE_COSTS[currentLv];
  if (team.funds < cost) {
    return { ok: false, error: `資金が不足しています（必要: ${cost.toLocaleString()}万円）。` };
  }
  team.funds -= cost;
  team.seasonFinance.upgradeExpense += cost;
  team.facilities[key] = currentLv + 1;
  return { ok: true };
}

export function setUserPlayerTrainingFocus(
  state: GameState,
  playerId: string,
  focus: TrainingFocus,
): void {
  const p = state.players[playerId];
  if (p && p.teamId === state.userTeamId) {
    p.trainingFocus = focus;
  }
}

export function updateUserStrategy(
  state: GameState,
  patch: Partial<TeamStrategy>,
): void {
  const team = state.teams[state.userTeamId];
  team.strategy = { ...team.strategy, ...patch };
}

export function respondToPendingTradeOffer(
  state: GameState,
  accept: boolean,
): void {
  const offer = state.pendingTradeOffer;
  if (!offer) return;
  if (accept) {
    executeTrade(
      state,
      offer.fromTeamId,
      offer.toTeamId,
      offer.givePlayerIds,
      offer.receivePlayerIds,
      offer.cashFromCpu,
    );
  }
  state.pendingTradeOffer = null;
}

function evalIchigunScore(p: Player): number {
  return (
    calcPlayerOverall(p) +
    conditionModifier(p.condition) * 0.55 -
    (p.fatigue >= 75 ? 4 : 0) +
    (p.rosterStatus === 'ichigun' ? 0.5 : 0)
  );
}

/**
 * Automatically swaps 1軍 / 2軍 members to field the strongest healthy 31-man squad
 * while respecting injury status, MAX_ICHIGUN_FOREIGN (4), and regular-season 10-day cooldown.
 */
export function autoOptimizeUserIchigunRoster(state: GameState): {
  promoted: number;
  demoted: number;
  message: string;
} {
  const team = state.teams[state.userTeamId];
  const roster = Object.values(state.players).filter(
    (p) => p.teamId === team.id && p.rosterStatus !== 'retired',
  );

  const selectedIds = new Set<string>();
  let foreignCount = 0;
  let pitcherCount = 0;
  let batterCount = 0;

  const canPick = (p: Player, ignoreCooldown: boolean): boolean => {
    if (selectedIds.has(p.id)) return false;
    if (p.injury) return false;
    if (
      p.rosterStatus === 'nigun' &&
      !ignoreCooldown &&
      state.phase === 'regular' &&
      p.demotedUntilDay > state.seasonDay
    ) {
      return false;
    }
    if (p.isForeign && foreignCount >= MAX_ICHIGUN_FOREIGN) return false;
    return selectedIds.size < MAX_ICHIGUN_PLAYERS;
  };

  const tryPick = (p: Player | undefined, ignoreCooldown = false): boolean => {
    if (!p || !canPick(p, ignoreCooldown)) return false;
    selectedIds.add(p.id);
    if (p.isForeign) foreignCount++;
    if (p.primaryPos === 'P') pitcherCount++;
    else batterCount++;
    return true;
  };

  // 1) Guarantee >= 2 catchers
  const catchers = roster
    .filter((p) => p.primaryPos === 'C')
    .sort((a, b) => evalIchigunScore(b) - evalIchigunScore(a));
  for (const c of catchers) {
    if (selectedIds.size >= 2 && roster.filter((x) => selectedIds.has(x.id) && x.primaryPos === 'C').length >= 2) {
      break;
    }
    tryPick(c);
    if (roster.filter((x) => selectedIds.has(x.id) && x.primaryPos === 'C').length >= 2) break;
  }
  if (roster.filter((x) => selectedIds.has(x.id) && x.primaryPos === 'C').length < 2) {
    const emergencyCatchers = roster
      .filter((p) => p.primaryPos !== 'P')
      .sort((a, b) => calcDefenseAtPos(b, 'C').proficiency - calcDefenseAtPos(a, 'C').proficiency || evalIchigunScore(b) - evalIchigunScore(a));
    for (const c of emergencyCatchers) {
      if (roster.filter((x) => selectedIds.has(x.id) && x.primaryPos === 'C').length >= 2) break;
      tryPick(c, true);
    }
  }

  // 2) Cover all 8 field positions using primary or strong sub-positions
  const fieldPositions: Exclude<Position, 'P'>[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
  for (const pos of fieldPositions) {
    const covered = roster.some(
      (p) =>
        selectedIds.has(p.id) &&
        p.primaryPos !== 'P' &&
        (p.primaryPos === pos || (p.subPositions[pos] ?? 0) >= 65),
    );
    if (covered) continue;

    const candidates = roster
      .filter((p) => p.primaryPos !== 'P')
      .sort((a, b) => {
        const fitA = calcDefenseAtPos(a, pos).proficiency * 0.45 + evalIchigunScore(a) * 0.55;
        const fitB = calcDefenseAtPos(b, pos).proficiency * 0.45 + evalIchigunScore(b) * 0.55;
        return fitB - fitA;
      });
    for (const cand of candidates) {
      if (tryPick(cand)) break;
    }
  }

  // 3) Select top 6 Starting Pitchers
  const spPool = roster
    .filter((p) => p.primaryPos === 'P' && p.pitcherRole === 'SP')
    .sort((a, b) => evalIchigunScore(b) - evalIchigunScore(a));
  let spSelected = 0;
  for (const sp of spPool) {
    if (spSelected >= 6) break;
    if (tryPick(sp)) spSelected++;
  }

  // 4) Select top 8 Relievers / Closers (and fill up to 14 total pitchers)
  const rpPool = roster
    .filter((p) => p.primaryPos === 'P' && p.pitcherRole !== 'SP')
    .sort((a, b) => evalIchigunScore(b) - evalIchigunScore(a));
  for (const rp of rpPool) {
    if (pitcherCount >= 14) break;
    tryPick(rp);
  }
  if (pitcherCount < 14) {
    const anyPitchers = roster
      .filter((p) => p.primaryPos === 'P')
      .sort((a, b) => evalIchigunScore(b) - evalIchigunScore(a));
    for (const p of anyPitchers) {
      if (pitcherCount >= 14) break;
      tryPick(p);
    }
  }

  // 5) Fill Batters up to 17
  const batterPool = roster
    .filter((p) => p.primaryPos !== 'P')
    .sort((a, b) => evalIchigunScore(b) - evalIchigunScore(a));
  for (const b of batterPool) {
    if (batterCount >= 17) break;
    tryPick(b);
  }

  // 6) Fill remaining slots up to MAX_ICHIGUN_PLAYERS (31) keeping pitcher/batter balance
  const remainingPool = [...roster].sort((a, b) => evalIchigunScore(b) - evalIchigunScore(a));
  for (const p of remainingPool) {
    if (selectedIds.size >= MAX_ICHIGUN_PLAYERS) break;
    if (p.primaryPos === 'P' && pitcherCount >= 15) continue;
    tryPick(p);
  }

  // 7) Emergency floor guarantee: >= 6 pitchers and >= 9 batters even if cooldown waived
  if (pitcherCount < 6) {
    const emerP = roster
      .filter((p) => p.primaryPos === 'P')
      .sort((a, b) => evalIchigunScore(b) - evalIchigunScore(a));
    for (const p of emerP) {
      if (pitcherCount >= 6) break;
      tryPick(p, true);
    }
  }
  if (batterCount < 9) {
    const emerB = roster
      .filter((p) => p.primaryPos !== 'P')
      .sort((a, b) => evalIchigunScore(b) - evalIchigunScore(a));
    for (const b of emerB) {
      if (batterCount >= 9) break;
      tryPick(b, true);
    }
  }

  // Apply 1軍 / 2軍 promotions & demotions
  let promoted = 0;
  let demoted = 0;
  for (const p of roster) {
    const want1G = selectedIds.has(p.id);
    if (p.rosterStatus === 'ichigun' && !want1G) {
      p.rosterStatus = 'nigun';
      if (state.phase === 'regular') {
        p.demotedUntilDay = state.seasonDay + 10;
      }
      demoted++;
    } else if (p.rosterStatus === 'nigun' && want1G) {
      p.rosterStatus = 'ichigun';
      promoted++;
    }
  }

  if (promoted > 0 || demoted > 0) {
    autoOptimizeUserLineups(state);
    autoOptimizeUserPitching(state);
    return {
      promoted,
      demoted,
      message: `1軍/2軍をおまかせ入替しました（昇格${promoted}名・降格${demoted}名）`,
    };
  }

  return {
    promoted: 0,
    demoted: 0,
    message: '現在の1軍メンバーが最適です（入替なし）',
  };
}

