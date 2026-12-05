import type { ScheduledGame, Team } from '../types';
import { SeededRng } from './rng';

const MONTH_DAYS: { month: number; days: number }[] = [
  { month: 3, days: 31 },
  { month: 4, days: 30 },
  { month: 5, days: 31 },
  { month: 6, days: 30 },
  { month: 7, days: 31 },
  { month: 8, days: 31 },
  { month: 9, days: 30 },
  { month: 10, days: 31 },
];

const WEEKDAYS = ['金', '土', '日', '月', '火', '水', '木']; // Day 0 = 3/28 (金)

export function dayToDateLabel(day: number): string {
  // Day 0 = March 28
  let mIdx = 0;
  let dayOfMonth = 28 + day;
  while (mIdx < MONTH_DAYS.length - 1 && dayOfMonth > MONTH_DAYS[mIdx].days) {
    dayOfMonth -= MONTH_DAYS[mIdx].days;
    mIdx++;
  }
  const month = MONTH_DAYS[mIdx].month;
  const weekday = WEEKDAYS[day % 7];
  return `${month}/${dayOfMonth} (${weekday})`;
}

export function isWeekendDay(day: number): boolean {
  const wd = day % 7; // 0=金, 1=土, 2=日
  return wd === 1 || wd === 2;
}

interface SeriesBlock {
  homeTeamId: string;
  awayTeamId: string;
  games: number;
  isInterleague: boolean;
}

function roundRobinPairings(teamIds: string[]): [string, string][][] {
  // Circle method for 6 teams => 5 rounds of 3 pairings
  const n = teamIds.length;
  const arr = [...teamIds];
  const rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      pairs.push([arr[i], arr[n - 1 - i]]);
    }
    rounds.push(pairs);
    // Rotate except index 0
    const last = arr.pop()!;
    arr.splice(1, 0, last);
  }
  return rounds;
}

/**
 * Generates an exact 143-game-per-team NPB regular season schedule:
 * - 125 intra-league games per team (25 vs each of 5 division rivals: eight 3-game series + one 1-game series)
 * - 18 interleague games per team in June (six 3-game series vs all 6 opposing-league teams: 3 home, 3 away)
 * - Mondays mostly off, 3-day All-Star break mid-July.
 */
