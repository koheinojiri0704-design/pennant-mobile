import type { Player, Team, TeamFacilities } from '../types';
import { calcPlayerOverall } from './ratings';
import { clamp } from './rng';

export const FACILITY_UPGRADE_COSTS: Record<number, number> = {
  1: 18000, // 1->2: 1.8億
  2: 32000, // 2->3: 3.2億
  3: 55000, // 3->4: 5.5億
  4: 85000, // 4->5: 8.5億
};

export const FACILITY_MAINTENANCE_PER_LV = 1200; // 1200万円/Lv per year

export const FACILITY_DESCRIPTIONS: Record<
  keyof TeamFacilities,
  { label: string; shortDesc: string; effectPerLv: string }
> = {
  scout: {
    label: 'スカウト網',
    shortDesc: 'ドラフト・外国人調査の精度向上',
    effectPerLv: '能力評価誤差の縮小＆隠れ逸材の発見率UP',
  },
  training: {
    label: 'コーチ陣・練習設備',
    shortDesc: '育成・覚醒促進＋成長タイプの見極め精度UP',
    effectPerLv: '経験値取得+14%/Lv、覚醒率UP、選手詳細の担当コーチメモ精度向上',
  },
  medical: {
    label: '医務・リハビリ',
    shortDesc: 'ケガ予防・回復短縮・重傷軽減',
    effectPerLv: '負傷率-11%/Lv、復帰日数短縮、重傷時の能力低下緩和',
  },
  marketing: {
    label: '広報・集客',
    shortDesc: '観客動員・スポンサー・グッズ収入増',
    effectPerLv: 'チケット動員+5%/Lv、グッズ・スポンサー収入増加',
  },
};

export function calcGameAttendance(
  homeTeam: Team,
  awayTeam: Team,
  homeWinPct: number,
  isWeekend: boolean,
  isInterleague: boolean,
): number {
  const cap = homeTeam.stadium.capacity;
  const fanRatio = 0.42 + (homeTeam.fanBase / 100) * 0.36;
  const perfBonus = (homeWinPct - 0.48) * 0.32;
  const mktBonus = (homeTeam.facilities.marketing - 1) * 0.042;
  const oppBonus = (awayTeam.fanBase - 70) * 0.0022;
  const weekendBonus = isWeekend ? 0.14 : 0;
  const interBonus = isInterleague ? 0.07 : 0;

  const fillRate = clamp(
    fanRatio + perfBonus + mktBonus + oppBonus + weekendBonus + interBonus,
    0.38,
    0.99,
  );
  return Math.round(cap * fillRate);
}

export function recordHomeGameRevenue(
  homeTeam: Team,
  attendance: number,
): void {
  homeTeam.seasonFinance.homeGamesPlayed += 1;
  homeTeam.seasonFinance.totalAttendance += attendance;
  // Average net ticket + concession yield ~ 0.38 万円 (3,800 yen) per spectator
  const ticketIncome = Math.round(attendance * 0.38);
  const merchIncome = Math.round(
    attendance * (0.065 + (homeTeam.facilities.marketing - 1) * 0.015),
  );
  homeTeam.seasonFinance.ticketRevenue += ticketIncome;
  homeTeam.seasonFinance.merchRevenue += merchIncome;
  homeTeam.funds += ticketIncome + merchIncome;
}

export function settleSeasonEndFinance(
  team: Team,
  players: Record<string, Player>,
  finalRank: number,
  isJapanChamp: boolean,
): { netProfit: number; sponsor: number; prize: number; payroll: number; maintenance: number } {
  const teamPlayers = Object.values(players).filter(
    (p) => p.teamId === team.id && p.rosterStatus !== 'retired',
  );
  const payroll = teamPlayers.reduce((sum, p) => sum + p.contract.salary, 0);
  const sponsor = Math.round(
    55000 +
      team.fanBase * 850 +
      team.facilities.marketing * 9000 +
      (finalRank === 1 ? 25000 : finalRank <= 3 ? 12000 : 0),
  );
  const prize =
    (finalRank === 1 ? 35000 : finalRank === 2 ? 15000 : finalRank === 3 ? 8000 : 2000) +
    (isJapanChamp ? 45000 : 0);

  const totalFacilityLvs =
    team.facilities.scout +
    team.facilities.training +
    team.facilities.medical +
    team.facilities.marketing;
  const maintenance = totalFacilityLvs * FACILITY_MAINTENANCE_PER_LV;

  team.seasonFinance.sponsorRevenue += sponsor;
  team.seasonFinance.prizeRevenue += prize;
  team.seasonFinance.payrollExpense = payroll;
  team.seasonFinance.facilityMaintenance = maintenance;

  const netOffseasonCash = sponsor + prize - payroll - maintenance;
  team.funds += netOffseasonCash;

  // Adjust fanBase mildly by finish
  const fanDelta = finalRank === 1 ? 3 : finalRank <= 3 ? 1 : finalRank === 6 ? -2 : -1;
  team.fanBase = clamp(team.fanBase + fanDelta + (isJapanChamp ? 3 : 0), 40, 99);

  const totalRev =
    team.seasonFinance.ticketRevenue +
    team.seasonFinance.merchRevenue +
    team.seasonFinance.sponsorRevenue +
    team.seasonFinance.prizeRevenue;
  const totalExp =
    team.seasonFinance.payrollExpense +
    team.seasonFinance.facilityMaintenance +
    team.seasonFinance.upgradeExpense +
    team.seasonFinance.signingExpense;

  return {
    netProfit: totalRev - totalExp,
    sponsor,
    prize,
    payroll,
    maintenance,
  };
}

