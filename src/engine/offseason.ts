import type {
  ActiveDraftResult,
  ContractOfferState,
  DraftState,
  FreeAgentListing,
  GameState,
  HistoryRecord,
  LeagueId,
  MlbReturneeNotice,
  Player,
  PostingRequest,
  SeasonAwardSummary,
} from '../types';
import { autoManageTeamRoster, MAX_ROSTER_PLAYERS, syncPlayerLineupsAfterRosterChange } from './aiManager';
import { applyOffseasonProgression } from './development';
import {
  classifyFaRank,
  evaluateFairSalary,
  getDraftSigningBonus,
  resetTeamSeasonFinance,
  settleSeasonEndFinance,
} from './finance';
import {
  createEmptyBattingStats,
  createEmptyFarmStats,
  createEmptyPitchingStats,
  generateDraftClass,
  generateForeignMarket,
  generatePlayer,
} from './generator';
import {
  calcPlayerOverall,
  calcStandingsFromResults,
  formatAvg,
  formatEra,
  formatFunds,
} from './ratings';
import { clamp, SeededRng } from './rng';
import { generateSeasonSchedule } from './schedule';
import { computePlayerFaOutlook, computePlayerMlbAmbition } from './scouting';

function collectUsedNames(players: Record<string, Player>): Set<string> {
  return new Set(Object.values(players).map((p) => p.name));
}

function getTeamRoster(players: Record<string, Player>, teamId: string): Player[] {
  return Object.values(players).filter(
    (p) => p.teamId === teamId && p.rosterStatus !== 'retired' && p.rosterStatus !== 'mlb',
  );
}

/**
 * Transitions from finished Japan Series -> Offseason Step 1 (Awards + Retirements + Financial Settlement)
 */
export function startOffseason(state: GameState): void {
  const rng = new SeededRng(state.rngState);
  const cStandings = calcStandingsFromResults(state, state.recentResults, 'central');
  const pStandings = calcStandingsFromResults(state, state.recentResults, 'pacific');

  const cChampId = cStandings[0]?.teamId ?? state.teamOrder[0];
  const pChampId = pStandings[0]?.teamId ?? state.teamOrder[6];
  const jpChampId = state.postseason.japanChampionId ?? cChampId;

  // Settle finances for all 12 teams
  for (let i = 0; i < cStandings.length; i++) {
    const s = cStandings[i];
    settleSeasonEndFinance(state.teams[s.teamId], state.players, i + 1, s.teamId === jpChampId);
  }
  for (let i = 0; i < pStandings.length; i++) {
    const s = pStandings[i];
    settleSeasonEndFinance(state.teams[s.teamId], state.players, i + 1, s.teamId === jpChampId);
  }

  // Compute Awards & Titles
  const activePlayers = Object.values(state.players).filter(
    (p) => p.teamId && p.rosterStatus !== 'retired',
  );
  const leagueOf = (p: Player): LeagueId => state.teams[p.teamId!]?.league ?? 'central';

  const scoreMvp = (p: Player, champTeamId: string): number => {
    const teamBonus = p.teamId === champTeamId ? 25 : 0;
    if (p.primaryPos === 'P') {
      const ip = p.seasonPitching.outs / 3;
      const era = ip > 0 ? (p.seasonPitching.er * 9) / ip : 6;
      return teamBonus + p.seasonPitching.wins * 4 + p.seasonPitching.saves * 2.5 + p.seasonPitching.holds * 1.5 + Math.max(0, 4.0 - era) * 18;
    }
    const avg = p.seasonBatting.ab > 0 ? p.seasonBatting.hits / p.seasonBatting.ab : 0;
    return teamBonus + p.seasonBatting.hr * 2.2 + p.seasonBatting.rbi * 0.7 + avg * 180;
  };

  const cMvp = [...activePlayers]
    .filter((p) => leagueOf(p) === 'central')
    .sort((a, b) => scoreMvp(b, cChampId) - scoreMvp(a, cChampId))[0];
  const pMvp = [...activePlayers]
    .filter((p) => leagueOf(p) === 'pacific')
    .sort((a, b) => scoreMvp(b, pChampId) - scoreMvp(a, pChampId))[0];

  const sawamura = [...activePlayers]
    .filter((p) => p.primaryPos === 'P' && p.seasonPitching.outs >= 360)
    .sort((a, b) => {
      const sA = a.seasonPitching.wins * 4 + a.seasonPitching.so * 0.25 + a.seasonPitching.completeGames * 8 - ((a.seasonPitching.er * 27) / Math.max(1, a.seasonPitching.outs)) * 14;
      const sB = b.seasonPitching.wins * 4 + b.seasonPitching.so * 0.25 + b.seasonPitching.completeGames * 8 - ((b.seasonPitching.er * 27) / Math.max(1, b.seasonPitching.outs)) * 14;
      return sB - sA;
    })[0];

  const royFor = (lg: LeagueId) =>
    [...activePlayers]
      .filter((p) => leagueOf(p) === lg && p.proYears <= 4 && !p.isForeign && (p.seasonBatting.pa >= 120 || p.seasonPitching.outs >= 90))
      .sort((a, b) => scoreMvp(b, lg === 'central' ? cChampId : pChampId) - scoreMvp(a, lg === 'central' ? cChampId : pChampId))[0] ?? null;

  const cRoy = royFor('central');
  const pRoy = royFor('pacific');

  const titles: SeasonAwardSummary['titles'] = [];
  for (const lg of ['central', 'pacific'] as const) {
    const lgBatters = activePlayers.filter((p) => leagueOf(p) === lg && p.primaryPos !== 'P');
    const qualifiedBatters = lgBatters.filter((p) => p.seasonBatting.pa >= 443);
    const batPool = qualifiedBatters.length > 0 ? qualifiedBatters : lgBatters.filter((p) => p.seasonBatting.pa >= 150);

    const batChamp = [...batPool].sort(
      (a, b) =>
        b.seasonBatting.hits / Math.max(1, b.seasonBatting.ab) -
        a.seasonBatting.hits / Math.max(1, a.seasonBatting.ab),
    )[0];
    if (batChamp) {
      batChamp.career.titles.push(`${state.year}年 首位打者`);
      titles.push({
        label: '首位打者',
        league: lg,
        playerId: batChamp.id,
        playerName: batChamp.name,
        teamId: batChamp.teamId!,
        valueText: formatAvg(batChamp.seasonBatting.hits, batChamp.seasonBatting.ab),
      });
    }

    const hrKing = [...lgBatters].sort((a, b) => b.seasonBatting.hr - a.seasonBatting.hr)[0];
    if (hrKing) {
      hrKing.career.titles.push(`${state.year}年 本塁打王`);
      titles.push({
        label: '本塁打王',
        league: lg,
        playerId: hrKing.id,
        playerName: hrKing.name,
        teamId: hrKing.teamId!,
        valueText: `${hrKing.seasonBatting.hr}本`,
      });
    }

    const rbiKing = [...lgBatters].sort((a, b) => b.seasonBatting.rbi - a.seasonBatting.rbi)[0];
    if (rbiKing) {
      rbiKing.career.titles.push(`${state.year}年 打点王`);
      titles.push({
        label: '打点王',
        league: lg,
        playerId: rbiKing.id,
        playerName: rbiKing.name,
        teamId: rbiKing.teamId!,
        valueText: `${rbiKing.seasonBatting.rbi}打点`,
      });
    }

    const sbKing = [...lgBatters].sort((a, b) => b.seasonBatting.sb - a.seasonBatting.sb)[0];
    if (sbKing) {
      titles.push({
        label: '盗塁王',
        league: lg,
        playerId: sbKing.id,
        playerName: sbKing.name,
        teamId: sbKing.teamId!,
        valueText: `${sbKing.seasonBatting.sb}盗塁`,
      });
    }

    const lgPitchers = activePlayers.filter((p) => leagueOf(p) === lg && p.primaryPos === 'P');
    const qualifiedPitchers = lgPitchers.filter((p) => p.seasonPitching.outs >= 429);
    const eraPool = qualifiedPitchers.length > 0 ? qualifiedPitchers : lgPitchers.filter((p) => p.seasonPitching.outs >= 150);

    const eraChamp = [...eraPool].sort(
      (a, b) =>
        (a.seasonPitching.er * 27) / Math.max(1, a.seasonPitching.outs) -
        (b.seasonPitching.er * 27) / Math.max(1, b.seasonPitching.outs),
    )[0];
    if (eraChamp) {
      eraChamp.career.titles.push(`${state.year}年 最優秀防御率`);
      titles.push({
        label: '最優秀防御率',
        league: lg,
        playerId: eraChamp.id,
        playerName: eraChamp.name,
        teamId: eraChamp.teamId!,
        valueText: formatEra(eraChamp.seasonPitching.er, eraChamp.seasonPitching.outs),
      });
    }

    const winKing = [...lgPitchers].sort((a, b) => b.seasonPitching.wins - a.seasonPitching.wins)[0];
    if (winKing) {
      winKing.career.titles.push(`${state.year}年 最多勝`);
      titles.push({
        label: '最多勝',
        league: lg,
        playerId: winKing.id,
        playerName: winKing.name,
        teamId: winKing.teamId!,
        valueText: `${winKing.seasonPitching.wins}勝`,
      });
    }

    const saveKing = [...lgPitchers].sort((a, b) => b.seasonPitching.saves - a.seasonPitching.saves)[0];
    if (saveKing) {
      titles.push({
        label: '最多セーブ',
        league: lg,
        playerId: saveKing.id,
        playerName: saveKing.name,
        teamId: saveKing.teamId!,
        valueText: `${saveKing.seasonPitching.saves}S`,
      });
    }
  }

  if (cMvp) cMvp.career.titles.push(`${state.year}年 セMVP`);
  if (pMvp) pMvp.career.titles.push(`${state.year}年 パMVP`);
  if (sawamura) sawamura.career.titles.push(`${state.year}年 沢村賞`);

  // Retirements
  const retiredPlayerIds: string[] = [];
  for (const p of activePlayers) {
    const ovr = calcPlayerOverall(p);
    let retireProb = 0;
    if (p.age >= 41) retireProb = 0.85;
    else if (p.age >= 38 && ovr < 62) retireProb = 0.45;
    else if (p.age >= 35 && ovr < 50) retireProb = 0.35;
    else if (p.age >= 31 && ovr < 40 && p.seasonBatting.pa < 30 && p.seasonPitching.outs < 30) retireProb = 0.25;

    if (rng.chance(retireProb)) {
      p.rosterStatus = 'retired';
      p.teamId = null;
      retiredPlayerIds.push(p.id);
    }
  }

  // Record annual history snapshot
  const userLeague = state.teams[state.userTeamId].league;
  const userList = userLeague === 'central' ? cStandings : pStandings;
  const uIdx = userList.findIndex((s) => s.teamId === state.userTeamId);
  const uStanding = userList[uIdx];
  const hist: HistoryRecord = {
    year: state.year,
    centralStandings: cStandings,
    pacificStandings: pStandings,
    japanChampionId: jpChampId,
    centralMvpName: cMvp?.name ?? '-',
    pacificMvpName: pMvp?.name ?? '-',
    userRank: uIdx >= 0 ? uIdx + 1 : 1,
    userWins: uStanding?.wins ?? 0,
    userLosses: uStanding?.losses ?? 0,
    userDraws: uStanding?.draws ?? 0,
  };
  state.history.unshift(hist);

  state.phase = 'offseason';
  state.offseason = {
    step: 'awards',
    awards: {
      year: state.year,
      centralChampId: cChampId,
      pacificChampId: pChampId,
      japanSeriesChampId: jpChampId,
      centralMvpId: cMvp?.id ?? '',
      pacificMvpId: pMvp?.id ?? '',
      sawamuraId: sawamura?.id ?? null,
      centralRoyId: cRoy?.id ?? null,
      pacificRoyId: pRoy?.id ?? null,
      titles,
      retiredPlayerIds,
    },
    cutsDone: false,
    draft: null,
    contracts: [],
    activeDraftNominations: [],
    activeDraftPoolIds: [],
    activeDraftResults: [],
    activeDraftDone: false,
    faListings: [],
    pendingCompensation: null,
    foreignPool: [],
    userSignedForeignIds: [],
  };

  state.rngState = rng.getState();
}

