import type { GameState, Player, Team, TeamFacilities } from '../types';
import { calcPlayerOverall, calcStandingsFromResults } from './ratings';
import { clamp } from './rng';
import { computePlayerMlbAmbition } from './scouting';

export const DRAFT_SIGNING_BONUSES: Record<number, number> = {
  1: 10000,
  2: 7000,
  3: 5000,
  4: 3500,
  5: 2500,
};

export function getDraftSigningBonus(round: number): number {
  return DRAFT_SIGNING_BONUSES[round] ?? 2000;
}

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
    (p) => p.teamId === team.id && p.rosterStatus !== 'retired' && p.rosterStatus !== 'mlb',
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
    team.seasonFinance.prizeRevenue +
    (team.seasonFinance.postingRevenue ?? 0);
  const totalExp =
    team.seasonFinance.payrollExpense +
    team.seasonFinance.facilityMaintenance +
    team.seasonFinance.upgradeExpense +
    team.seasonFinance.signingExpense +
    (team.seasonFinance.draftBonusExpense ?? 0);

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
    draftBonusExpense: 0,
    postingRevenue: 0,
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

export interface TeamFinanceReport {
  teamId: string;
  currentFunds: number;
  fundsRank: number;
  payrollRank: number;
  currentRank: number;
  winPct: number;
  rosterCount: number;
  foreignCount: number;
  homePlayed: number;
  homeScheduled: number;
  homeRemaining: number;
  avgAttendancePerGame: number;
  ticketToDate: number;
  projectedRemainingTicket: number;
  projectedTicketTotal: number;
  merchToDate: number;
  projectedRemainingMerch: number;
  projectedMerchTotal: number;
  projectedSponsor: number;
  projectedPrize: number;
  postingRevenue: number;
  projectedTotalRevenue: number;
  currentPayroll: number;
  maintenanceAnnual: number;
  upgradeExpense: number;
  signingExpense: number;
  draftBonusExpense: number;
  projectedTotalExpense: number;
  projectedNetProfit: number;
  projectedYearEndFunds: number;
  healthGrade: 'S' | 'A' | 'B' | 'C' | 'D';
  healthLabel: string;
  healthColor: string;
  healthBg: string;
  advice: string;
  offseasonPlan: {
    estimatedDraftBonus: number;
    estimatedNextPayrollDelta: number;
    safetyReserve: number;
    discretionaryBudget: number;
    canAffordFaStar: 'ok' | 'tight' | 'short';
    canAffordForeign: 'ok' | 'tight' | 'short';
    nextFacilityMinCost: number;
    canAffordFacility: boolean;
  };
  ichigunPayroll: number;
  nigunPayroll: number;
  pitcherPayroll: number;
  batterPayroll: number;
  foreignPayroll: number;
  payrollToRevPct: number;
  topPaidPlayers: { player: Player; sharePct: number }[];
  postingCandidates: { player: Player; estimatedFee: number }[];
}