export function generateSeasonSchedule(
  teams: Record<string, Team>,
  teamOrder: string[],
  rng: SeededRng,
): { schedule: ScheduledGame[]; totalDays: number } {
  const central = rng.shuffle(teamOrder.filter((id) => teams[id].league === 'central'));
  const pacific = rng.shuffle(teamOrder.filter((id) => teams[id].league === 'pacific'));

  const baseRR_C = roundRobinPairings(central); // 5 rounds
  const baseRR_P = roundRobinPairings(pacific); // 5 rounds

  // Build 40 intra-league 3-game series rounds (each matchup 8 times = 24 games; 4 home, 4 away)
  // Plus 5 extra 1-game rounds (total 25 games per pair)
  const buildLeagueRounds = (baseRR: [string, string][][]): SeriesBlock[][] => {
    const rounds: SeriesBlock[][] = [];
    for (let cycle = 0; cycle < 8; cycle++) {
      for (let r = 0; r < 5; r++) {
        const roundSeries: SeriesBlock[] = baseRR[r].map(([a, b], idx) => {
          const flip = (cycle + r + idx) % 2 === 1;
          return {
            homeTeamId: flip ? b : a,
            awayTeamId: flip ? a : b,
            games: 3,
            isInterleague: false,
          };
        });
        rounds.push(roundSeries);
      }
    }
    return rounds; // 40 rounds of 3-game series
  };

  const intraC = buildLeagueRounds(baseRR_C);
  const intraP = buildLeagueRounds(baseRR_P);

  // Build 1 extra 1-game round for each of the 5 RR pairings (5 extra game days => 25 games per rival!)
  const extra1GameC: SeriesBlock[][] = baseRR_C.map((pairs, r) =>
    pairs.map(([a, b], idx) => ({
      homeTeamId: (r + idx) % 2 === 0 ? a : b,
      awayTeamId: (r + idx) % 2 === 0 ? b : a,
      games: 1,
      isInterleague: false,
    })),
  );
  const extra1GameP: SeriesBlock[][] = baseRR_P.map((pairs, r) =>
    pairs.map(([a, b], idx) => ({
      homeTeamId: (r + idx) % 2 === 1 ? a : b,
      awayTeamId: (r + idx) % 2 === 1 ? b : a,
      games: 1,
      isInterleague: false,
    })),
  );

  // Build 6 interleague 3-game series rounds (3 home, 3 away for every team)
  const interleagueRounds: SeriesBlock[][] = [];
  for (let shift = 0; shift < 6; shift++) {
    const roundSeries: SeriesBlock[] = [];
    for (let i = 0; i < 6; i++) {
      const cTeam = central[i];
      const pTeam = pacific[(i + shift) % 6];
      const cIsHome = (i + shift) % 2 === 0;
      roundSeries.push({
        homeTeamId: cIsHome ? cTeam : pTeam,
        awayTeamId: cIsHome ? pTeam : cTeam,
        games: 3,
        isInterleague: true,
      });
    }
    interleagueRounds.push(roundSeries);
  }

  // Assemble chronological game-day cards
  // Each slot is a list of Matchups played on that calendar day.
  // Regular cadence: 3-game Fri-Sun, off Mon, 3-game Tue-Thu, off Mon...
  // Interleague happens around rounds 17..22 (early-mid June).
  const schedule: ScheduledGame[] = [];
  let gameCounter = 1;
  let day = 0; // 0 = 3/28 (Fri)

  const addDayGames = (calDay: number, pairs: { home: string; away: string; inter: boolean }[]) => {
    const dateLabel = dayToDateLabel(calDay);
    for (const p of pairs) {
      const homeTeam = teams[p.home];
      const useDH = homeTeam.league === 'pacific';
      schedule.push({
        id: `g_${gameCounter++}`,
        day: calDay,
        dateLabel,
        homeTeamId: p.home,
        awayTeamId: p.away,
        isInterleague: p.inter,
        useDH,
        played: false,
      });
    }
  };

  // Timeline:
  // Weeks 1..9 (18 3-game blocks): intra-league indices 0..17
  // Weeks 10..12 (6 3-game blocks): interleague indices 0..5 (June)
  // Weeks 13..16 (7 3-game blocks): intra-league indices 18..24
  // All-Star break: 4 off-days around mid-July
  // Weeks 17..24 (15 3-game blocks): intra-league indices 25..39
  // Plus 5 single-game makeup days at end of season (early October)

  const allSeriesSlots: { c: SeriesBlock[]; p?: SeriesBlock[] }[] = [];
  for (let i = 0; i < 18; i++) {
    allSeriesSlots.push({ c: intraC[i], p: intraP[i] });
  }
  for (let i = 0; i < 6; i++) {
    allSeriesSlots.push({ c: interleagueRounds[i] });
  }
  for (let i = 18; i < 40; i++) {
    allSeriesSlots.push({ c: intraC[i], p: intraP[i] });
  }

  let seriesIdx = 0;
  let placedAllStar = false;

  while (seriesIdx < allSeriesSlots.length) {
    const wd = day % 7; // 0:Fri, 1:Sat, 2:Sun, 3:Mon, 4:Tue, 5:Wed, 6:Thu
    if (wd === 3) {
      // Monday off
      day++;
      continue;
    }

    // Place All-Star break right after round 30 (mid-July, around day ~112) on a Tue-Thu block
    if (!placedAllStar && seriesIdx === 30 && wd === 4) {
      placedAllStar = true;
      day += 4; // Tue-Fri off (next playable is Sat? Wait: Fri=0, Sat=1, Sun=2; let's skip 3 days Tue-Thu and start Fri)
      continue;
    }

    if (wd === 0 || wd === 4) {
      const slot = allSeriesSlots[seriesIdx++];
      const blocks = slot.p ? [...slot.c, ...slot.p] : slot.c;
      for (let g = 0; g < 3; g++) {
        const calDay = day + g;
        addDayGames(
          calDay,
          blocks.map((b) => ({
            home: b.homeTeamId,
            away: b.awayTeamId,
            inter: b.isInterleague,
          })),
        );
      }
      day += 3;
    } else {
      day++;
    }
  }

  // Place the 5 single-game rounds (to reach exact 143 games)
  for (let r = 0; r < 5; r++) {
    if (day % 7 === 3) day++; // skip Monday
    const blocks = [...extra1GameC[r], ...extra1GameP[r]];
    addDayGames(
      day,
      blocks.map((b) => ({
        home: b.homeTeamId,
        away: b.awayTeamId,
        inter: false,
      })),
    );
    day++;
  }

  return { schedule, totalDays: day };
}
