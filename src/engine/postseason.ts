import type {
  GameResult,
  GameState,
  LeagueId,
  PlayoffSeries,
} from '../types';
import { autoManageTeamRoster } from './aiManager';
import { applyDailyRecoveryAndCondition } from './development';
import { recordHomeGameRevenue } from './finance';
import { simulateGame } from './gameSim';
import { calcStandingsFromResults } from './ratings';
import { SeededRng } from './rng';

function buildSeries(params: {
  id: string;
  label: string;
  league: LeagueId | 'nippon';
  higherSeedTeamId: string;
  lowerSeedTeamId: string;
  targetWins: number;
  advantageWin: boolean;
}): PlayoffSeries {
  return {
    ...params,
    higherWins: params.advantageWin ? 1 : 0,
    lowerWins: 0,
    draws: 0,
    games: [],
    winnerTeamId: null,
  };
}

export function initializePostseason(state: GameState): void {
  const cStandings = calcStandingsFromResults(state, state.recentResults, 'central');
  const pStandings = calcStandingsFromResults(state, state.recentResults, 'pacific');

  const c1 = cStandings[0]?.teamId ?? state.teamOrder[0];
  const c2 = cStandings[1]?.teamId ?? state.teamOrder[1];
  const c3 = cStandings[2]?.teamId ?? state.teamOrder[2];

  const p1 = pStandings[0]?.teamId ?? state.teamOrder[6];
  const p2 = pStandings[1]?.teamId ?? state.teamOrder[7];
  const p3 = pStandings[2]?.teamId ?? state.teamOrder[8];

  // Record league pennants
  if (state.teams[c1]) state.teams[c1].pennants += 1;
  if (state.teams[p1]) state.teams[p1].pennants += 1;

  state.phase = 'cs_first';
  state.postseason = {
    centralFirst: buildSeries({
      id: `cs_first_c_${state.year}`,
      label: 'セ・リーグ CS ファーストステージ',
      league: 'central',
      higherSeedTeamId: c2,
      lowerSeedTeamId: c3,
      targetWins: 2,
      advantageWin: false,
    }),
    pacificFirst: buildSeries({
      id: `cs_first_p_${state.year}`,
      label: 'パ・リーグ CS ファーストステージ',
      league: 'pacific',
      higherSeedTeamId: p2,
      lowerSeedTeamId: p3,
      targetWins: 2,
      advantageWin: false,
    }),
    centralFinal: null,
    pacificFinal: null,
    japanSeries: null,
    japanChampionId: null,
  };

  state.news.unshift({
    id: `news_pennant_${state.year}`,
    year: state.year,
    day: state.seasonDay,
    dateLabel: 'レギュラーシーズン終了',
    category: 'record',
    headline: `リーグ優勝決定！ セ:${state.teams[c1]?.shortName} / パ:${state.teams[p1]?.shortName}`,
    detail: `クライマックスシリーズが開幕します。`,
  });

  // Reset minor fatigue slightly before CS
  for (const p of Object.values(state.players)) {
    if (p.rosterStatus === 'ichigun') {
      p.fatigue = Math.max(0, p.fatigue - 25);
    }
  }
}

function playOneSeriesGame(
  state: GameState,
  series: PlayoffSeries,
  stage: GameResult['stage'],
  rng: SeededRng,
): GameResult | null {
  if (series.winnerTeamId) return null;

  const gameNum = series.games.length + 1;
  let homeTeamId = series.higherSeedTeamId;
  let awayTeamId = series.lowerSeedTeamId;

  if (stage === 'japan_series') {
    // Games 1,2,6,7 at higherSeed (or alternating by year; here central/higherSeed gets 1,2,6,7)
    const higherHome = gameNum === 1 || gameNum === 2 || gameNum === 6 || gameNum === 7;
    homeTeamId = higherHome ? series.higherSeedTeamId : series.lowerSeedTeamId;
    awayTeamId = higherHome ? series.lowerSeedTeamId : series.higherSeedTeamId;
  }

  const homeTeam = state.teams[homeTeamId];
  const awayTeam = state.teams[awayTeamId];
  const useDH =
    stage === 'japan_series'
      ? homeTeam.league === 'pacific'
      : series.league === 'pacific';

  const day = state.seasonDay;
  const dateLabel = `${stage === 'japan_series' ? '日本S' : 'CS'} 第${gameNum}戦`;
  const attendance = Math.round(homeTeam.stadium.capacity * 0.98);

  const result = simulateGame({
    gameId: `ps_${series.id}_g${gameNum}`,
    day,
    dateLabel,
    homeTeam,
    awayTeam,
    players: state.players,
    useDH,
    isInterleague: stage === 'japan_series',
    stage,
    attendance,
    rng,
    commitStats: false, // Postseason stats kept separate from regular season awards
  });

  // Postseason attendance revenue boost!
  recordHomeGameRevenue(homeTeam, attendance);

  series.games.push(result);

  if (result.homeScore > result.awayScore) {
    if (homeTeamId === series.higherSeedTeamId) series.higherWins++;
    else series.lowerWins++;
  } else if (result.awayScore > result.homeScore) {
    if (awayTeamId === series.higherSeedTeamId) series.higherWins++;
    else series.lowerWins++;
  } else {
    series.draws++;
  }

  // Check series winner (or after max games in CS: higher seed wins ties)
  if (series.higherWins >= series.targetWins) {
    series.winnerTeamId = series.higherSeedTeamId;
  } else if (series.lowerWins >= series.targetWins) {
    series.winnerTeamId = series.lowerSeedTeamId;
  } else if (stage !== 'japan_series' && series.games.length >= (stage === 'cs_first' ? 3 : 6)) {
    // NPB CS rule: higher seed advances if tied after max games
    series.winnerTeamId =
      series.lowerWins > series.higherWins ? series.lowerSeedTeamId : series.higherSeedTeamId;
  } else if (stage === 'japan_series' && series.games.length >= 8) {
    series.winnerTeamId =
      series.lowerWins > series.higherWins ? series.lowerSeedTeamId : series.higherSeedTeamId;
  }

  return result;
}

