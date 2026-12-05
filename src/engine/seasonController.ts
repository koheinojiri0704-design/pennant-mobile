import type {
  GameResult,
  GameState,
  NewsItem,
  Player,
  WeeklyDigest,
} from '../types';
import {
  autoManageTeamRoster,
  syncPlayerLineupsAfterRosterChange,
} from './aiManager';
import { applyDailyRecoveryAndCondition } from './development';
import { simulateDailyFarmGames } from './farmSim';
import { calcGameAttendance, recordHomeGameRevenue } from './finance';
import { simulateGame } from './gameSim';
import {
  generateForeignMarket,
  generateInitialLeague,
} from './generator';
import { initializePostseason } from './postseason';
import { calcStandingsFromResults } from './ratings';
import { SeededRng } from './rng';
import { dayToDateLabel, generateSeasonSchedule, isWeekendDay } from './schedule';
import { maybeGenerateCpuTradeOffer } from './trade';

export const TRADE_DEADLINE_DAY = 125; // ~7/31

export function createNewGame(
  userTeamId: string,
  customTeamName?: string,
  seed: number = Date.now(),
): GameState {
  const rng = new SeededRng(seed);
  const { teams, teamOrder, players, usedNames } = generateInitialLeague(seed);

  if (customTeamName && customTeamName.trim().length > 0 && teams[userTeamId]) {
    const trimmed = customTeamName.trim();
    teams[userTeamId].name = trimmed;
    teams[userTeamId].shortName = trimmed.slice(0, 3);
  }

  const { schedule, totalDays } = generateSeasonSchedule(teams, teamOrder, rng);
  const foreignScoutPool = generateForeignMarket(
    rng,
    usedNames,
    teams[userTeamId]?.facilities.scout ?? 2,
    12,
  );

  const year = 2026;
  const state: GameState = {
    version: 1,
    seed,
    rngState: rng.getState(),
    year,
    seasonDay: 0,
    totalSeasonDays: totalDays,
    phase: 'regular',
    userTeamId,
    teams,
    teamOrder,
    players,
    schedule,
    recentResults: [],
    postseason: {
      centralFirst: null,
      pacificFirst: null,
      centralFinal: null,
      pacificFinal: null,
      japanSeries: null,
      japanChampionId: null,
    },
    offseason: null,
    foreignScoutPool,
    pendingTradeOffer: null,
    news: [
      {
        id: `news_init_${year}`,
        year,
        day: 0,
        dateLabel: dayToDateLabel(0),
        category: 'offseason',
        headline: `${year}年プロ野球ペナントレース開幕！`,
        detail: `${teams[userTeamId]?.name}の監督・GMとして日本一を目指しましょう。`,
        teamId: userTeamId,
      },
    ],
    lastDigest: null,
    autoStop: {
      onIchigunInjury: true,
      onTradeOffer: true,
      onTradeDeadline: true,
      onInterleagueStart: true,
      onSeasonEnd: true,
    },
    history: [],
  };

  return state;
}

export interface AdvanceResult {
  daysAdvanced: number;
  gamesPlayed: number;
  digest: WeeklyDigest | null;
  stoppedReason?: string;
}

