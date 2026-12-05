import type { Player } from '../types';
import { calcPitcherStuff } from './ratings';
import { clamp, SeededRng } from './rng';

/**
 * Simulates daily 2軍 (farm) game statistics for non-injured nigun players.
 */
export function simulateDailyFarmGames(
  players: Record<string, Player>,
  rng: SeededRng,
): void {
  for (const p of Object.values(players)) {
    if (p.rosterStatus !== 'nigun' || p.injury) continue;

    if (p.primaryPos === 'P') {
      // Farm pitchers pitch every ~5-6 days (SP) or ~2.5 days (RP)
      const pAppear = p.pitcherRole === 'SP' ? 0.17 : 0.36;
      if (!rng.chance(pAppear)) continue;

      const stuff = calcPitcherStuff(p);
      const ctrl = p.pitcher.control;
      const outs = p.pitcherRole === 'SP' ? rng.int(12, 21) : rng.int(3, 6);
      const innings = outs / 3;
      const skillFactor = clamp((stuff * 0.55 + ctrl * 0.45 - 42) / 30, -0.5, 1.0);
      const expectedEr = clamp(innings * (0.48 - skillFactor * 0.22), 0.1, 4.5);
      const er = Math.max(0, Math.round(rng.normal(expectedEr, 0.9)));
      const so = Math.max(0, Math.round(rng.normal(innings * (0.75 + skillFactor * 0.35), 1.1)));

      p.farmStats.outs += outs;
      p.farmStats.er += er;
      p.farmStats.pSo += so;
      if (er <= 2 && outs >= 15 && rng.chance(0.45)) p.farmStats.wins++;
      else if (er >= 4 && rng.chance(0.45)) p.farmStats.losses++;
    } else {
      // Farm batters play most days (~82%)
      if (!rng.chance(0.82)) continue;
      p.farmStats.games++;
      const ab = rng.int(3, 4);
      const hitProb = clamp(0.22 + (p.batter.contact - 35) * 0.0024, 0.12, 0.40);
      const hrProb = clamp(0.01 + Math.max(0, p.batter.power - 35) * 0.0014, 0.004, 0.09);
      const bbProb = clamp(0.06 + (p.batter.eye - 40) * 0.0015, 0.03, 0.16);
      const soProb = clamp(0.22 - (p.batter.contact - 40) * 0.002, 0.08, 0.34);

      for (let a = 0; a < ab; a++) {
        if (rng.chance(bbProb)) {
          p.farmStats.bb++;
          continue;
        }
        p.farmStats.ab++;
        if (rng.chance(hrProb)) {
          p.farmStats.hits++;
          p.farmStats.hr++;
          p.farmStats.rbi += rng.int(1, 2);
        } else if (rng.chance(hitProb)) {
          p.farmStats.hits++;
          if (rng.chance(0.25)) p.farmStats.rbi++;
        } else if (rng.chance(soProb)) {
          p.farmStats.so++;
        }
      }
      if (p.batter.speed >= 60 && rng.chance(0.11)) {
        p.farmStats.sb++;
      }
    }
  }
}
