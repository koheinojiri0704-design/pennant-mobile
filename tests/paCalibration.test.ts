import { describe, expect, it } from 'vitest';
import { resolvePlateAppearance } from '../src/engine/paEngine';
import { calcStandingsFromResults } from '../src/engine/ratings';
import { SeededRng } from '../src/engine/rng';
import { advanceRegularSeason, createNewGame } from '../src/engine/seasonController';
import type { FieldPosition, Player } from '../src/types';

describe('Full Season & PA Probability Calibration', () => {
  it('simulates a complete 143-game 12-team season within realistic NPB benchmarks and fast runtime', () => {
    const state = createNewGame('tokyo_emp', undefined, 20260401);
    // Disable auto-stops for pure full-season benchmark
    state.autoStop = {
      onIchigunInjury: false,
      onTradeOffer: false,
      onTradeDeadline: false,
      onInterleagueStart: false,
      onSeasonEnd: false,
    };

    const t0 = performance.now();
    // Test 1 week speed first
    const weekRes = advanceRegularSeason(state, { maxDays: 7, mode: 'days' });
    const weekElapsed = performance.now() - t0;
    expect(weekRes.daysAdvanced).toBe(7);
    expect(weekElapsed).toBeLessThan(500);

    // Finish remaining season
    let guard = 0;
    while (state.phase === 'regular' && guard < 40) {
      advanceRegularSeason(state, { maxDays: 7, mode: 'days' });
      guard++;
    }
    const totalElapsed = performance.now() - t0;
    expect(totalElapsed).toBeLessThan(5000);
    expect(state.phase).toBe('cs_first');

    // Every team must have played exact 143 regular season games
    const cStandings = calcStandingsFromResults(state, state.recentResults, 'central');
    const pStandings = calcStandingsFromResults(state, state.recentResults, 'pacific');
    expect(cStandings).toHaveLength(6);
    expect(pStandings).toHaveLength(6);
    for (const s of [...cStandings, ...pStandings]) {
      expect(s.games).toBe(143);
      expect(s.wins + s.losses + s.draws).toBe(143);
    }

    // Aggregate league-wide batting & pitching totals
    const allPlayers = Object.values(state.players);
    let totPa = 0;
    let totAb = 0;
    let totHits = 0;
    let totHr = 0;
    let totBb = 0;
    let totSo = 0;
    let totErr = 0;
    let totOuts = 0;
    let totEr = 0;

    for (const p of allPlayers) {
      totPa += p.seasonBatting.pa;
      totAb += p.seasonBatting.ab;
      totHits += p.seasonBatting.hits;
      totHr += p.seasonBatting.hr;
      totBb += p.seasonBatting.bb;
      totSo += p.seasonBatting.so;
      totErr += p.seasonBatting.errors;
      totOuts += p.seasonPitching.outs;
      totEr += p.seasonPitching.er;
    }

    const leagueBa = totHits / totAb;
    const leagueEra = (totEr * 27) / totOuts;
    const hrPerTeam = totHr / 12;
    const kRate = totSo / totPa;
    const bbRate = totBb / totPa;
    const errPerTeam = totErr / 12;

    const qualifiedBatters = allPlayers.filter(
      (p) => p.primaryPos !== 'P' && p.seasonBatting.pa >= 443,
    );
    const maxBa = Math.max(
      ...qualifiedBatters.map((p) => p.seasonBatting.hits / Math.max(1, p.seasonBatting.ab)),
    );
    const maxHr = Math.max(...allPlayers.map((p) => p.seasonBatting.hr));

    console.log(
      `[Calibration] BA=${leagueBa.toFixed(3)}, ERA=${leagueEra.toFixed(2)}, HR/team=${hrPerTeam.toFixed(1)}, K%=${(kRate * 100).toFixed(1)}%, BB%=${(bbRate * 100).toFixed(1)}%, Err/team=${errPerTeam.toFixed(1)}, MaxBA=${maxBa.toFixed(3)}, MaxHR=${maxHr}, Time=${totalElapsed.toFixed(0)}ms`,
    );

    expect(leagueBa).toBeGreaterThanOrEqual(0.230);
    expect(leagueBa).toBeLessThanOrEqual(0.275);
    expect(leagueEra).toBeGreaterThanOrEqual(2.70);
    expect(leagueEra).toBeLessThanOrEqual(4.30);
    expect(hrPerTeam).toBeGreaterThanOrEqual(65);
    expect(hrPerTeam).toBeLessThanOrEqual(165);
    expect(kRate).toBeGreaterThanOrEqual(0.15);
    expect(kRate).toBeLessThanOrEqual(0.26);
    expect(bbRate).toBeGreaterThanOrEqual(0.055);
    expect(bbRate).toBeLessThanOrEqual(0.115);
    expect(maxHr).toBeGreaterThanOrEqual(20);
    expect(maxHr).toBeLessThanOrEqual(58);
    expect(maxBa).toBeGreaterThanOrEqual(0.285);
    expect(maxBa).toBeLessThanOrEqual(0.385);
  });

  it('produces distinctly better PA outcomes for elite hitters vs weak hitters and elite defense vs poor defense', () => {
    const state = createNewGame('tokyo_emp', undefined, 9999);
    const team = state.teams['tokyo_emp'];
    const roster = Object.values(state.players).filter((p) => p.teamId === team.id);
    const baseBatter = roster.find((p) => p.primaryPos === 'CF')!;
    const basePitcher = roster.find((p) => p.primaryPos === 'P')!;
    const baseCatcher = roster.find((p) => p.primaryPos === 'C')!;

    const makeBatter = (contact: number, power: number): Player => ({
      ...baseBatter,
      condition: 0,
      batter: { ...baseBatter.batter, contact, power, eye: contact, trajectory: power > 75 ? 4 : 2 },
      traits: { ...baseBatter.traits, specials: [] },
    });

    const eliteBatter = makeBatter(90, 90);
    const weakBatter = makeBatter(32, 32);

    const buildDef = (fldVal: number): Partial<Record<FieldPosition, Player>> => {
      const def: Partial<Record<FieldPosition, Player>> = {};
      const positions: FieldPosition[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
      for (const pos of positions) {
        def[pos] = {
          ...baseBatter,
          primaryPos: pos,
          condition: 0,
          batter: { ...baseBatter.batter, fielding: fldVal, catching: fldVal, arm: fldVal },
          traits: { ...baseBatter.traits, specials: [] },
        };
      }
      return def;
    };

    const avgDefense = buildDef(55);
    const eliteDefense = buildDef(92);
    const poorDefense = buildDef(25);
    const neutralPitcher: Player = {
      ...basePitcher,
      condition: 0,
      fatigue: 0,
      pitcher: { ...basePitcher.pitcher, velocity: 148, control: 56 },
      traits: { ...basePitcher.traits, specials: [] },
    };

    const rng1 = new SeededRng(42);
    const rng2 = new SeededRng(42);
    let eliteHits = 0;
    let eliteHr = 0;
    let weakHits = 0;
    let weakHr = 0;

    for (let i = 0; i < 2000; i++) {
      const r1 = resolvePlateAppearance(
        {
          batter: eliteBatter,
          pitcher: neutralPitcher,
          catcher: baseCatcher,
          defenseByPos: avgDefense,
          bases: [null, null, null],
          outs: 0,
          inning: 3,
          scoreDiff: 0,
          pitcherPitches: 20,
          pitcherRole: 'SP',
          stadium: team.stadium,
        },
        rng1,
      );
      if (['SINGLE', 'DOUBLE', 'TRIPLE', 'HR'].includes(r1.outcome)) eliteHits++;
      if (r1.outcome === 'HR') eliteHr++;

      const r2 = resolvePlateAppearance(
        {
          batter: weakBatter,
          pitcher: neutralPitcher,
          catcher: baseCatcher,
          defenseByPos: avgDefense,
          bases: [null, null, null],
          outs: 0,
          inning: 3,
          scoreDiff: 0,
          pitcherPitches: 20,
          pitcherRole: 'SP',
          stadium: team.stadium,
        },
        rng2,
      );
      if (['SINGLE', 'DOUBLE', 'TRIPLE', 'HR'].includes(r2.outcome)) weakHits++;
      if (r2.outcome === 'HR') weakHr++;
    }

    expect(eliteHits).toBeGreaterThan(weakHits * 1.6);
    expect(eliteHr).toBeGreaterThan(weakHr * 3);

    // Defense sensitivity check
    const avgBatter = makeBatter(56, 56);
    const rngD1 = new SeededRng(100);
    const rngD2 = new SeededRng(100);
    let hitsVsEliteDef = 0;
    let hitsVsPoorDef = 0;
    let errElite = 0;
    let errPoor = 0;
    for (let i = 0; i < 2500; i++) {
      const rE = resolvePlateAppearance(
        {
          batter: avgBatter,
          pitcher: neutralPitcher,
          catcher: baseCatcher,
          defenseByPos: eliteDefense,
          bases: [null, null, null],
          outs: 0,
          inning: 3,
          scoreDiff: 0,
          pitcherPitches: 20,
          pitcherRole: 'SP',
          stadium: team.stadium,
        },
        rngD1,
      );
      if (['SINGLE', 'DOUBLE', 'TRIPLE'].includes(rE.outcome)) hitsVsEliteDef++;
      if (rE.outcome === 'ERROR') errElite++;

      const rP = resolvePlateAppearance(
        {
          batter: avgBatter,
          pitcher: neutralPitcher,
          catcher: baseCatcher,
          defenseByPos: poorDefense,
          bases: [null, null, null],
          outs: 0,
          inning: 3,
          scoreDiff: 0,
          pitcherPitches: 20,
          pitcherRole: 'SP',
          stadium: team.stadium,
        },
        rngD2,
      );
      if (['SINGLE', 'DOUBLE', 'TRIPLE'].includes(rP.outcome)) hitsVsPoorDef++;
      if (rP.outcome === 'ERROR') errPoor++;
    }

    expect(hitsVsPoorDef).toBeGreaterThan(hitsVsEliteDef);
    expect(errPoor).toBeGreaterThan(errElite * 1.8);
  });
});