export function proceedFromAwardsToCuts(state: GameState): void {
  if (!state.offseason) return;
  const rng = new SeededRng(state.rngState);

  // CPU teams release surplus/aging low-OVR players down to ~50 players so they have draft room
  for (const tid of state.teamOrder) {
    if (tid === state.userTeamId) continue;
    const roster = getTeamRoster(state.players, tid).sort((a, b) => {
      const sA = calcPlayerOverall(a) + (a.age <= 24 ? 14 : 0) - (a.age >= 34 ? 10 : 0);
      const sB = calcPlayerOverall(b) + (b.age <= 24 ? 14 : 0) - (b.age >= 34 ? 10 : 0);
      return sA - sB;
    });
    // Keep at least 46 players and keep minimum 22 pitchers & 22 batters
    let pCount = roster.filter((x) => x.primaryPos === 'P').length;
    let bCount = roster.filter((x) => x.primaryPos !== 'P').length;
    let total = roster.length;
    for (const p of roster) {
      if (total <= 50) break;
      if (p.age <= 22) continue;
      if (p.primaryPos === 'P' && pCount <= 22) continue;
      if (p.primaryPos !== 'P' && bCount <= 22) continue;
      if (calcPlayerOverall(p) < 51 || (p.isForeign && calcPlayerOverall(p) < 62)) {
        p.teamId = null;
        p.rosterStatus = 'free_agent';
        total--;
        if (p.primaryPos === 'P') pCount--;
        else bCount--;
      }
    }
  }

  state.offseason.step = 'cuts';
  state.rngState = rng.getState();
}

export function releaseUserPlayer(state: GameState, playerId: string): void {
  const p = state.players[playerId];
  if (!p || p.teamId !== state.userTeamId) return;
  p.teamId = null;
  p.rosterStatus = 'free_agent';
  p.history.push(`${state.year}年オフ 戦力外通告`);
}

export function startDraftPhase(state: GameState): void {
  if (!state.offseason) return;
  const rng = new SeededRng(state.rngState);
  const usedNames = collectUsedNames(state.players);
  const scoutLv = state.teams[state.userTeamId]?.facilities.scout ?? 2;
  const prospects = generateDraftClass(rng, usedNames, scoutLv, 72);

  // Reverse standings order for draft (worst overall record picks first, alternating Central/Pacific)
  const cStandings = calcStandingsFromResults(state, state.recentResults, 'central');
  const pStandings = calcStandingsFromResults(state, state.recentResults, 'pacific');
  const cRev = [...cStandings].reverse().map((s) => s.teamId);
  const pRev = [...pStandings].reverse().map((s) => s.teamId);

  const waiverOrder: string[] = [];
  for (let i = 0; i < 6; i++) {
    if (state.year % 2 === 1) {
      if (pRev[i]) waiverOrder.push(pRev[i]);
      if (cRev[i]) waiverOrder.push(cRev[i]);
    } else {
      if (cRev[i]) waiverOrder.push(cRev[i]);
      if (pRev[i]) waiverOrder.push(pRev[i]);
    }
  }

  const draft: DraftState = {
    prospects,
    round: 1,
    r1Step: 'nominate',
    r1Bids: {},
    r1Log: [],
    waiverOrder,
    pickCursor: 0,
    userDoneDrafting: false,
    picksLog: [],
  };

  state.offseason.cutsDone = true;
  state.offseason.draft = draft;
  state.offseason.step = 'draft';
  state.rngState = rng.getState();
}