export function resetTeamSeasonFinance(team: Team): void {
  team.seasonFinance = {
    ticketRevenue: 0,
    sponsorRevenue: 0,
    merchRevenue: 0,
    prizeRevenue: 0,
    payrollExpense: 0,
    facilityMaintenance: 0,
    upgradeExpense: 0,
    signingExpense: 0,
    totalAttendance: 0,
    homeGamesPlayed: 0,
  };
}

/**
 * Computes realistic NPB contract renewal salary valuation (in 万円).
 */
export function evaluateFairSalary(player: Player): number {
  const prev = player.contract.salary;
  const ovr = calcPlayerOverall(player);

  if (player.primaryPos === 'P') {
    const p = player.seasonPitching;
    const ip = p.outs / 3;
    const era = ip > 0 ? (p.er * 9) / ip : 4.5;

    let perfValue = 800 + Math.max(0, ovr - 42) * 140;
    if (ip >= 15) {
      const eraScore = clamp((4.1 - era) * 3200, -3000, 14000);
      const volumeScore = ip * 75 + p.wins * 750 + p.saves * 480 + p.holds * 260;
      perfValue = 1200 + volumeScore + eraScore + (ovr - 50) * 180;
    } else {
      // Mostly 2軍 or injured
      perfValue = Math.max(700, Math.round(prev * 0.85));
    }

    if (player.age >= 35 && ip < 50) perfValue *= 0.8;
    // Blend with previous salary for NPB inertia
    let target = prev * 0.42 + perfValue * 0.58;
    if (ip >= 130 && era <= 2.45 && p.wins >= 12) {
      target = Math.max(target, prev * 1.45, 16000);
    }

    // NPB cut limit: <= 1億円 max 25% cut, > 1億円 max 40% cut
    const minAllowed = prev >= 10000 ? prev * 0.6 : prev * 0.75;
    const maxCap = Math.max(prev * 3.0, 60000);
    target = clamp(target, Math.max(500, minAllowed), maxCap);
    return Math.round(target / 100) * 100;
  } else {
    const b = player.seasonBatting;
    const avg = b.ab > 0 ? b.hits / b.ab : 0.22;
    const obp = b.ab + b.bb + b.hbp + b.sf > 0 ? (b.hits + b.bb + b.hbp) / (b.ab + b.bb + b.hbp + b.sf) : 0.28;
    const tb = b.hits + b.doubles + b.triples * 2 + b.hr * 3;
    const slg = b.ab > 0 ? tb / b.ab : 0.30;
    const ops = obp + slg;

    let perfValue = 800 + Math.max(0, ovr - 42) * 140;
    if (b.pa >= 80) {
      const rateScore = clamp((ops - 0.66) * 26000, -2500, 18000);
      const countScore = b.pa * 11 + b.hr * 420 + b.rbi * 140 + b.sb * 120 + (avg >= 0.300 ? 3000 : 0);
      perfValue = 1200 + countScore + rateScore + (ovr - 50) * 180;
    } else {
      perfValue = Math.max(700, Math.round(prev * 0.85));
    }

    if (player.age >= 35 && b.pa < 200) perfValue *= 0.82;
    let target = prev * 0.42 + perfValue * 0.58;
    if (b.pa >= 443 && (avg >= 0.31 || b.hr >= 30)) {
      target = Math.max(target, prev * 1.45, 16000);
    }

    const minAllowed = prev >= 10000 ? prev * 0.6 : prev * 0.75;
    const maxCap = Math.max(prev * 3.0, 60000);
    target = clamp(target, Math.max(500, minAllowed), maxCap);
    return Math.round(target / 100) * 100;
  }
}

export function classifyFaRank(
  player: Player,
  allPlayers: Record<string, Player>,
): 'A' | 'B' | 'C' {
  if (player.isForeign || !player.teamId) return 'C';
  const japaneseOnTeam = Object.values(allPlayers)
    .filter((p) => p.teamId === player.teamId && !p.isForeign && p.rosterStatus !== 'retired')
    .sort((a, b) => b.contract.salary - a.contract.salary);
  const idx = japaneseOnTeam.findIndex((p) => p.id === player.id);
  if (idx >= 0 && idx < 3) return 'A';
  if (idx >= 3 && idx < 10) return 'B';
  return 'C';
}
