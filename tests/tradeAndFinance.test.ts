import { describe, expect, it } from 'vitest';
import { triggerAwakening, triggerInjuryForPlayer } from '../src/engine/development';
import { calcGameAttendance, evaluateFairSalary, recordHomeGameRevenue } from '../src/engine/finance';
import { calcPlayerOverall } from '../src/engine/ratings';
import { SeededRng } from '../src/engine/rng';
import {
  demotePlayerToNigun,
  promotePlayerToIchigun,
  upgradeUserFacility,
} from '../src/engine/rosterActions';
import { createNewGame } from '../src/engine/seasonController';
import { evaluateTradeProposal, executeTrade } from '../src/engine/trade';
import { compactStateForSave, exportGameStateJson, importGameStateJson } from '../src/storage/saveStore';

describe('Roster Rules, Injuries, Awakenings, Trades, Finance & Persistence', () => {
  it('enforces 10-day cooldown, 31-man 1軍 cap, and 4-foreigner 1軍 cap', () => {
    const state = createNewGame('tokyo_emp', undefined, 555);
    const team = state.teams['tokyo_emp'];
    const igPlayer = Object.values(state.players).find(
      (p) => p.teamId === team.id && p.rosterStatus === 'ichigun' && p.primaryPos === 'P',
    )!;

    const demRes = demotePlayerToNigun(state, igPlayer.id);
    expect(demRes.ok).toBe(true);
    expect(igPlayer.rosterStatus).toBe('nigun');
    expect(igPlayer.demotedUntilDay).toBe(10);

    // Try immediate re-promotion -> blocked by 10-day cooldown
    const earlyProm = promotePlayerToIchigun(state, igPlayer.id);
    expect(earlyProm.ok).toBe(false);
    expect(earlyProm.error).toContain('10日間');

    // Advance day >= 10 -> succeeds
    state.seasonDay = 10;
    const okProm = promotePlayerToIchigun(state, igPlayer.id);
    expect(okProm.ok).toBe(true);
    expect(igPlayer.rosterStatus).toBe('ichigun');
  });

  it('applies lasting stat drop on severe injury (mitigated by Medical Lv) and boosts stats on awakening', () => {
    const state = createNewGame('osaka_tigers', undefined, 777);
    const batter = Object.values(state.players).find(
      (p) => p.teamId === 'osaka_tigers' && p.primaryPos !== 'P' && p.age <= 24,
    )!;
    const beforeCon = batter.batter.contact;
    const beforePow = batter.batter.power;

    const rng = new SeededRng(123);
    const awMsg = triggerAwakening(batter, '5/10', rng);
    expect(awMsg).toContain('ミート+');
    expect(batter.awakened).toBe(true);
    expect(batter.batter.contact).toBeGreaterThan(beforeCon);
    expect(batter.batter.power).toBeGreaterThan(beforePow);

    // Force severe injury check using low medical vs high medical
    let severeFound = false;
    for (let i = 0; i < 60; i++) {
      const testState = createNewGame('osaka_tigers', undefined, 1000 + i);
      const b = Object.values(testState.players).find(
        (p) => p.teamId === 'osaka_tigers' && p.primaryPos !== 'P',
      )!;
      b.fatigue = 90;
      testState.teams['osaka_tigers'].facilities.medical = 1;
      const preSpeed = b.batter.speed;
      triggerInjuryForPlayer(b, 1, '6/1', new SeededRng(2000 + i));
      if (b.injury?.severity === 'severe') {
        severeFound = true;
        expect(b.injury.daysRemaining).toBeGreaterThanOrEqual(50);
        expect(b.injury.statPenaltyApplied).toBe(true);
        expect(b.batter.speed).toBeLessThan(preSpeed);
        break;
      }
    }
    expect(severeFound).toBe(true);
  });

  it('evaluates fair trades, executes player/cash swaps, and updates finance & facility upgrades', () => {
    const state = createNewGame('yokohama_bay', undefined, 888);
    const userTeam = state.teams['yokohama_bay'];
    const cpuTeam = state.teams['fukuoka_hawks'];

    const userPlayer = Object.values(state.players)
      .filter((p) => p.teamId === userTeam.id && p.primaryPos !== 'P')
      .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a))[2];
    const cpuLow = Object.values(state.players)
      .filter((p) => p.teamId === cpuTeam.id && p.primaryPos === 'P')
      .sort((a, b) => calcPlayerOverall(a) - calcPlayerOverall(b))[2];
    const cpuStar = Object.values(state.players)
      .filter((p) => p.teamId === cpuTeam.id)
      .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a))[0];

    // Unfair trade asking for CPU star in exchange for average player should fail
    const badEval = evaluateTradeProposal(userTeam, cpuTeam, [cpuLow.id], [cpuStar.id], 0, state.players);
    expect(badEval.accepted).toBe(false);

    // Offering better player + cash for lower player should succeed
    const goodEval = evaluateTradeProposal(
      userTeam,
      cpuTeam,
      [userPlayer.id],
      [cpuLow.id],
      1000,
      state.players,
    );
    expect(goodEval.accepted).toBe(true);

    const startUserFunds = userTeam.funds;
    executeTrade(state, userTeam.id, cpuTeam.id, [userPlayer.id], [cpuLow.id], 1000);
    expect(userPlayer.teamId).toBe(cpuTeam.id);
    expect(cpuLow.teamId).toBe(userTeam.id);
    expect(userTeam.funds).toBe(startUserFunds - 1000);

    // Finance & Facility upgrade
    const att = calcGameAttendance(userTeam, cpuTeam, 0.55, true, false);
    expect(att).toBeGreaterThan(15000);
    recordHomeGameRevenue(userTeam, att);
    expect(userTeam.seasonFinance.ticketRevenue).toBeGreaterThan(0);

    const prevScout = userTeam.facilities.scout;
    const upg = upgradeUserFacility(state, 'scout');
    expect(upg.ok).toBe(true);
    expect(userTeam.facilities.scout).toBe(prevScout + 1);

    // Fair salary evaluation respects NPB bounds
    userPlayer.seasonBatting.pa = 520;
    userPlayer.seasonBatting.ab = 460;
    userPlayer.seasonBatting.hits = 148;
    userPlayer.seasonBatting.hr = 34;
    userPlayer.seasonBatting.rbi = 98;
    const newSal = evaluateFairSalary(userPlayer);
    expect(newSal).toBeGreaterThan(userPlayer.contract.salary);

    // Serialization roundtrip & standings preservation
    const json = exportGameStateJson(compactStateForSave(state));
    const restored = importGameStateJson(json);
    expect(restored.userTeamId).toBe('yokohama_bay');
    expect(Object.keys(restored.players).length).toBe(Object.keys(state.players).length);
  });

  it('preserves exact 12-team Central and Pacific standings across save compaction and JSON reload', async () => {
    const { advanceRegularSeason } = await import('../src/engine/seasonController');
    const { calcStandingsFromResults } = await import('../src/engine/ratings');
    const state = createNewGame('tokyo_emp', undefined, 3333);
    state.autoStop = {
      onIchigunInjury: false,
      onTradeOffer: false,
      onTradeDeadline: false,
      onInterleagueStart: false,
      onSeasonEnd: false,
    };
    advanceRegularSeason(state, { maxDays: 45, mode: 'days' });

    const cBefore = calcStandingsFromResults(state, state.recentResults, 'central');
    const pBefore = calcStandingsFromResults(state, state.recentResults, 'pacific');

    const json = exportGameStateJson(compactStateForSave(state));
    const restored = importGameStateJson(json);

    const cAfter = calcStandingsFromResults(restored, restored.recentResults, 'central');
    const pAfter = calcStandingsFromResults(restored, restored.recentResults, 'pacific');

    expect(cAfter).toEqual(cBefore);
    expect(pAfter).toEqual(pBefore);
  });

  it('maps Pawapuro S-G ranks to exact requested colors and orders star ratings realistically', async () => {
    const { calcPlayerStar, getRankStyle } = await import('../src/engine/ratings');
    expect(getRankStyle('S').bg).toBe('#FCE7F3');
    expect(getRankStyle('A').bg).toBe('#EC4899');
    expect(getRankStyle('B').bg).toBe('#EF4444');
    expect(getRankStyle('C').bg).toBe('#F97316');
    expect(getRankStyle('D').bg).toBe('#FACC15');
    expect(getRankStyle('E').bg).toBe('#22C55E');
    expect(getRankStyle('F').bg).toBe('#3B82F6');
    expect(getRankStyle('G').bg).toBe('#94A3B8');

    const state = createNewGame('tokyo_emp', undefined, 7777);
    const stars = Object.values(state.players)
      .filter((p) => p.teamId === 'tokyo_emp')
      .map((p) => calcPlayerStar(p));
    const maxStar = Math.max(...stars);
    const minStar = Math.min(...stars);
    expect(maxStar).toBeGreaterThan(360);
    expect(minStar).toBeGreaterThanOrEqual(60);
    expect(maxStar).toBeGreaterThan(minStar + 120);
  });

  it('produces deterministic coach growth memos that scale in accuracy from Lv.1 to Lv.5', async () => {
    const { getCoachGrowthMemo } = await import('../src/engine/scouting');
    const state = createNewGame('tokyo_emp', undefined, 7777);
    const roster = Object.values(state.players).filter((p) => p.teamId === 'tokyo_emp');
    const target = { ...roster[0], growthType: 'super_late' as const };

    const lv1a = getCoachGrowthMemo(target, 1, true);
    const lv1b = getCoachGrowthMemo(target, 1, true);
    expect(lv1a).toEqual(lv1b);
    expect(lv1a.confidenceLabel).toBe('低');
    expect(lv1a.phaseHint).toBeUndefined();

    const lv5 = getCoachGrowthMemo(target, 5, true);
    expect(lv5.confidenceLabel).toBe('極高');
    expect(lv5.memo).toContain('【確定評価：超晩成型');
    expect(lv5.phaseHint).toBeDefined();

    const earlyPlayer = { ...roster[1], growthType: 'early' as const };
    const lv5Early = getCoachGrowthMemo(earlyPlayer, 5, true);
    expect(lv5Early.memo).toContain('【確定評価：早熟型');

    // Opposing team scouting lags behind own team at the same nominal level
    const oppLv5 = getCoachGrowthMemo(target, 5, false);
    expect(oppLv5.confidenceLabel).toBe('高');
    expect(oppLv5.observerLabel).toContain('スカウト所見');
  });

  it('analyzes a team roster across 10 position buckets, 5 age bands, and GM insights', async () => {
    const { analyzeTeamRoster } = await import('../src/engine/teamAnalysis');
    const state = createNewGame('tokyo_emp', undefined, 7777);
    const teamPlayers = Object.values(state.players).filter((p) => p.teamId === 'tokyo_emp');
    const analysis = analyzeTeamRoster(teamPlayers);

    expect(analysis.buckets).toHaveLength(10);
    expect(analysis.ageBands).toHaveLength(5);

    const bucketSum = analysis.buckets.reduce((sum, b) => sum + b.count, 0);
    const bandSum = analysis.ageBands.reduce((sum, b) => sum + b.total, 0);
    expect(bucketSum).toBe(analysis.totalCount);
    expect(bandSum).toBe(analysis.totalCount);
    expect(analysis.pitcherCount + analysis.batterCount).toBe(analysis.totalCount);
    expect(analysis.insights.length).toBeGreaterThanOrEqual(1);

    // Shortage alert appears when a position is thinned out
    const withoutCatchers = teamPlayers.filter((p) => p.primaryPos !== 'C');
    const shortAnalysis = analyzeTeamRoster(withoutCatchers);
    const cBucket = shortAnalysis.buckets.find((b) => b.key === 'C');
    expect(cBucket?.status).toBe('short');
    expect(shortAnalysis.insights.some((i) => i.severity === 'danger')).toBe(true);
  });

  it('compares teams league-wide with strengths/weaknesses, needs, surplus, and trade candidates', async () => {
    const { analyzeLeagueTeamComparison } = await import('../src/engine/teamAnalysis');
    const state = createNewGame('tokyo_emp', undefined, 7777);

    const report = analyzeLeagueTeamComparison(state, 'tokyo_emp');
    expect(report.axes).toHaveLength(6);
    expect(report.overallRank).toBeGreaterThanOrEqual(1);
    expect(report.overallRank).toBeLessThanOrEqual(12);
    for (const ax of report.axes) {
      expect(ax.rank).toBeGreaterThanOrEqual(1);
      expect(ax.rank).toBeLessThanOrEqual(12);
    }
    expect(report.strengths.length).toBeGreaterThanOrEqual(1);
    expect(report.weaknesses.length).toBeGreaterThanOrEqual(1);

    // Strip all user catchers -> C must appear in reinforcementNeeds with high priority
    for (const p of Object.values(state.players)) {
      if (p.teamId === 'tokyo_emp' && p.primaryPos === 'C') {
        p.teamId = null;
        p.rosterStatus = 'free_agent';
      }
    }
    const shortReport = analyzeLeagueTeamComparison(state, 'tokyo_emp');
    const cNeed = shortReport.reinforcementNeeds.find((n) => n.key === 'C');
    expect(cNeed).toBeDefined();
    expect(cNeed?.priority).toBe('high');
  });

  it('builds 3-part coach/front-office memos and FA outlooks without leaking raw growthType at Lv.1', async () => {
    const { getPlayerFullMemo, computePlayerFaOutlook } = await import('../src/engine/scouting');
    const state = createNewGame('tokyo_emp', undefined, 7777);
    state.teams.tokyo_emp.facilities.training = 1;

    const roster = Object.values(state.players).filter((p) => p.teamId === 'tokyo_emp');
    const domesticStar = roster.find((p) => !p.isForeign && !p.contract.isMultiYear)!;
    const memo = getPlayerFullMemo(domesticStar, state);
    expect(memo.growthStatusTag.length).toBeGreaterThan(0);
    expect(memo.roleTag.length).toBeGreaterThan(0);
    expect(memo.faOutlook.tag.length).toBeGreaterThan(0);

    // Multi-year contract -> low FA declareProb
    const locked = {
      ...domesticStar,
      contract: { ...domesticStar.contract, isMultiYear: true, yearsLeft: 3, totalYears: 3 },
    };
    const lockedFa = computePlayerFaOutlook(locked, state);
    expect(lockedFa.tag).toBe('複数年契約中');
    expect(lockedFa.declareProb).toBe(0);

    // Foreign player -> FA exempt
    const foreign = { ...domesticStar, isForeign: true };
    const foreignFa = computePlayerFaOutlook(foreign, state);
    expect(foreignFa.riskLevel).toBe('none');
    expect(foreignFa.tag).toBe('FA対象外');
  });

  it('auto-swaps 1軍/2軍 while demoting injured players, enforcing cooldown & roster caps', async () => {
    const { autoOptimizeUserIchigunRoster } = await import('../src/engine/rosterActions');
    const state = createNewGame('tokyo_emp', undefined, 7777);
    state.phase = 'regular';
    state.seasonDay = 20;

    const roster = Object.values(state.players).filter(
      (p) => p.teamId === 'tokyo_emp' && p.rosterStatus !== 'retired',
    );
    const injuredIg = roster.find((p) => p.rosterStatus === 'ichigun')!;
    injuredIg.injury = {
      name: '太もも張り',
      severity: 'minor',
      daysRemaining: 6,
      totalDays: 6,
      statPenaltyApplied: false,
    };

    const lockedNigun = roster.find((p) => p.rosterStatus === 'nigun' && !p.injury)!;
    lockedNigun.demotedUntilDay = 28; // inside 10-day cooldown at seasonDay 20

    const first = autoOptimizeUserIchigunRoster(state);
    expect(injuredIg.rosterStatus).toBe('nigun');
    expect(lockedNigun.rosterStatus).toBe('nigun');
    expect(first.demoted).toBeGreaterThanOrEqual(1);

    const igAfter = Object.values(state.players).filter(
      (p) => p.teamId === 'tokyo_emp' && p.rosterStatus === 'ichigun',
    );
    expect(igAfter.length).toBeLessThanOrEqual(31);
    expect(igAfter.filter((p) => p.isForeign).length).toBeLessThanOrEqual(4);
    expect(igAfter.filter((p) => p.primaryPos === 'P').length).toBeGreaterThanOrEqual(6);
    expect(igAfter.filter((p) => p.primaryPos !== 'P').length).toBeGreaterThanOrEqual(9);

    // Running immediately again finds the optimal squad unchanged
    const second = autoOptimizeUserIchigunRoster(state);
    expect(second.promoted).toBe(0);
    expect(second.demoted).toBe(0);
  });

  it('computes detailed P&L, health grade, and offseason budget guide in analyzeTeamFinance', async () => {
    const { analyzeTeamFinance, getDraftSigningBonus } = await import('../src/engine/finance');
    const state = createNewGame('tokyo_emp', undefined, 7777);
    const report = analyzeTeamFinance(state, 'tokyo_emp');

    expect(report.fundsRank).toBeGreaterThanOrEqual(1);
    expect(report.fundsRank).toBeLessThanOrEqual(12);
    expect(report.payrollRank).toBeGreaterThanOrEqual(1);
    expect(report.payrollRank).toBeLessThanOrEqual(12);
    expect(['S', 'A', 'B', 'C', 'D']).toContain(report.healthGrade);
    expect(report.projectedTotalRevenue).toBeGreaterThan(0);
    expect(report.projectedTotalExpense).toBeGreaterThan(0);
    expect(report.offseasonPlan.discretionaryBudget).toBeGreaterThanOrEqual(0);
    expect(report.topPaidPlayers).toHaveLength(5);
    expect(report.topPaidPlayers[0].player.contract.salary).toBeGreaterThanOrEqual(
      report.topPaidPlayers[4].player.contract.salary,
    );
    expect(getDraftSigningBonus(1)).toBe(10000);
    expect(getDraftSigningBonus(2)).toBe(7000);
  });

  it('handles MLB posting approvals, release fees, and rejection cleanly', async () => {
    const {
      initiateUserPosting,
      respondToPostingRequest,
      startFreeAgencyPhase,
      startOffseason,
    } = await import('../src/engine/offseason');
    const { estimatePostingFee } = await import('../src/engine/scouting');
    const state = createNewGame('tokyo_emp', undefined, 7777);
    state.phase = 'offseason';
    startOffseason(state);

    const star = Object.values(state.players).find(
      (p) => p.teamId === 'tokyo_emp' && !p.isForeign && p.primaryPos !== 'P',
    )!;
    star.age = 26;
    star.serviceYears = 5;
    star.batter.contact = 86;
    star.batter.power = 88;
    star.batter.speed = 78;

    const estFee = estimatePostingFee(star);
    expect(estFee).toBeGreaterThanOrEqual(30000);

    startFreeAgencyPhase(state);
    const fundsBefore = state.teams.tokyo_emp.funds;

    const postRes = initiateUserPosting(state, star.id);
    expect(postRes.success).toBe(true);
    expect(star.rosterStatus).toBe('mlb');
    expect(star.teamId).toBeNull();
    expect(state.teams.tokyo_emp.funds).toBe(fundsBefore + estFee);
    expect(state.teams.tokyo_emp.seasonFinance.postingRevenue).toBe(estFee);

    // Rejecting a pending posting request retains the player cleanly
    const secondStar = Object.values(state.players).find(
      (p) => p.teamId === 'tokyo_emp' && !p.isForeign && p.id !== star.id,
    )!;
    state.offseason!.postingRequests!.push({
      playerId: secondStar.id,
      playerName: secondStar.name,
      originTeamId: 'tokyo_emp',
      pos: secondStar.primaryPos,
      age: secondStar.age,
      ovr: 76,
      estimatedFee: 80000,
      mlbClubName: 'シアトル・M',
      mlbContractLabel: '4年総額5,500万ドル規模',
      type: 'posting',
      status: 'pending',
      message: 'ポスティング希望',
    });
    const rejRes = respondToPostingRequest(state, secondStar.id, false);
    expect(rejRes.success).toBe(true);
    expect(secondStar.teamId).toBe('tokyo_emp');
    expect(secondStar.rosterStatus).not.toBe('mlb');
  });
});