function chooseCpuDraftTarget(
  teamId: string,
  prospects: DraftState['prospects'],
  players: Record<string, Player>,
  rng: SeededRng,
): DraftState['prospects'][number] | null {
  const available = prospects.filter((pr) => !pr.draftedByTeamId);
  if (available.length === 0) return null;
  const roster = getTeamRoster(players, teamId);
  const needPitcher = roster.filter((p) => p.primaryPos === 'P').length < 25;

  const scored = available.map((pr) => {
    const ovr = calcPlayerOverall(pr.truePlayer);
    const potScore =
      pr.displayedGrades.potentialRank === 'S'
        ? 22
        : pr.displayedGrades.potentialRank === 'A'
          ? 14
          : pr.displayedGrades.potentialRank === 'B'
            ? 7
            : 0;
    const posBonus = needPitcher && pr.isPitcher ? 6 : 0;
    return {
      pr,
      score: ovr * 1.1 + potScore + posBonus + rng.range(-4, 4),
    };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].pr;
}

function finalizeDraftPick(
  state: GameState,
  teamId: string,
  prospect: DraftState['prospects'][number],
  round: number,
  pickNum: number,
): void {
  prospect.draftedByTeamId = teamId;
  prospect.draftRound = round;
  prospect.draftPickOrder = pickNum;

  const team = state.teams[teamId];
  const bonus = getDraftSigningBonus(round);
  if (team) {
    team.funds -= bonus;
    team.seasonFinance.draftBonusExpense =
      (team.seasonFinance.draftBonusExpense ?? 0) + bonus;
  }

  const p = prospect.truePlayer;
  p.teamId = teamId;
  p.rosterStatus = 'nigun';
  p.history.push(
    `${state.year}年 ドラフト${round}位 (${team?.shortName ?? teamId} / 契約金${formatFunds(bonus)})`,
  );
  state.players[p.id] = p;
}

export function submitRound1DraftPick(state: GameState, userProspectId: string): void {
  const draft = state.offseason?.draft;
  if (!draft || draft.round !== 1 || draft.r1Step !== 'nominate') return;
  const rng = new SeededRng(state.rngState);

  const userRosterSize = getTeamRoster(state.players, state.userTeamId).length;
  const bids: Record<string, string> = {};
  if (userRosterSize < MAX_ROSTER_PLAYERS && userProspectId) {
    bids[state.userTeamId] = userProspectId;
  }

  // CPU teams submit simultaneous 1st-round nominations (favoring top 12)
  const topAvailable = draft.prospects
    .filter((pr) => !pr.draftedByTeamId)
    .sort((a, b) => calcPlayerOverall(b.truePlayer) - calcPlayerOverall(a.truePlayer));

  for (const tid of state.teamOrder) {
    if (tid === state.userTeamId) continue;
    if (getTeamRoster(state.players, tid).length >= MAX_ROSTER_PLAYERS) continue;
    const pool = topAvailable.slice(0, 8);
    const chosen = rng.pick(pool);
    if (chosen) bids[tid] = chosen.id;
  }

  draft.r1Bids = bids;
  const log: string[] = [];

  // Resolve simultaneous bids + lottery + 外れ1位 automatically
  let teamsPending = state.teamOrder.filter((tid) => Boolean(bids[tid]));
  let currentBids = { ...bids };
  let wave = 1;

  while (teamsPending.length > 0 && wave <= 6) {
    const byTarget: Record<string, string[]> = {};
    for (const tid of teamsPending) {
      const targetId = currentBids[tid];
      if (!targetId) continue;
      if (!byTarget[targetId]) byTarget[targetId] = [];
      byTarget[targetId].push(tid);
    }

    const losers: string[] = [];
    for (const [targetId, bidders] of Object.entries(byTarget)) {
      const prospect = draft.prospects.find((p) => p.id === targetId);
      if (!prospect || prospect.draftedByTeamId) {
        losers.push(...bidders);
        continue;
      }
      if (bidders.length === 1) {
        const winTid = bidders[0];
        finalizeDraftPick(state, winTid, prospect, 1, wave);
        log.push(
          `${wave === 1 ? '1巡目' : `外れ1位(${wave})`} 単独指名: ${state.teams[winTid].shortName} → ${prospect.name} (${prospect.primaryPos})`,
        );
      } else {
        const winnerTid = rng.pick(bidders);
        finalizeDraftPick(state, winnerTid, prospect, 1, wave);
        const bidderNames = bidders.map((t) => state.teams[t].shortName).join('・');
        log.push(
          `${wave === 1 ? '1巡目' : `外れ1位(${wave})`} ${bidders.length}球団競合(${bidderNames}) → 抽選の結果 ${state.teams[winnerTid].shortName}が交渉権獲得！ (${prospect.name})`,
        );
        for (const tid of bidders) {
          if (tid !== winnerTid) losers.push(tid);
        }
      }
    }

    teamsPending = losers;
    if (teamsPending.length > 0) {
      const nextBids: Record<string, string> = {};
      for (const tid of teamsPending) {
        const fallback = chooseCpuDraftTarget(tid, draft.prospects, state.players, rng);
        if (fallback) nextBids[tid] = fallback.id;
      }
      currentBids = nextBids;
      wave++;
    }
  }

  draft.r1Log = log;
  draft.picksLog.push(...log);
  draft.r1Step = 'lottery_result';
  state.rngState = rng.getState();
}

export function advanceDraftToNextUserTurn(state: GameState): void {
  const draft = state.offseason?.draft;
  if (!draft) return;
  const rng = new SeededRng(state.rngState);

  if (draft.round === 1) {
    draft.round = 2;
    draft.r1Step = 'done';
    draft.pickCursor = 0;
  }

  while (draft.round <= 5) {
    const order =
      draft.round % 2 === 0 ? [...draft.waiverOrder].reverse() : [...draft.waiverOrder];
    while (draft.pickCursor < order.length) {
      const tid = order[draft.pickCursor];
      const rosterLen = getTeamRoster(state.players, tid).length;

      if (tid === state.userTeamId && !draft.userDoneDrafting && rosterLen < MAX_ROSTER_PLAYERS) {
        // Pause here for user selection!
        state.rngState = rng.getState();
        return;
      }

      // CPU picks (up to 4-5 rounds based on roster size)
      if (rosterLen < MAX_ROSTER_PLAYERS && (draft.round <= 3 || rosterLen < 58)) {
        const pick = chooseCpuDraftTarget(tid, draft.prospects, state.players, rng);
        if (pick) {
          finalizeDraftPick(state, tid, pick, draft.round, draft.pickCursor + 1);
          draft.picksLog.push(
            `${draft.round}位: ${state.teams[tid].shortName} → ${pick.name} (${pick.primaryPos})`,
          );
        }
      }
      draft.pickCursor++;
    }
    draft.round++;
    draft.pickCursor = 0;
  }

  state.rngState = rng.getState();
}

export function submitUserDraftPick(state: GameState, prospectId: string): void {
  const draft = state.offseason?.draft;
  if (!draft || draft.round < 2 || draft.round > 5) return;
  const prospect = draft.prospects.find((p) => p.id === prospectId && !p.draftedByTeamId);
  if (!prospect) return;

  finalizeDraftPick(state, state.userTeamId, prospect, draft.round, draft.pickCursor + 1);
  draft.picksLog.push(
    `${draft.round}位: ${state.teams[state.userTeamId].shortName} → ${prospect.name} (${prospect.primaryPos})`,
  );
  draft.pickCursor++;
  advanceDraftToNextUserTurn(state);
}

export function finishUserDrafting(state: GameState): void {
  const draft = state.offseason?.draft;
  if (!draft) return;
  draft.userDoneDrafting = true;
  advanceDraftToNextUserTurn(state);
  startContractRenewalsPhase(state);
}

export function startContractRenewalsPhase(state: GameState): void {
  if (!state.offseason) return;
  const rng = new SeededRng(state.rngState);

  // Build user contract offers for players whose contract has 1 year left (or expired)
  const userPlayers = getTeamRoster(state.players, state.userTeamId);
  const offers: ContractOfferState[] = [];

  for (const p of userPlayers) {
    if (p.contract.yearsLeft > 1) {
      p.contract.yearsLeft -= 1;
      continue;
    }
    const fair = evaluateFairSalary(p);
    const willingMin = Math.max(500, Math.round((fair * rng.range(0.86, 0.96)) / 100) * 100);
    offers.push({
      playerId: p.id,
      playerName: p.name,
      age: p.age,
      pos: p.primaryPos,
      prevSalary: p.contract.salary,
      fairSalary: fair,
      offerSalary: fair,
      offerYears: 1,
      status: 'pending',
      willingMin,
      message: `${p.name}「今季の活躍に見合う評価を期待しています。」`,
    });
  }

  // Auto-renew CPU teams
  for (const tid of state.teamOrder) {
    if (tid === state.userTeamId) continue;
    for (const p of getTeamRoster(state.players, tid)) {
      if (p.contract.yearsLeft > 1) {
        p.contract.yearsLeft -= 1;
      } else {
        p.contract.salary = evaluateFairSalary(p);
        p.contract.yearsLeft = 1;
        p.contract.totalYears = 1;
        p.contract.isMultiYear = false;
      }
    }
  }

  offers.sort((a, b) => b.prevSalary - a.prevSalary);
  state.offseason.contracts = offers;
  state.offseason.step = 'contracts';
  state.rngState = rng.getState();
}

export function respondToContractOffer(
  state: GameState,
  playerId: string,
  salary: number,
  years: number,
  action: 'offer' | 'release',
): void {
  const os = state.offseason;
  if (!os) return;
  const offer = os.contracts.find((c) => c.playerId === playerId);
  const p = state.players[playerId];
  if (!offer || !p) return;

  if (action === 'release') {
    offer.status = 'released';
    offer.message = '自由契約（退団）となりました。';
    p.teamId = null;
    p.rosterStatus = 'free_agent';
    p.history.push(`${state.year}年オフ 契約更改で自由契約`);
    return;
  }

  offer.offerSalary = Math.max(500, Math.round(salary / 100) * 100);
  offer.offerYears = clamp(years, 1, 4);

  // Multi-year security lowers salary demand slightly
  const multiYearBonus = offer.offerYears >= 2 ? 0.94 : 1.0;
  const threshold = Math.round(offer.willingMin * multiYearBonus);

  if (offer.offerSalary >= threshold) {
    offer.status = 'accepted';
    p.contract.salary = offer.offerSalary;
    p.contract.yearsLeft = offer.offerYears;
    p.contract.totalYears = offer.offerYears;
    p.contract.isMultiYear = offer.offerYears > 1;
    offer.message = `サイン完了！ (${offer.offerSalary.toLocaleString()}万円 / ${offer.offerYears}年契約)`;
  } else {
    offer.status = offer.status === 'held_out' ? 'held_out' : 'held_out';
    offer.message = `保留しました。「もう少し上積み（目安 ${threshold.toLocaleString()}万円〜）をお願いします。」`;
  }
}

export function autoAcceptAllFairContracts(state: GameState): void {
  const os = state.offseason;
  if (!os) return;
  for (const c of os.contracts) {
    if (c.status === 'pending' || c.status === 'held_out') {
      const target = Math.max(c.fairSalary, c.willingMin);
      respondToContractOffer(state, c.playerId, target, c.offerYears, 'offer');
    }
  }
}

export function getEligibleActiveDraftPlayers(state: GameState, teamId: string): Player[] {
  return getTeamRoster(state.players, teamId).filter(
    (p) => !p.isForeign && p.serviceYears < 8 && !p.contract.isMultiYear && p.proYears >= 1,
  );
}

export function startActiveDraftPhase(state: GameState): void {
  if (!state.offseason) return;
  // Auto-settle any remaining pending contracts at fair salary
  autoAcceptAllFairContracts(state);
  const eligible = getEligibleActiveDraftPlayers(state, state.userTeamId).sort(
    (a, b) => calcPlayerOverall(a) - calcPlayerOverall(b),
  );
  // Pre-suggest 2 mid-age/depth candidates
  const suggestions = eligible
    .filter((p) => p.age >= 23 && p.age <= 30 && calcPlayerOverall(p) < 62)
    .slice(0, 2)
    .map((p) => p.id);

  state.offseason.activeDraftNominations = suggestions;
  state.offseason.step = 'active_draft';
}

export function executeActiveDraft(state: GameState, userNominatedIds: string[]): void {
  const os = state.offseason;
  if (!os || os.activeDraftDone) return;
  const rng = new SeededRng(state.rngState);

  const validUserNoms = userNominatedIds
    .filter((id) => state.players[id]?.teamId === state.userTeamId)
    .slice(0, 2);
  if (validUserNoms.length < 2) {
    const fallback = getEligibleActiveDraftPlayers(state, state.userTeamId).filter(
      (p) => !validUserNoms.includes(p.id),
    );
    while (validUserNoms.length < 2 && fallback.length > 0) {
      validUserNoms.push(fallback.shift()!.id);
    }
  }

  const poolByTeam: Record<string, string[]> = {};
  poolByTeam[state.userTeamId] = validUserNoms;

  for (const tid of state.teamOrder) {
    if (tid === state.userTeamId) continue;
    const elig = getEligibleActiveDraftPlayers(state, tid)
      .filter((p) => p.age >= 22 && p.age <= 32)
      .sort((a, b) => {
        const sA = Math.abs(calcPlayerOverall(a) - 54);
        const sB = Math.abs(calcPlayerOverall(b) - 54);
        return sA - sB;
      });
    poolByTeam[tid] = elig.slice(0, 2).map((p) => p.id);
  }

  const allPoolIds = Object.values(poolByTeam).flat();
  os.activeDraftNominations = validUserNoms;
  os.activeDraftPoolIds = allPoolIds;

  // NPB-style circular chain active draft:
  // Each team picks 1 player from another team's list, and loses 1 player.
  // Order by highest-rated nominated player's team first, ensuring 1-in 1-out for every team!
  const remainingTeamsToPick = new Set(state.teamOrder);
  const teamsWhosePlayerWasTaken = new Set<string>();
  const availablePlayers = allPoolIds
    .map((id) => state.players[id])
    .filter((p): p is Player => Boolean(p));

  const results: ActiveDraftResult[] = [];
  const teamOrderShuffled = rng.shuffle(state.teamOrder);

  // Determine first picking team (team offering best player)
  const bestStart = [...availablePlayers].sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a))[0];
  let currentPicker = bestStart?.teamId ?? teamOrderShuffled[0];

  while (remainingTeamsToPick.size > 0) {
    remainingTeamsToPick.delete(currentPicker);

    // Pick best player from a team that hasn't lost a player yet (and not own team)
    const candidates = availablePlayers
      .filter(
        (p) =>
          p.teamId !== currentPicker &&
          p.teamId !== null &&
          !teamsWhosePlayerWasTaken.has(p.teamId),
      )
      .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));

    const fallbackCandidates =
      candidates.length > 0
        ? candidates
        : availablePlayers.filter((p) => p.teamId !== currentPicker && p.teamId !== null);

    const chosen = fallbackCandidates[0];
    if (!chosen || !chosen.teamId) break;

    const fromTid = chosen.teamId;
    teamsWhosePlayerWasTaken.add(fromTid);

    // Remove chosen & other nominated player from fromTid if we want 1 player lost per team
    for (let i = availablePlayers.length - 1; i >= 0; i--) {
      if (availablePlayers[i].teamId === fromTid) {
        availablePlayers.splice(i, 1);
      }
    }

    chosen.teamId = currentPicker;
    chosen.rosterStatus = 'ichigun';
    chosen.history.push(
      `${state.year}年オフ 現役ドラフトで${state.teams[fromTid].shortName}から${state.teams[currentPicker].shortName}へ移籍`,
    );

    results.push({
      releasedFromTeamId: fromTid,
      acquiredByTeamId: currentPicker,
      playerId: chosen.id,
      playerName: chosen.name,
      pos: chosen.primaryPos,
      age: chosen.age,
    });

    if (remainingTeamsToPick.has(fromTid)) {
      currentPicker = fromTid;
    } else {
      const next = [...remainingTeamsToPick][0];
      if (!next) break;
      currentPicker = next;
    }
  }

  os.activeDraftResults = results;
  os.activeDraftDone = true;
  state.rngState = rng.getState();
}

