import { describe, expect, it } from 'vitest';
import {
  advanceDraftToNextUserTurn,
  autoAcceptAllFairContracts,
  executeActiveDraft,
  finishOffseasonAndStartNextSeason,
  finishUserDrafting,
  proceedFromAwardsToCuts,
  resolvePendingFaCompensation,
  resolveRemainingCpuFreeAgentsAndAdvance,
  signForeignCandidate,
  startActiveDraftPhase,
  startDraftPhase,
  startFreeAgencyPhase,
  startOffseason,
  submitRound1DraftPick,
  submitUserDraftPick,
} from '../src/engine/offseason';
import { advancePostseasonDay } from '../src/engine/postseason';
import { advanceRegularSeason, createNewGame } from '../src/engine/seasonController';

function runCompleteOffseasonCycle(state: ReturnType<typeof createNewGame>) {
  // Finish postseason
  let psGuard = 0;
  while (state.phase !== 'offseason' && psGuard < 40) {
    advancePostseasonDay(state);
    psGuard++;
  }
  expect(state.phase).toBe('offseason');
  expect(state.postseason.japanChampionId).toBeTruthy();

  // 1. Awards
  startOffseason(state);
  expect(state.offseason?.step).toBe('awards');
  expect(state.offseason?.awards?.titles.length).toBeGreaterThanOrEqual(10);

  // 2. Cuts
  proceedFromAwardsToCuts(state);
  expect(state.offseason?.step).toBe('cuts');

  // 3. Draft (R1 + lottery + R2-R5)
  startDraftPhase(state);
  expect(state.offseason?.step).toBe('draft');
  const firstProspect = state.offseason!.draft!.prospects[0];
  submitRound1DraftPick(state, firstProspect.id);
  expect(state.offseason!.draft!.r1Step).toBe('lottery_result');
  advanceDraftToNextUserTurn(state);

  let dGuard = 0;
  while (state.offseason!.draft!.round <= 5 && dGuard < 10) {
    const avail = state.offseason!.draft!.prospects.find((p) => !p.draftedByTeamId);
    if (!avail) break;
    submitUserDraftPick(state, avail.id);
    dGuard++;
  }
  finishUserDrafting(state);
  expect(state.offseason?.step).toBe('contracts');

  // 4. Contract renewals
  autoAcceptAllFairContracts(state);
  for (const c of state.offseason!.contracts) {
    expect(c.status).toBe('accepted');
  }

  // 5. Active draft (現役ドラフト)
  startActiveDraftPhase(state);
  expect(state.offseason?.step).toBe('active_draft');
  executeActiveDraft(state, state.offseason!.activeDraftNominations);
  expect(state.offseason!.activeDraftDone).toBe(true);
  expect(state.offseason!.activeDraftResults.length).toBe(12);

  // 6. Free Agency + Protection/Compensation if triggered
  startFreeAgencyPhase(state);
  expect(state.offseason?.step).toBe('free_agency');
  resolveRemainingCpuFreeAgentsAndAdvance(state);
  if (state.offseason?.pendingCompensation) {
    resolvePendingFaCompensation(state, { pickedPlayerId: 'cash' });
    resolveRemainingCpuFreeAgentsAndAdvance(state);
  }
  expect(state.offseason?.step).toBe('foreign_pickup');

  // 7. Foreign pickup
  const cand = state.offseason!.foreignPool[0];
  if (cand && state.teams[state.userTeamId].funds >= cand.askingSalary) {
    signForeignCandidate(state, cand.id, state.userTeamId);
  }

  // 8. Spring camp -> Next season
  finishOffseasonAndStartNextSeason(state);
  expect(state.phase).toBe('regular');
  expect(state.offseason).toBeNull();
}

describe('Multi-Year Franchise & Offseason Integration', () => {
  it('completes 2 full back-to-back seasons including Postseason and all Offseason steps cleanly', () => {
    const state = createNewGame('fukuoka_hawks', '福岡テスト', 20260704);
    state.autoStop = {
      onIchigunInjury: false,
      onTradeOffer: false,
      onTradeDeadline: false,
      onInterleagueStart: false,
      onSeasonEnd: false,
    };

    const initialYear = state.year;
    const samplePlayer = Object.values(state.players).find(
      (p) => p.teamId === 'fukuoka_hawks' && p.age <= 28,
    )!;
    const initialAge = samplePlayer.age;

    // Season 1
    let guard = 0;
    while (state.phase === 'regular' && guard < 40) {
      advanceRegularSeason(state, { maxDays: 7, mode: 'days' });
      guard++;
    }
    expect(state.phase).toBe('cs_first');

    runCompleteOffseasonCycle(state);
    expect(state.year).toBe(initialYear + 1);
    expect(state.history).toHaveLength(1);

    // Check every team roster <= 70 and healthy depth
    for (const tid of state.teamOrder) {
      const roster = Object.values(state.players).filter(
        (p) => p.teamId === tid && p.rosterStatus !== 'retired',
      );
      expect(roster.length).toBeLessThanOrEqual(70);
      expect(roster.length).toBeGreaterThanOrEqual(40);
      expect(roster.filter((p) => p.primaryPos === 'P').length).toBeGreaterThanOrEqual(18);
    }

    if (samplePlayer.rosterStatus !== 'retired') {
      expect(samplePlayer.age).toBe(initialAge + 1);
      expect(samplePlayer.career.seasons).toBeGreaterThanOrEqual(1);
    }

    // Season 2
    guard = 0;
    while (state.phase === 'regular' && guard < 40) {
      advanceRegularSeason(state, { maxDays: 7, mode: 'days' });
      guard++;
    }
    expect(state.phase).toBe('cs_first');

    // Assert zero NaN in any player season stats
    for (const p of Object.values(state.players)) {
      expect(Number.isNaN(p.seasonBatting.hits)).toBe(false);
      expect(Number.isNaN(p.seasonPitching.er)).toBe(false);
      expect(Number.isNaN(p.contract.salary)).toBe(false);
    }
  }, 20000);
});