export function advanceRegularSeason(
  state: GameState,
  options: { maxDays: number; mode: 'days' | 'next_game' | 'next_event' },
): AdvanceResult {
  if (state.phase !== 'regular') {
    return { daysAdvanced: 0, gamesPlayed: 0, digest: null };
  }

  const rng = new SeededRng(state.rngState);
  const startDay = state.seasonDay;

  const userGamesPlayed: WeeklyDigest['games'] = [];
  const digestEvents: string[] = [];
  const userBatterDelta: Record<string, { ab: number; hits: number; hr: number; rbi: number }> = {};
  const userPitcherDelta: Record<string, { outs: number; er: number; so: number; wins: number; saves: number }> = {};

  let daysAdvanced = 0;
  let totalGamesPlayed = 0;
  let stoppedReason: string | undefined;

  // Snapshot current standings win% for attendance calc
  const winPctMap: Record<string, number> = {};
  const refreshWinPct = () => {
    for (const lg of ['central', 'pacific'] as const) {
      for (const s of calcStandingsFromResults(state, state.recentResults, lg)) {
        winPctMap[s.teamId] = s.pct;
      }
    }
  };
  refreshWinPct();

  const interleagueStartDay = state.schedule.find((g) => g.isInterleague)?.day ?? -1;

  for (let step = 0; step < options.maxDays; step++) {
    const day = state.seasonDay;
    const unplayedToday = state.schedule.filter((g) => g.day === day && !g.played);
    const dateLabel = dayToDateLabel(day);

    // Check if interleague starts today and user asked to stop (only after at least 1 step or if mode === 'next_event')
    if (
      daysAdvanced > 0 &&
      day === interleagueStartDay &&
      state.autoStop.onInterleagueStart
    ) {
      stoppedReason = 'セ・パ交流戦が開幕しました！';
      break;
    }

    if (
      daysAdvanced > 0 &&
      day === TRADE_DEADLINE_DAY &&
      state.autoStop.onTradeDeadline
    ) {
      stoppedReason = 'トレード・補強期限（7月31日）を迎えました。';
      break;
    }

    // Play today's scheduled games
    let userPlayedToday = false;
    for (const sg of unplayedToday) {
      const homeTeam = state.teams[sg.homeTeamId];
      const awayTeam = state.teams[sg.awayTeamId];
      const attendance = calcGameAttendance(
        homeTeam,
        awayTeam,
        winPctMap[homeTeam.id] ?? 0.5,
        isWeekendDay(day),
        sg.isInterleague,
      );

      const res: GameResult = simulateGame({
        gameId: sg.id,
        day,
        dateLabel,
        homeTeam,
        awayTeam,
        players: state.players,
        useDH: sg.useDH,
        isInterleague: sg.isInterleague,
        stage: 'regular',
        attendance,
        rng,
        commitStats: true,
      });

      recordHomeGameRevenue(homeTeam, attendance);
      sg.played = true;
      sg.resultId = res.id;
      state.recentResults.push(res);
      totalGamesPlayed++;

      if (homeTeam.id === state.userTeamId || awayTeam.id === state.userTeamId) {
        userPlayedToday = true;
        const isHome = homeTeam.id === state.userTeamId;
        const userScore = isHome ? res.homeScore : res.awayScore;
        const oppScore = isHome ? res.awayScore : res.homeScore;
        const oppTeam = isHome ? awayTeam : homeTeam;
        const outcome: 'W' | 'L' | 'D' =
          userScore > oppScore ? 'W' : userScore < oppScore ? 'L' : 'D';

        userGamesPlayed.push({
          gameId: res.id,
          dateLabel,
          opponentId: oppTeam.id,
          opponentShort: oppTeam.shortName,
          isHome,
          userScore,
          oppScore,
          outcome,
        });

        const uBats = isHome ? res.homeBatters : res.awayBatters;
        for (const b of uBats) {
          if (!userBatterDelta[b.playerId]) {
            userBatterDelta[b.playerId] = { ab: 0, hits: 0, hr: 0, rbi: 0 };
          }
          userBatterDelta[b.playerId].ab += b.ab;
          userBatterDelta[b.playerId].hits += b.hits;
          userBatterDelta[b.playerId].hr += b.hr;
          userBatterDelta[b.playerId].rbi += b.rbi;
        }
        const uPits = isHome ? res.homePitchers : res.awayPitchers;
        for (const p of uPits) {
          if (!userPitcherDelta[p.playerId]) {
            userPitcherDelta[p.playerId] = { outs: 0, er: 0, so: 0, wins: 0, saves: 0 };
          }
          userPitcherDelta[p.playerId].outs += p.outs;
          userPitcherDelta[p.playerId].er += p.er;
          userPitcherDelta[p.playerId].so += p.so;
          if (p.decision === 'W') userPitcherDelta[p.playerId].wins++;
          if (p.decision === 'S') userPitcherDelta[p.playerId].saves++;
        }
      }
    }

    // Daily farm games + recovery + condition + injuries + awakening
    simulateDailyFarmGames(state.players, rng);
    const devEvents = applyDailyRecoveryAndCondition(
      state.players,
      state.teams,
      day,
      dateLabel,
      rng,
    );

    let userIchigunInjured = false;
    for (const ev of devEvents) {
      const newsItem: NewsItem = {
        id: `news_${state.year}_${day}_${ev.playerId}_${ev.type}`,
        year: state.year,
        day,
        dateLabel,
        category: ev.type === 'awakening' ? 'awakening' : ev.type === 'injury' ? 'injury' : 'game',
        headline: ev.headline,
        detail: ev.detail,
        teamId: ev.teamId,
        playerId: ev.playerId,
      };
      if (ev.type === 'awakening' || ev.type === 'injury' || ev.teamId === state.userTeamId) {
        state.news.unshift(newsItem);
      }
      if (ev.teamId === state.userTeamId && (ev.type === 'awakening' || ev.type === 'injury')) {
        digestEvents.push(`${ev.headline}（${ev.detail}）`);
        if (ev.type === 'injury' && ev.isIchigun) {
          userIchigunInjured = true;
        }
      }
    }

    // Sync user lineup safely if any starter got injured
    if (userIchigunInjured) {
      const userTeam = state.teams[state.userTeamId];
      // Move injured player with >= 4 days to 2軍 automatically OR let user swap?
      // Better: keep them in 1軍 status so user sees the injury alert, but syncPlayerLineups replaces them in starting 9 with a healthy 1軍 bench player if needed, or if bench empty we only notify!
      // Actually, syncPlayerLineupsAfterRosterChange replaces injured starter cleanly with healthy 1軍 player.
      syncPlayerLineupsAfterRosterChange(userTeam, state.players);
    }

    // Auto-manage CPU teams when someone got injured or every 4 days
    const cpuHadEvent = devEvents.some((ev) => ev.teamId !== state.userTeamId && (ev.type === 'injury' || ev.type === 'recovery'));
    if (cpuHadEvent || day % 4 === 0) {
      for (const tid of state.teamOrder) {
        if (tid !== state.userTeamId) {
          autoManageTeamRoster(state.teams[tid], state.players, day);
        }
      }
    }

    // Expire old trade offer & occasionally generate new CPU trade offer
    if (state.pendingTradeOffer && state.pendingTradeOffer.expiresDay <= day) {
      state.pendingTradeOffer = null;
    }
    let gotNewTradeOffer = false;
    if (!state.pendingTradeOffer && rng.chance(0.022)) {
      const offer = maybeGenerateCpuTradeOffer(state, rng);
      if (offer) {
        state.pendingTradeOffer = offer;
        gotNewTradeOffer = true;
        digestEvents.push(`${state.teams[offer.fromTeamId].shortName}からトレード打診が届いています！`);
      }
    }

    state.seasonDay += 1;
    daysAdvanced += 1;
    if (day % 5 === 0) {
      refreshWinPct();
    }

    // Check if regular season finished!
    const remainingRegular = state.schedule.some((g) => !g.played);
    if (!remainingRegular) {
      initializePostseason(state);
      stoppedReason = '全143試合のレギュラーシーズンが終了しました！';
      break;
    }

    if (options.mode === 'next_game' && userPlayedToday) {
      break;
    }
    if (userIchigunInjured && state.autoStop.onIchigunInjury) {
      stoppedReason = '1軍登録選手が負傷しました。オーダー・1軍2軍を確認してください。';
      break;
    }
    if (gotNewTradeOffer && state.autoStop.onTradeOffer) {
      stoppedReason = '他球団からトレードの打診が届きました！';
      break;
    }
  }

  // Keep state.news trimmed cleanly and keep all user results + last 250 games
  state.news = state.news.slice(0, 120);
  state.rngState = rng.getState();

  let digest: WeeklyDigest | null = null;
  if (userGamesPlayed.length > 0 || digestEvents.length > 0 || stoppedReason) {
    let wins = 0;
    let losses = 0;
    let draws = 0;
    for (const g of userGamesPlayed) {
      if (g.outcome === 'W') wins++;
      else if (g.outcome === 'L') losses++;
      else draws++;
    }

    // Top batter & pitcher during period
    let topBatter: WeeklyDigest['topBatter'] = null;
    const batEntries = Object.entries(userBatterDelta)
      .filter(([, d]) => d.ab >= 4)
      .sort((a, b) => b[1].hits * 2 + b[1].hr * 5 + b[1].rbi - (a[1].hits * 2 + a[1].hr * 5 + a[1].rbi));
    if (batEntries.length > 0) {
      const [pid, d] = batEntries[0];
      const pl: Player | undefined = state.players[pid];
      if (pl) {
        topBatter = {
          playerId: pid,
          name: pl.name,
          summary: `${d.ab}打数${d.hits}安打${d.hr > 0 ? ` ${d.hr}本` : ''}${d.rbi > 0 ? ` ${d.rbi}打点` : ''}`,
        };
      }
    }

    let topPitcher: WeeklyDigest['topPitcher'] = null;
    const pitEntries = Object.entries(userPitcherDelta)
      .filter(([, d]) => d.outs >= 3)
      .sort((a, b) => b[1].wins * 10 + b[1].saves * 7 + b[1].outs - b[1].er * 6 - (a[1].wins * 10 + a[1].saves * 7 + a[1].outs - a[1].er * 6));
    if (pitEntries.length > 0) {
      const [pid, d] = pitEntries[0];
      const pl: Player | undefined = state.players[pid];
      if (pl) {
        const ip = `${Math.floor(d.outs / 3)}${d.outs % 3 > 0 ? `.${d.outs % 3}` : ''}`;
        topPitcher = {
          playerId: pid,
          name: pl.name,
          summary: `${ip}回 自責${d.er} ${d.so}奪三振${d.wins > 0 ? ` (${d.wins}勝)` : d.saves > 0 ? ` (${d.saves}S)` : ''}`,
        };
      }
    }

    const endDay = Math.max(startDay, state.seasonDay - 1);
    digest = {
      fromDay: startDay,
      toDay: endDay,
      dateRangeLabel:
        startDay === endDay
          ? dayToDateLabel(startDay)
          : `${dayToDateLabel(startDay)} 〜 ${dayToDateLabel(endDay)}`,
      wins,
      losses,
      draws,
      games: userGamesPlayed,
      topBatter,
      topPitcher,
      events: digestEvents,
      stoppedReason,
    };
    state.lastDigest = digest;
  }

  return {
    daysAdvanced,
    gamesPlayed: totalGamesPlayed,
    digest,
    stoppedReason,
  };
}