const MLB_CLUB_POOL = [
  'ロサンゼルス・D',
  'ニューヨーク・Y',
  'ボストン・R',
  'シカゴ・C',
  'サンディエゴ・P',
  'シアトル・M',
  'トロント・B',
  'テキサス・R',
  'サンフランシスコ・G',
  'ヒューストン・A',
];

function buildMlbContractLabel(ovr: number): string {
  if (ovr >= 82) return '5年総額1億ドル規模';
  if (ovr >= 77) return '4年総額5,500万ドル規模';
  if (ovr >= 73) return '3年総額2,500万ドル規模';
  return '2年総額1,000万ドル規模';
}

export function startFreeAgencyPhase(state: GameState): void {
  if (!state.offseason) return;
  const rng = new SeededRng(state.rngState);

  const postingRequests: PostingRequest[] = [];
  const mlbReturnees: MlbReturneeNotice[] = [];
  const mlbDepartedIds = new Set<string>();

  // 1) Check existing MLB players aged 33..38 for NPB return
  for (const p of Object.values(state.players)) {
    if (p.rosterStatus !== 'mlb' || p.age < 33 || p.age > 38) continue;
    if (!rng.chance(0.35)) continue;

    p.rosterStatus = 'free_agent';
    p.teamId = null;
    const prevClub = MLB_CLUB_POOL[rng.int(0, MLB_CLUB_POOL.length - 1)];
    const askSal = Math.max(
      4000,
      Math.round((evaluateFairSalary(p) * rng.range(0.95, 1.15)) / 500) * 500,
    );
    mlbReturnees.push({
      playerId: p.id,
      playerName: p.name,
      age: p.age,
      pos: p.primaryPos,
      prevMlbClub: prevClub,
      askingSalary: askSal,
      signedTeamId: null,
    });
    state.news.unshift({
      id: `news_mlb_ret_${state.year}_${p.id}`,
      year: state.year,
      day: 0,
      dateLabel: `${state.year}年オフ`,
      category: 'offseason',
      headline: `【MLB帰国】元メジャー・${p.name}（${p.age}歳）が日本球界復帰へ`,
      detail: `${prevClub}などを経て自由契約として国内球団との交渉に入ります。`,
      playerId: p.id,
    });
  }

  // 2) Overseas FA & Posting Requests among domestic stars with MLB ambition
  let userPostingCount = 0;
  let totalPostingCount = 0;

  for (const p of Object.values(state.players)) {
    if (
      !p.teamId ||
      p.isForeign ||
      p.rosterStatus === 'retired' ||
      p.rosterStatus === 'mlb'
    ) {
      continue;
    }
    const amb = computePlayerMlbAmbition(p);
    if (!amb.hasMlbDream) continue;
    const ovr = calcPlayerOverall(p);
    const originTeam = state.teams[p.teamId];

    // Overseas FA (8+ service years, single-year, age <= 34, OVR >= 73)
    if (p.serviceYears >= 8 && !p.contract.isMultiYear && p.age <= 34 && ovr >= 73) {
      const prob = ovr >= 78 ? 0.55 : 0.32;
      if (rng.chance(prob)) {
        const club = rng.pick(MLB_CLUB_POOL);
        const contractLabel = buildMlbContractLabel(ovr);
        const prevTid = p.teamId;
        p.teamId = null;
        p.rosterStatus = 'mlb';
        p.history.push(`${state.year}年オフ 海外FA権行使でMLB・${club}へ移籍`);
        if (originTeam) syncPlayerLineupsAfterRosterChange(originTeam, state.players);
        mlbDepartedIds.add(p.id);

        postingRequests.push({
          playerId: p.id,
          playerName: p.name,
          originTeamId: prevTid,
          pos: p.primaryPos,
          age: p.age,
          ovr,
          estimatedFee: 0,
          mlbClubName: club,
          mlbContractLabel: contractLabel,
          type: 'overseas_fa',
          status: 'approved_mlb',
          message: `${originTeam?.shortName ?? ''}・${p.name}が海外FA権を行使し${club}（${contractLabel}）へ移籍決定！`,
        });
        state.news.unshift({
          id: `news_ovfa_${state.year}_${p.id}`,
          year: state.year,
          day: 0,
          dateLabel: `${state.year}年オフ`,
          category: 'offseason',
          headline: `【海外FA】${originTeam?.shortName ?? ''}・${p.name}が${club}へMLB移籍！`,
          detail: `${contractLabel}の大型契約でメジャー挑戦が決まりました。`,
          teamId: prevTid,
          playerId: p.id,
        });
        continue;
      }
    }

    // Posting request (4..7 service years, age <= 31, OVR >= 72)
    if (
      p.serviceYears >= 4 &&
      p.serviceYears < 8 &&
      p.age <= 31 &&
      ovr >= 72 &&
      totalPostingCount < 3
    ) {
      const isUser = p.teamId === state.userTeamId;
      if (isUser && userPostingCount >= 2) continue;
      const prob = ovr >= 78 ? 0.45 : 0.25;
      if (!rng.chance(prob)) continue;

      const club = rng.pick(MLB_CLUB_POOL);
      const contractLabel = buildMlbContractLabel(ovr);
      const req: PostingRequest = {
        playerId: p.id,
        playerName: p.name,
        originTeamId: p.teamId,
        pos: p.primaryPos,
        age: p.age,
        ovr,
        estimatedFee: amb.estimatedPostingFee,
        mlbClubName: club,
        mlbContractLabel: contractLabel,
        type: 'posting',
        status: 'pending',
        message: `${p.name}（${p.age}歳）がポスティングでのMLB挑戦を希望。${club}が興味（譲渡金見込 ${formatFunds(amb.estimatedPostingFee)}）。`,
      };

      if (isUser) {
        userPostingCount++;
        totalPostingCount++;
        postingRequests.push(req);
      } else {
        totalPostingCount++;
        if (rng.chance(0.6)) {
          req.status = 'approved_mlb';
          const prevTid = p.teamId;
          p.teamId = null;
          p.rosterStatus = 'mlb';
          if (originTeam) {
            originTeam.funds += req.estimatedFee;
            originTeam.seasonFinance.postingRevenue =
              (originTeam.seasonFinance.postingRevenue ?? 0) + req.estimatedFee;
            syncPlayerLineupsAfterRosterChange(originTeam, state.players);
          }
          p.history.push(
            `${state.year}年オフ ポスティングでMLB・${club}へ移籍（譲渡金 ${formatFunds(req.estimatedFee)}）`,
          );
          mlbDepartedIds.add(p.id);
          state.news.unshift({
            id: `news_post_${state.year}_${p.id}`,
            year: state.year,
            day: 0,
            dateLabel: `${state.year}年オフ`,
            category: 'offseason',
            headline: `【ポスティング】${originTeam?.shortName ?? ''}・${p.name}が${club}へ移籍！`,
            detail: `${originTeam?.shortName ?? ''}へ譲渡金${formatFunds(req.estimatedFee)}が入ります。`,
            teamId: prevTid,
            playerId: p.id,
          });
        } else {
          req.status = 'rejected';
          req.message = `${originTeam?.shortName ?? ''}が${p.name}のポスティング申請を見送り残留決定。`;
        }
        postingRequests.push(req);
      }
    }
  }

  // 3) Identify domestic FA-eligible players who declare FA (serviceYears >= 8, domestic, not multi-year, OVR >= 58)
  const listings: FreeAgentListing[] = [];
  for (const p of Object.values(state.players)) {
    if (
      !p.teamId ||
      p.isForeign ||
      p.rosterStatus === 'retired' ||
      p.rosterStatus === 'mlb' ||
      mlbDepartedIds.has(p.id) ||
      p.serviceYears < 8 ||
      p.contract.isMultiYear
    ) {
      continue;
    }
    const ovr = calcPlayerOverall(p);
    if (ovr < 58 || p.age >= 37) continue;

    // Players with high market value, playing-time dissatisfaction, or ambitious mindset test FA more often
    const declareProb = computePlayerFaOutlook(p, state).declareProb;
    if (!rng.chance(declareProb)) continue;

    const rank = classifyFaRank(p, state.players);
    p.contract.faRank = rank;
    const askSal = Math.round((evaluateFairSalary(p) * rng.range(1.08, 1.25)) / 500) * 500;
    const askYears = p.age <= 32 ? rng.int(3, 4) : 2;

    listings.push({
      playerId: p.id,
      originTeamId: p.teamId,
      rank,
      askingSalary: Math.max(askSal, 4500),
      askingYears: askYears,
      interestedTeamIds: state.teamOrder.filter(
        (tid) => tid !== p.teamId && state.teams[tid].funds >= askSal * 1.2 && rng.chance(0.35),
      ),
      signedTeamId: null,
      compensationResolved: rank === 'C',
      requiresProtectionChoice: false,
    });
  }

  state.offseason.faListings = listings;
  state.offseason.postingRequests = postingRequests;
  state.offseason.mlbReturnees = mlbReturnees;
  state.offseason.step = 'free_agency';
  state.rngState = rng.getState();
}