export function advancePostseasonDay(state: GameState): GameResult[] {
  const rng = new SeededRng(state.rngState);
  state.seasonDay += 1;

  // Recover pitchers between postseason games
  applyDailyRecoveryAndCondition(state.players, state.teams, state.seasonDay, 'ポストシーズン', rng);
  for (const tid of state.teamOrder) {
    if (tid !== state.userTeamId) {
      autoManageTeamRoster(state.teams[tid], state.players, state.seasonDay);
    }
  }

  const played: GameResult[] = [];
  const ps = state.postseason;

  if (state.phase === 'cs_first') {
    if (ps.centralFirst && !ps.centralFirst.winnerTeamId) {
      const res = playOneSeriesGame(state, ps.centralFirst, 'cs_first', rng);
      if (res) played.push(res);
    }
    if (ps.pacificFirst && !ps.pacificFirst.winnerTeamId) {
      const res = playOneSeriesGame(state, ps.pacificFirst, 'cs_first', rng);
      if (res) played.push(res);
    }

    if (ps.centralFirst?.winnerTeamId && ps.pacificFirst?.winnerTeamId) {
      const cStandings = calcStandingsFromResults(state, state.recentResults, 'central');
      const pStandings = calcStandingsFromResults(state, state.recentResults, 'pacific');
      const c1 = cStandings[0]?.teamId ?? state.teamOrder[0];
      const p1 = pStandings[0]?.teamId ?? state.teamOrder[6];

      ps.centralFinal = buildSeries({
        id: `cs_final_c_${state.year}`,
        label: 'セ・リーグ CS ファイナルステージ',
        league: 'central',
        higherSeedTeamId: c1,
        lowerSeedTeamId: ps.centralFirst.winnerTeamId,
        targetWins: 4,
        advantageWin: true,
      });
      ps.pacificFinal = buildSeries({
        id: `cs_final_p_${state.year}`,
        label: 'パ・リーグ CS ファイナルステージ',
        league: 'pacific',
        higherSeedTeamId: p1,
        lowerSeedTeamId: ps.pacificFirst.winnerTeamId,
        targetWins: 4,
        advantageWin: true,
      });
      state.phase = 'cs_final';
    }
  } else if (state.phase === 'cs_final') {
    if (ps.centralFinal && !ps.centralFinal.winnerTeamId) {
      const res = playOneSeriesGame(state, ps.centralFinal, 'cs_final', rng);
      if (res) played.push(res);
    }
    if (ps.pacificFinal && !ps.pacificFinal.winnerTeamId) {
      const res = playOneSeriesGame(state, ps.pacificFinal, 'cs_final', rng);
      if (res) played.push(res);
    }

    if (ps.centralFinal?.winnerTeamId && ps.pacificFinal?.winnerTeamId) {
      const cWinner = ps.centralFinal.winnerTeamId;
      const pWinner = ps.pacificFinal.winnerTeamId;
      const higherSeed = state.year % 2 === 1 ? cWinner : pWinner;
      const lowerSeed = state.year % 2 === 1 ? pWinner : cWinner;
      ps.japanSeries = buildSeries({
        id: `japan_series_${state.year}`,
        label: `${state.year}年 日本シリーズ`,
        league: 'nippon',
        higherSeedTeamId: higherSeed,
        lowerSeedTeamId: lowerSeed,
        targetWins: 4,
        advantageWin: false,
      });
      state.phase = 'japan_series';
    }
  } else if (state.phase === 'japan_series') {
    if (ps.japanSeries && !ps.japanSeries.winnerTeamId) {
      const res = playOneSeriesGame(state, ps.japanSeries, 'japan_series', rng);
      if (res) played.push(res);
    }
    if (ps.japanSeries?.winnerTeamId) {
      ps.japanChampionId = ps.japanSeries.winnerTeamId;
      const champTeam = state.teams[ps.japanChampionId];
      if (champTeam) champTeam.championships += 1;
      state.news.unshift({
        id: `news_nippon_${state.year}`,
        year: state.year,
        day: state.seasonDay,
        dateLabel: '日本シリーズ閉幕',
        category: 'record',
        headline: `【日本一】${champTeam?.name}が${state.year}年日本シリーズ制覇！`,
        detail: `${ps.japanSeries.higherWins}勝${ps.japanSeries.lowerWins}敗で頂点に立ちました。`,
        teamId: ps.japanChampionId,
      });
      state.phase = 'offseason';
    }
  }

  for (const g of played) {
    state.recentResults.push(g);
  }
  state.rngState = rng.getState();
  return played;
}