export function analyzeTeamFinance(state: GameState, teamId: string): TeamFinanceReport {
  const team = state.teams[teamId] ?? state.teams[state.userTeamId];
  const allTeamIds = state.teamOrder.length > 0 ? state.teamOrder : [team.id];

  const activeByTeam: Record<string, Player[]> = {};
  const payrollByTeam: Record<string, number> = {};
  for (const tid of allTeamIds) {
    activeByTeam[tid] = [];
    payrollByTeam[tid] = 0;
  }
  for (const p of Object.values(state.players)) {
    if (!p.teamId || p.rosterStatus === 'retired' || p.rosterStatus === 'mlb') continue;
    if (!activeByTeam[p.teamId]) activeByTeam[p.teamId] = [];
    activeByTeam[p.teamId].push(p);
    payrollByTeam[p.teamId] = (payrollByTeam[p.teamId] ?? 0) + p.contract.salary;
  }

  const teamPlayers = activeByTeam[team.id] ?? [];
  const currentPayroll = payrollByTeam[team.id] ?? 0;

  const fundsRank =
    1 + allTeamIds.filter((tid) => state.teams[tid].funds > team.funds).length;
  const payrollRank =
    1 + allTeamIds.filter((tid) => (payrollByTeam[tid] ?? 0) > currentPayroll).length;

  const leagueStandings = calcStandingsFromResults(state, state.recentResults, team.league);
  const rankIdx = leagueStandings.findIndex((s) => s.teamId === team.id);
  const currentRank = rankIdx >= 0 ? rankIdx + 1 : 3;
  const winPct = rankIdx >= 0 ? leagueStandings[rankIdx].pct : 0.5;

  const sf = team.seasonFinance;
  const totalFacilityLvs =
    team.facilities.scout +
    team.facilities.training +
    team.facilities.medical +
    team.facilities.marketing;
  const maintenanceAnnual = totalFacilityLvs * FACILITY_MAINTENANCE_PER_LV;

  const scheduledHomeCount = state.schedule.filter((g) => g.homeTeamId === team.id).length;
  const homeScheduled = scheduledHomeCount > 0 ? scheduledHomeCount : 72;
  const homePlayed = sf.homeGamesPlayed;
  const homeRemaining =
    state.phase === 'offseason' ? 0 : Math.max(0, homeScheduled - homePlayed);

  const estBaseFill = clamp(
    0.42 +
      (team.fanBase / 100) * 0.36 +
      (winPct - 0.48) * 0.32 +
      (team.facilities.marketing - 1) * 0.042,
    0.38,
    0.99,
  );
  const estAtt = Math.round(team.stadium.capacity * estBaseFill);
  const avgAttendancePerGame =
    homePlayed > 0 ? Math.round(sf.totalAttendance / homePlayed) : estAtt;

  const ticketPerGame =
    homePlayed >= 3 ? sf.ticketRevenue / homePlayed : Math.round(avgAttendancePerGame * 0.38);
  const merchPerGame =
    homePlayed >= 3
      ? sf.merchRevenue / homePlayed
      : Math.round(
          avgAttendancePerGame * (0.065 + (team.facilities.marketing - 1) * 0.015),
        );

  const isOffseasonSettled = state.phase === 'offseason';
  const projectedRemainingTicket = isOffseasonSettled
    ? 0
    : Math.round(ticketPerGame * homeRemaining);
  const projectedRemainingMerch = isOffseasonSettled
    ? 0
    : Math.round(merchPerGame * homeRemaining);
  const projectedTicketTotal = sf.ticketRevenue + projectedRemainingTicket;
  const projectedMerchTotal = sf.merchRevenue + projectedRemainingMerch;

  const projectedSponsor = isOffseasonSettled
    ? sf.sponsorRevenue
    : Math.round(
        55000 +
          team.fanBase * 850 +
          team.facilities.marketing * 9000 +
          (currentRank === 1 ? 25000 : currentRank <= 3 ? 12000 : 0),
      );
  const projectedPrize = isOffseasonSettled
    ? sf.prizeRevenue
    : currentRank === 1
      ? 35000
      : currentRank === 2
        ? 15000
        : currentRank === 3
          ? 8000
          : 2000;
  const postingRevenue = sf.postingRevenue ?? 0;
  const draftBonusExpense = sf.draftBonusExpense ?? 0;
  const payrollForSettlement =
    isOffseasonSettled && sf.payrollExpense > 0 ? sf.payrollExpense : currentPayroll;

  const projectedTotalRevenue =
    projectedTicketTotal +
    projectedMerchTotal +
    projectedSponsor +
    projectedPrize +
    postingRevenue;
  const projectedTotalExpense =
    payrollForSettlement +
    maintenanceAnnual +
    sf.upgradeExpense +
    sf.signingExpense +
    draftBonusExpense;
  const projectedNetProfit = projectedTotalRevenue - projectedTotalExpense;

  const projectedYearEndFunds = isOffseasonSettled
    ? team.funds
    : team.funds +
      projectedRemainingTicket +
      projectedRemainingMerch +
      projectedSponsor +
      projectedPrize -
      currentPayroll -
      maintenanceAnnual;

  // Financial Health Grade
  let healthGrade: TeamFinanceReport['healthGrade'] = 'B';
  let healthLabel = '安定圏';
  let healthColor = '#1D4ED8';
  let healthBg = '#DBEAFE';
  let advice = '黒字〜収支トントン圏内。無理のない範囲でFA・ドラフト補強を進められます。';

  if (projectedYearEndFunds >= 150000 && projectedNetProfit >= 20000) {
    healthGrade = 'S';
    healthLabel = '盤石・超健全経営';
    healthColor = '#047857';
    healthBg = '#DCFCE7';
    advice = '潤沢なキャッシュと黒字見通し。大型FA補強や設備Lv.5投資を積極検討できます。';
  } else if (projectedYearEndFunds >= 90000 && projectedNetProfit >= 0) {
    healthGrade = 'A';
    healthLabel = '良好・黒字見通し';
    healthColor = '#0369A1';
    healthBg = '#E0F2FE';
    advice = '収支は健全な黒字基調。補強と施設投資のバランスが良く中長期戦力強化に向きます。';
  } else if (projectedYearEndFunds >= 40000 && projectedNetProfit >= -15000) {
    healthGrade = 'B';
    healthLabel = '安定圏';
    healthColor = '#1D4ED8';
    healthBg = '#DBEAFE';
    advice = '資金は確保できていますが大きな浪費は禁物。ドラフト中心＋堅実な補強が有効です。';
  } else if (projectedYearEndFunds >= 10000) {
    healthGrade = 'C';
    healthLabel = 'やや緊縮・収支注意';
    healthColor = '#B45309';
    healthBg = '#FEF3C7';
    advice = '年俸負担に対し決算後資金がややタイト。広報強化や高年俸控え整理、ポスティング譲渡金も選択肢。';
  } else {
    healthGrade = 'D';
    healthLabel = '資金難・赤字危機';
    healthColor = '#B91C1C';
    healthBg = '#FEE2E2';
    advice = '決算後に資金不足の恐れあり。高年俸選手のトレード整理やFA引き止め抑制を検討してください。';
  }

  // Offseason Budget Plan
  let estimatedDraftBonus = 28000;
  if (state.phase === 'offseason' && state.offseason) {
    const step = state.offseason.step;
    if (step === 'awards' || step === 'cuts') {
      estimatedDraftBonus = 28000;
    } else if (step === 'draft' && !state.offseason.draft?.userDoneDrafting) {
      const remRounds = Math.max(0, 6 - (state.offseason.draft?.round ?? 1));
      estimatedDraftBonus = remRounds * 5500;
    } else {
      estimatedDraftBonus = 0;
    }
  }

  const estimatedNextPayrollDelta =
    state.seasonDay >= 35 || state.phase !== 'regular'
      ? teamPlayers.reduce((sum, p) => sum + (evaluateFairSalary(p) - p.contract.salary), 0)
      : Math.round(currentPayroll * 0.04);

  const safetyReserve = 15000;
  const discretionaryBudget = Math.max(
    0,
    projectedYearEndFunds - estimatedDraftBonus - safetyReserve,
  );
  const canAffordFaStar: 'ok' | 'tight' | 'short' =
    discretionaryBudget >= 25000 ? 'ok' : discretionaryBudget >= 14000 ? 'tight' : 'short';
  const canAffordForeign: 'ok' | 'tight' | 'short' =
    discretionaryBudget >= 18000 ? 'ok' : discretionaryBudget >= 9000 ? 'tight' : 'short';

  const upgradeCosts = (Object.values(team.facilities) as number[])
    .filter((lv) => lv < 5)
    .map((lv) => FACILITY_UPGRADE_COSTS[lv])
    .filter((c) => typeof c === 'number');
  const nextFacilityMinCost = upgradeCosts.length > 0 ? Math.min(...upgradeCosts) : 0;
  const canAffordFacility =
    nextFacilityMinCost > 0 && discretionaryBudget >= nextFacilityMinCost;

  // Payroll breakdown
  const ichigunPayroll = teamPlayers
    .filter((p) => p.rosterStatus === 'ichigun')
    .reduce((s, p) => s + p.contract.salary, 0);
  const nigunPayroll = currentPayroll - ichigunPayroll;
  const pitcherPayroll = teamPlayers
    .filter((p) => p.primaryPos === 'P')
    .reduce((s, p) => s + p.contract.salary, 0);
  const batterPayroll = currentPayroll - pitcherPayroll;
  const foreignPayroll = teamPlayers
    .filter((p) => p.isForeign)
    .reduce((s, p) => s + p.contract.salary, 0);
  const payrollToRevPct =
    projectedTotalRevenue > 0
      ? Math.round((currentPayroll / projectedTotalRevenue) * 100)
      : 100;

  const topPaidPlayers = [...teamPlayers]
    .sort((a, b) => b.contract.salary - a.contract.salary)
    .slice(0, 5)
    .map((player) => ({
      player,
      sharePct:
        currentPayroll > 0
          ? Number(((player.contract.salary / currentPayroll) * 100).toFixed(1))
          : 0,
    }));

  const postingCandidates = teamPlayers
    .filter((p) => {
      if (p.isForeign || p.serviceYears < 4 || p.age > 32) return false;
      if (calcPlayerOverall(p) < 70) return false;
      return computePlayerMlbAmbition(p).hasMlbDream;
    })
    .map((player) => ({
      player,
      estimatedFee: computePlayerMlbAmbition(player).estimatedPostingFee,
    }))
    .sort((a, b) => b.estimatedFee - a.estimatedFee)
    .slice(0, 3);

  return {
    teamId: team.id,
    currentFunds: team.funds,
    fundsRank,
    payrollRank,
    currentRank,
    winPct,
    rosterCount: teamPlayers.length,
    foreignCount: teamPlayers.filter((p) => p.isForeign).length,
    homePlayed,
    homeScheduled,
    homeRemaining,
    avgAttendancePerGame,
    ticketToDate: sf.ticketRevenue,
    projectedRemainingTicket,
    projectedTicketTotal,
    merchToDate: sf.merchRevenue,
    projectedRemainingMerch,
    projectedMerchTotal,
    projectedSponsor,
    projectedPrize,
    postingRevenue,
    projectedTotalRevenue,
    currentPayroll,
    maintenanceAnnual,
    upgradeExpense: sf.upgradeExpense,
    signingExpense: sf.signingExpense,
    draftBonusExpense,
    projectedTotalExpense,
    projectedNetProfit,
    projectedYearEndFunds,
    healthGrade,
    healthLabel,
    healthColor,
    healthBg,
    advice,
    offseasonPlan: {
      estimatedDraftBonus,
      estimatedNextPayrollDelta,
      safetyReserve,
      discretionaryBudget,
      canAffordFaStar,
      canAffordForeign,
      nextFacilityMinCost,
      canAffordFacility,
    },
    ichigunPayroll,
    nigunPayroll,
    pitcherPayroll,
    batterPayroll,
    foreignPayroll,
    payrollToRevPct,
    topPaidPlayers,
    postingCandidates,
  };
}