export function respondToPostingRequest(
  state: GameState,
  playerId: string,
  approve: boolean,
  forceDealSuccess = false,
): { success: boolean; message: string } {
  const os = state.offseason;
  if (!os) return { success: false, message: 'オフシーズン期間外です。' };
  const requests = os.postingRequests ?? [];
  const req = requests.find((r) => r.playerId === playerId && r.status === 'pending');
  const p = state.players[playerId];
  if (!req || !p) {
    return { success: false, message: '対象のポスティング申請が見つかりません。' };
  }

  const team = state.teams[req.originTeamId];
  if (!approve) {
    req.status = 'rejected';
    req.message = `球団判断によりポスティング申請を見送り、${team?.shortName ?? ''}に残留決定。`;
    p.history.push(`${state.year}年オフ ポスティング見送りにより${team?.shortName ?? ''}に残留`);
    return { success: true, message: `${p.name}のポスティングを見送り、残留させました。` };
  }

  const rng = new SeededRng(state.rngState);
  const dealSucceeded = forceDealSuccess || rng.chance(0.9);
  state.rngState = rng.getState();

  if (!dealSucceeded) {
    req.status = 'failed_negotiation';
    req.message = `${req.mlbClubName}側と契約条件が折り合わず破談・${team?.shortName ?? ''}に残留。`;
    p.history.push(`${state.year}年オフ ポスティング交渉不成立で${team?.shortName ?? ''}に残留`);
    return {
      success: false,
      message: `${p.name}はMLB側と合意に至らず交渉不成立・残留となりました。`,
    };
  }

  req.status = 'approved_mlb';
  p.teamId = null;
  p.rosterStatus = 'mlb';
  if (team) {
    team.funds += req.estimatedFee;
    team.seasonFinance.postingRevenue =
      (team.seasonFinance.postingRevenue ?? 0) + req.estimatedFee;
    syncPlayerLineupsAfterRosterChange(team, state.players);
  }
  p.history.push(
    `${state.year}年オフ ポスティングでMLB・${req.mlbClubName}へ移籍（譲渡金 ${formatFunds(req.estimatedFee)}）`,
  );
  state.news.unshift({
    id: `news_user_post_${state.year}_${p.id}`,
    year: state.year,
    day: 0,
    dateLabel: `${state.year}年オフ`,
    category: 'offseason',
    headline: `【MLB移籍】${team?.shortName ?? ''}・${p.name}がポスティングで${req.mlbClubName}へ！`,
    detail: `球団に譲渡金 ${formatFunds(req.estimatedFee)} が入りました。`,
    teamId: team?.id,
    playerId: p.id,
  });

  return {
    success: true,
    message: `${p.name}の${req.mlbClubName}移籍が成立し、譲渡金 ${formatFunds(req.estimatedFee)} を獲得しました！`,
  };
}

export function getUserPostingEligiblePlayers(state: GameState): Player[] {
  const os = state.offseason;
  if (!os) return [];
  const blockedIds = new Set<string>([
    ...(os.postingRequests ?? []).map((r) => r.playerId),
    ...os.faListings.map((f) => f.playerId),
  ]);
  return Object.values(state.players)
    .filter(
      (p) =>
        p.teamId === state.userTeamId &&
        !p.isForeign &&
        !p.injury &&
        p.rosterStatus !== 'retired' &&
        p.rosterStatus !== 'mlb' &&
        p.serviceYears >= 4 &&
        p.age <= 32 &&
        calcPlayerOverall(p) >= 70 &&
        !blockedIds.has(p.id),
    )
    .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));
}

export function initiateUserPosting(
  state: GameState,
  playerId: string,
): { success: boolean; message: string } {
  const os = state.offseason;
  if (!os) return { success: false, message: 'オフシーズン期間外です。' };
  const p = state.players[playerId];
  if (!p || p.teamId !== state.userTeamId || p.isForeign) {
    return { success: false, message: 'ポスティング対象にできない選手です。' };
  }
  const ovr = calcPlayerOverall(p);
  if (p.serviceYears < 4 || p.age > 32 || ovr < 70) {
    return {
      success: false,
      message: '在籍年数4年以上・32歳以下・OVR70以上の国内選手がポスティング対象です。',
    };
  }
  const rng = new SeededRng(state.rngState);
  const club = rng.pick(MLB_CLUB_POOL);
  state.rngState = rng.getState();

  const fee = computePlayerMlbAmbition(p).estimatedPostingFee;
  const req: PostingRequest = {
    playerId: p.id,
    playerName: p.name,
    originTeamId: state.userTeamId,
    pos: p.primaryPos,
    age: p.age,
    ovr,
    estimatedFee: fee,
    mlbClubName: club,
    mlbContractLabel: buildMlbContractLabel(ovr),
    type: 'posting',
    status: 'pending',
    message: `球団容認によりポスティング公示。${club}が獲得オファー。`,
  };
  os.postingRequests = [...(os.postingRequests ?? []), req];
  return respondToPostingRequest(state, p.id, true, true);
}

export function signMlbReturnee(
  state: GameState,
  playerId: string,
): { success: boolean; message: string } {
  const os = state.offseason;
  if (!os) return { success: false, message: 'オフシーズン期間外です。' };
  const ret = (os.mlbReturnees ?? []).find((r) => r.playerId === playerId && !r.signedTeamId);
  const p = state.players[playerId];
  const team = state.teams[state.userTeamId];
  if (!ret || !p || !team) {
    return { success: false, message: '対象のMLB帰国選手はすでに契約済みです。' };
  }
  if (getTeamRoster(state.players, team.id).length >= MAX_ROSTER_PLAYERS) {
    return { success: false, message: '支配下登録枠（70人）がいっぱいです。' };
  }
  if (team.funds < ret.askingSalary) {
    return { success: false, message: '球団資金が不足しています。' };
  }

  ret.signedTeamId = team.id;
  p.teamId = team.id;
  const igCount = getTeamRoster(state.players, team.id).filter(
    (x) => x.rosterStatus === 'ichigun',
  ).length;
  p.rosterStatus = igCount < 31 ? 'ichigun' : 'nigun';
  p.contract = {
    salary: ret.askingSalary,
    yearsLeft: 2,
    totalYears: 2,
    isMultiYear: true,
  };
  team.funds -= ret.askingSalary;
  team.seasonFinance.signingExpense += ret.askingSalary;
  p.history.push(`${state.year}年オフ MLB・${ret.prevMlbClub}から${team.shortName}へ入団`);
  syncPlayerLineupsAfterRosterChange(team, state.players);

  return { success: true, message: `MLB帰国組・${p.name}を獲得しました！` };
}

export function bidOnFreeAgent(
  state: GameState,
  faPlayerId: string,
  offerSalary: number,
  offerYears: number,
): { success: boolean; message: string } {
  const os = state.offseason;
  if (!os) return { success: false, message: 'FA期間ではありません。' };
  const listing = os.faListings.find((l) => l.playerId === faPlayerId);
  const p = state.players[faPlayerId];
  const userTeam = state.teams[state.userTeamId];
  if (!listing || !p || listing.signedTeamId) {
    return { success: false, message: 'すでに契約先が決定しています。' };
  }
  if (offerSalary > userTeam.funds) {
    return { success: false, message: '球団資金が不足しています。' };
  }

  const rng = new SeededRng(state.rngState);
  const isRetention = listing.originTeamId === state.userTeamId;
  const reqSal = isRetention ? listing.askingSalary * 0.92 : listing.askingSalary;

  if (offerSalary < reqSal || offerYears < listing.askingYears - 1) {
    state.rngState = rng.getState();
    return {
      success: false,
      message: `${p.name}「もう少し条件面（年俸${Math.round(reqSal).toLocaleString()}万円・${listing.askingYears}年以上）をご検討ください。」`,
    };
  }

  // Signed by user!
  listing.signedTeamId = state.userTeamId;
  const prevTeamId = listing.originTeamId;
  p.teamId = state.userTeamId;
  p.rosterStatus = 'ichigun';
  p.contract.salary = offerSalary;
  p.contract.yearsLeft = offerYears;
  p.contract.totalYears = offerYears;
  p.contract.isMultiYear = offerYears > 1;
  userTeam.seasonFinance.signingExpense += offerSalary;
  userTeam.funds -= Math.round(offerSalary * 0.5); // signing bonus portion

  if (!isRetention) {
    p.history.push(
      `${state.year}年オフ FAで${state.teams[prevTeamId].shortName}から${userTeam.shortName}へ移籍`,
    );
    if (listing.rank === 'A' || listing.rank === 'B') {
      // User must protect 28 players and CPU takes compensation (or cash)
      const userRoster = getTeamRoster(state.players, state.userTeamId)
        .filter((x) => x.id !== p.id && !x.isForeign)
        .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));
      os.pendingCompensation = {
        faPlayerId: p.id,
        fromTeamId: prevTeamId,
        toTeamId: state.userTeamId,
        rank: listing.rank,
        mode: 'user_must_protect',
        protectedIds: userRoster.slice(0, 28).map((x) => x.id),
      };
      listing.requiresProtectionChoice = true;
    } else {
      listing.compensationResolved = true;
    }
  } else {
    p.history.push(`${state.year}年オフ FA権行使の上で${userTeam.shortName}に残留`);
    listing.compensationResolved = true;
  }

  state.rngState = rng.getState();
  return { success: true, message: `${p.name}とのFA契約が合意に達しました！` };
}

export function resolvePendingFaCompensation(
  state: GameState,
  choice: {
    protectedIds?: string[]; // when mode === 'user_must_protect'
    pickedPlayerId?: string | 'cash'; // when mode === 'user_lost_pick'
  },
): string {
  const os = state.offseason;
  if (!os || !os.pendingCompensation) return '';
  const comp = os.pendingCompensation;
  const listing = os.faListings.find((l) => l.playerId === comp.faPlayerId);
  const faPlayer = state.players[comp.faPlayerId];
  const cashRate = comp.rank === 'A' ? 0.5 : 0.4;
  const cashComp = Math.round((faPlayer?.contract.salary ?? 10000) * cashRate);

  let msg = '';

  if (comp.mode === 'user_must_protect') {
    const protSet = new Set(choice.protectedIds ?? comp.protectedIds);
    const unprotected = getTeamRoster(state.players, comp.toTeamId)
      .filter((p) => !p.isForeign && p.id !== comp.faPlayerId && !protSet.has(p.id))
      .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));

    const bestPick = unprotected[0];
    if (bestPick && calcPlayerOverall(bestPick) >= 50) {
      bestPick.teamId = comp.fromTeamId;
      bestPick.rosterStatus = 'nigun';
      bestPick.history.push(
        `${state.year}年オフ FA人的補償で${state.teams[comp.fromTeamId].shortName}へ移籍`,
      );
      const smallCash = Math.round((faPlayer?.contract.salary ?? 10000) * (comp.rank === 'A' ? 0.5 : 0.4) * 0.5);
      state.teams[comp.toTeamId].funds -= smallCash;
      state.teams[comp.fromTeamId].funds += smallCash;
      msg = `${state.teams[comp.fromTeamId].shortName}は人的補償として${bestPick.name}（＋金銭${smallCash.toLocaleString()}万円）を獲得しました。`;
    } else {
      state.teams[comp.toTeamId].funds -= cashComp;
      state.teams[comp.fromTeamId].funds += cashComp;
      msg = `${state.teams[comp.fromTeamId].shortName}は金銭補償（${cashComp.toLocaleString()}万円）を選択しました。`;
    }
  } else {
    // user_lost_pick: user chooses player from unprotected CPU list or cash
    if (choice.pickedPlayerId && choice.pickedPlayerId !== 'cash') {
      const picked = state.players[choice.pickedPlayerId];
      if (picked && picked.teamId === comp.toTeamId) {
        picked.teamId = state.userTeamId;
        picked.rosterStatus = 'ichigun';
        picked.history.push(
          `${state.year}年オフ FA人的補償で${state.teams[comp.toTeamId].shortName}から移籍`,
        );
        msg = `FA人的補償として${picked.name}を獲得しました！`;
      }
    } else {
      state.teams[comp.toTeamId].funds -= cashComp;
      state.teams[state.userTeamId].funds += cashComp;
      msg = `FA金銭補償（${cashComp.toLocaleString()}万円）を受け取りました。`;
    }
  }

  if (listing) {
    listing.compensationResolved = true;
    listing.requiresProtectionChoice = false;
  }
  os.pendingCompensation = null;
  return msg;
}

export function resolveRemainingCpuFreeAgentsAndAdvance(state: GameState): void {
  const os = state.offseason;
  if (!os) return;
  const rng = new SeededRng(state.rngState);

  for (const listing of os.faListings) {
    if (listing.signedTeamId) continue;
    const p = state.players[listing.playerId];
    if (!p) continue;

    // CPU team signs or origin team retains using player FA outlook
    const interestedCpu = listing.interestedTeamIds.filter((tid) => tid !== state.userTeamId);
    const leaveProb = computePlayerFaOutlook(p, state).leaveProb;
    const destTid =
      interestedCpu.length > 0 && rng.chance(leaveProb)
        ? rng.pick(interestedCpu)
        : listing.originTeamId;

    listing.signedTeamId = destTid;
    p.contract.salary = listing.askingSalary;
    p.contract.yearsLeft = listing.askingYears;
    p.contract.totalYears = listing.askingYears;
    p.contract.isMultiYear = listing.askingYears > 1;

    if (destTid !== listing.originTeamId) {
      const prevTid = listing.originTeamId;
      p.teamId = destTid;
      p.rosterStatus = 'ichigun';
      p.history.push(
        `${state.year}年オフ FAで${state.teams[prevTid].shortName}から${state.teams[destTid].shortName}へ移籍`,
      );
      // If CPU signed a Rank A/B player away from user, pause and let user pick compensation!
      if (prevTid === state.userTeamId && (listing.rank === 'A' || listing.rank === 'B') && !os.pendingCompensation) {
        const destRoster = getTeamRoster(state.players, destTid)
          .filter((x) => !x.isForeign && x.id !== p.id)
          .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));
        os.pendingCompensation = {
          faPlayerId: p.id,
          fromTeamId: state.userTeamId,
          toTeamId: destTid,
          rank: listing.rank,
          mode: 'user_lost_pick',
          protectedIds: destRoster.slice(0, 28).map((x) => x.id),
        };
        state.rngState = rng.getState();
        return; // Let UI show user_lost_pick selector!
      }
    }
    listing.compensationResolved = true;
  }

  // Reject any unresolved pending posting requests when FA closes
  for (const req of os.postingRequests ?? []) {
    if (req.status === 'pending') {
      req.status = 'rejected';
    }
  }

  // Allow CPU teams to sign remaining unsigned MLB returnees
  for (const ret of os.mlbReturnees ?? []) {
    if (ret.signedTeamId) continue;
    const p = state.players[ret.playerId];
    if (!p) continue;
    const cpuCands = state.teamOrder.filter(
      (tid) =>
        tid !== state.userTeamId &&
        state.teams[tid].funds >= ret.askingSalary * 1.1 &&
        getTeamRoster(state.players, tid).length < MAX_ROSTER_PLAYERS - 2,
    );
    if (cpuCands.length > 0 && rng.chance(0.65)) {
      const destTid = rng.pick(cpuCands);
      const destTeam = state.teams[destTid];
      ret.signedTeamId = destTid;
      p.teamId = destTid;
      const igCount = getTeamRoster(state.players, destTid).filter(
        (x) => x.rosterStatus === 'ichigun',
      ).length;
      p.rosterStatus = igCount < 31 ? 'ichigun' : 'nigun';
      p.contract = {
        salary: ret.askingSalary,
        yearsLeft: 2,
        totalYears: 2,
        isMultiYear: true,
      };
      destTeam.funds -= ret.askingSalary;
      destTeam.seasonFinance.signingExpense += ret.askingSalary;
      p.history.push(
        `${state.year}年オフ MLB・${ret.prevMlbClub}から${destTeam.shortName}へ入団`,
      );
      syncPlayerLineupsAfterRosterChange(destTeam, state.players);
    }
  }

  // Advance to foreign_pickup
  const usedNames = collectUsedNames(state.players);
  const scoutLv = state.teams[state.userTeamId]?.facilities.scout ?? 2;
  os.foreignPool = generateForeignMarket(rng, usedNames, scoutLv, 16);
  os.step = 'foreign_pickup';
  state.rngState = rng.getState();
}

export function signForeignCandidate(
  state: GameState,
  candidateId: string,
  teamId: string,
): { success: boolean; message: string } {
  const os = state.offseason;
  const pool = os ? os.foreignPool : state.foreignScoutPool;
  const cand = pool.find((c) => c.id === candidateId && !c.signedByTeamId);
  const team = state.teams[teamId];
  if (!cand || !team) return { success: false, message: '獲得できませんでした。' };

  if (getTeamRoster(state.players, teamId).length >= MAX_ROSTER_PLAYERS) {
    return { success: false, message: '支配下登録枠（70人）がいっぱいです。' };
  }
  if (team.funds < cand.askingSalary) {
    return { success: false, message: '球団資金が不足しています。' };
  }

  cand.signedByTeamId = teamId;
  const p = cand.truePlayer;
  p.teamId = teamId;
  const igCount = getTeamRoster(state.players, teamId).filter((x) => x.rosterStatus === 'ichigun').length;
  const igFor = getTeamRoster(state.players, teamId).filter((x) => x.rosterStatus === 'ichigun' && x.isForeign).length;
  p.rosterStatus = igCount < 31 && igFor < 4 ? 'ichigun' : 'nigun';
  p.history.push(`${state.year}年 ${team.shortName}に入団`);
  state.players[p.id] = p;

  team.funds -= cand.askingSalary;
  team.seasonFinance.signingExpense += cand.askingSalary;
  if (os && teamId === state.userTeamId) {
    os.userSignedForeignIds.push(p.id);
  }
  syncPlayerLineupsAfterRosterChange(team, state.players);

  return { success: true, message: `${p.name}を獲得しました！` };
}

export function finishOffseasonAndStartNextSeason(state: GameState): void {
  const rng = new SeededRng(state.rngState);
  const os = state.offseason;

  // CPU teams sign remaining foreign candidates if they have fewer than 2 foreign players
  if (os) {
    for (const tid of state.teamOrder) {
      if (tid === state.userTeamId) continue;
      const foreignCount = getTeamRoster(state.players, tid).filter((p) => p.isForeign).length;
      if (foreignCount < 2) {
        const cand = os.foreignPool.find((c) => !c.signedByTeamId && state.teams[tid].funds >= c.askingSalary);
        if (cand) signForeignCandidate(state, cand.id, tid);
      }
    }
  }

  // Roster Integrity Guard: guarantee every team has enough healthy pitchers/catchers/batters
  const usedNames = collectUsedNames(state.players);
  for (const tid of state.teamOrder) {
    const roster = getTeamRoster(state.players, tid);
    const pCount = roster.filter((p) => p.primaryPos === 'P').length;
    const cCount = roster.filter((p) => p.primaryPos === 'C').length;
    const bCount = roster.filter((p) => p.primaryPos !== 'P').length;

    for (let i = pCount; i < 20; i++) {
      const p = generatePlayer({
        rng,
        usedNames,
        teamId: tid,
        primaryPos: 'P',
        pitcherRole: i % 2 === 0 ? 'SP' : 'RP',
        tier: 'depth',
        age: rng.int(20, 26),
        rosterStatus: 'nigun',
      });
      state.players[p.id] = p;
    }
    for (let i = cCount; i < 3; i++) {
      const p = generatePlayer({
        rng,
        usedNames,
        teamId: tid,
        primaryPos: 'C',
        tier: 'depth',
        age: rng.int(20, 26),
        rosterStatus: 'nigun',
      });
      state.players[p.id] = p;
    }
    for (let i = bCount; i < 22; i++) {
      const p = generatePlayer({
        rng,
        usedNames,
        teamId: tid,
        primaryPos: rng.pick(['1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF']),
        tier: 'depth',
        age: rng.int(20, 26),
        rosterStatus: 'nigun',
      });
      state.players[p.id] = p;
    }
  }

  // Accumulate season stats into career & reset season counters
  for (const p of Object.values(state.players)) {
    if (p.rosterStatus === 'retired') continue;
    if (p.rosterStatus === 'mlb') {
      if (p.age >= 40) p.rosterStatus = 'retired';
      continue;
    }
    const b = p.seasonBatting;
    const pt = p.seasonPitching;
    if (b.games > 0 || pt.games > 0) {
      p.career.seasons += 1;
      p.career.games += b.games;
      p.career.ab += b.ab;
      p.career.hits += b.hits;
      p.career.hr += b.hr;
      p.career.rbi += b.rbi;
      p.career.sb += b.sb;
      p.career.bb += b.bb;
      p.career.so += b.so;
      p.career.pGames += pt.games;
      p.career.wins += pt.wins;
      p.career.losses += pt.losses;
      p.career.holds += pt.holds;
      p.career.saves += pt.saves;
      p.career.outs += pt.outs;
      p.career.er += pt.er;
      p.career.pSo += pt.so;
    }
    p.seasonBatting = createEmptyBattingStats();
    p.seasonPitching = createEmptyPitchingStats();
    p.farmStats = createEmptyFarmStats();
    p.demotedUntilDay = -1;
    p.lastPitchedDay = -10;
    p.recentPitchCounts = [];
  }

  // Advance Year + Offseason progression + Spring Camp
  state.year += 1;
  const campNews = applyOffseasonProgression(state.players, state.teams, state.year, rng);

  for (const tid of state.teamOrder) {
    resetTeamSeasonFinance(state.teams[tid]);
    autoManageTeamRoster(state.teams[tid], state.players, 0);
  }

  const { schedule, totalDays } = generateSeasonSchedule(state.teams, state.teamOrder, rng);
  state.schedule = schedule;
  state.totalSeasonDays = totalDays;
  state.seasonDay = 0;
  state.phase = 'regular';
  state.recentResults = [];
  state.offseason = null;
  state.pendingTradeOffer = null;
  state.lastDigest = null;
  state.postseason = {
    centralFirst: null,
    pacificFirst: null,
    centralFinal: null,
    pacificFinal: null,
    japanSeries: null,
    japanChampionId: null,
  };

  // Refresh mid-season foreign pool
  state.foreignScoutPool = generateForeignMarket(
    rng,
    collectUsedNames(state.players),
    state.teams[state.userTeamId]?.facilities.scout ?? 2,
    12,
  );

  state.news.unshift(
    {
      id: `news_open_${state.year}`,
      year: state.year,
      day: 0,
      dateLabel: '開幕',
      category: 'offseason',
      headline: `${state.year}年シーズン ペナントレース開幕！`,
      detail: `全143試合の長丁場が幕を開けます。`,
    },
    ...campNews,
  );
  state.news = state.news.slice(0, 120);

  state.rngState = rng.getState();
}
