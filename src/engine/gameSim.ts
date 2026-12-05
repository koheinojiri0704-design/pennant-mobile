import type {
  BatterBoxLine,
  FieldPosition,
  GameResult,
  LineupSlot,
  PitcherBoxLine,
  Player,
  Position,
  Team,
} from '../types';
import { attemptStealPrePa, resolvePlateAppearance } from './paEngine';
import { calcPlayerOverall, posLabelJa } from './ratings';
import { clamp, SeededRng } from './rng';

interface BaseRunner {
  player: Player;
  responsiblePitcherId: string;
  reachedOnError: boolean;
}

interface HalfInningBatterState {
  player: Player;
  pos: Position | 'DH';
  ab: number;
  runs: number;
  hits: number;
  rbi: number;
  hr: number;
  bb: number;
  so: number;
  sb: number;
  isPinchHit: boolean;
}

interface PitcherAppearanceState {
  player: Player;
  roleLabel: string;
  outs: number;
  hits: number;
  runs: number;
  er: number;
  bb: number;
  so: number;
  hr: number;
  pitches: number;
  enteredScoreDiff: number; // pitching team score - batting team score when entered
  enteredInning: number;
  isStarter: boolean;
  eligibleForHold: boolean;
}

function getFieldDefenseMap(
  batters: HalfInningBatterState[],
  pitcher: Player,
): { defenseByPos: Partial<Record<FieldPosition, Player>>; catcher: Player } {
  const defenseByPos: Partial<Record<FieldPosition, Player>> = {};
  let catcher: Player | null = null;
  for (const b of batters) {
    if (b.pos !== 'DH' && b.pos !== 'P') {
      defenseByPos[b.pos] = b.player;
      if (b.pos === 'C') catcher = b.player;
    }
  }
  return {
    defenseByPos,
    catcher: catcher ?? batters[0]?.player ?? pitcher,
  };
}

function pickStartingPitcher(
  team: Team,
  players: Record<string, Player>,
  day: number,
  isPostseason: boolean,
): Player {
  const rot = team.rotation
    .map((id) => players[id])
    .filter((p): p is Player => Boolean(p && p.teamId === team.id && !p.injury && p.rosterStatus === 'ichigun'));

  if (rot.length > 0) {
    const minRest = isPostseason ? 4 : 5;
    for (let offset = 0; offset < rot.length; offset++) {
      const idx = (team.rotationIndex + offset) % rot.length;
      const cand = rot[idx];
      if (day - cand.lastPitchedDay >= minRest && cand.fatigue < 65) {
        team.rotationIndex = (idx + 1) % rot.length;
        return cand;
      }
    }
    // Fallback to least fatigued rotation pitcher
    const sorted = [...rot].sort((a, b) => a.fatigue - b.fatigue);
    team.rotationIndex = (team.rotationIndex + 1) % rot.length;
    return sorted[0];
  }

  // Emergency fallback: any healthy 1軍 or 2軍 pitcher
  const anyPitchers = Object.values(players)
    .filter((p) => p.teamId === team.id && p.primaryPos === 'P' && !p.injury && p.rosterStatus !== 'retired')
    .sort((a, b) => a.fatigue - b.fatigue || calcPlayerOverall(b) - calcPlayerOverall(a));
  return anyPitchers[0];
}

function pickReliefPitcher(
  team: Team,
  players: Record<string, Player>,
  usedPitcherIds: Set<string>,
  inning: number,
  lead: number, // pitching team score - batting team score
  isSaveSituation: boolean,
): { pitcher: Player; roleLabel: string } | null {
  const available = (ids: string[]) =>
    ids
      .map((id) => players[id])
      .filter(
        (p): p is Player =>
          Boolean(
            p &&
              p.teamId === team.id &&
              p.rosterStatus === 'ichigun' &&
              !p.injury &&
              !usedPitcherIds.has(p.id) &&
              p.fatigue < 72,
          ),
      )
      .sort((a, b) => a.fatigue - b.fatigue || calcPlayerOverall(b) - calcPlayerOverall(a));

  if (inning >= 9 && isSaveSituation && team.bullpen.closerId) {
    const cl = players[team.bullpen.closerId];
    if (
      cl &&
      cl.teamId === team.id &&
      cl.rosterStatus === 'ichigun' &&
      !cl.injury &&
      !usedPitcherIds.has(cl.id) &&
      cl.fatigue < 78
    ) {
      return { pitcher: cl, roleLabel: '抑' };
    }
  }

  if (inning >= 7 && lead >= -1 && lead <= 4) {
    const setups = available(team.bullpen.setupIds);
    if (setups.length > 0) return { pitcher: setups[0], roleLabel: '中' };
  }

  if (lead >= -2) {
    const middles = available(team.bullpen.middleIds);
    if (middles.length > 0) return { pitcher: middles[0], roleLabel: '中' };
  }

  const longs = available(team.bullpen.longIds);
  if (longs.length > 0) return { pitcher: longs[0], roleLabel: '中' };

  // Fallback to any available bullpen arm (including setup/middle/closer in extras)
  const fallbackPool = [
    ...available(team.bullpen.middleIds),
    ...available(team.bullpen.setupIds),
    ...available(team.bullpen.longIds),
  ];
  if (fallbackPool.length > 0) return { pitcher: fallbackPool[0], roleLabel: '中' };

  const anyIgPitcher = Object.values(players)
    .filter(
      (p) =>
        p.teamId === team.id &&
        p.primaryPos === 'P' &&
        p.rosterStatus === 'ichigun' &&
        !p.injury &&
        !usedPitcherIds.has(p.id),
    )
    .sort((a, b) => a.fatigue - b.fatigue)[0];
  return anyIgPitcher ? { pitcher: anyIgPitcher, roleLabel: '中' } : null;
}

function buildGameLineup(
  team: Team,
  players: Record<string, Player>,
  useDH: boolean,
  starterPitcher: Player,
): HalfInningBatterState[] {
  const rawSlots: LineupSlot[] = useDH ? team.lineupDH : team.lineupNoDH;
  const usedIds = new Set<string>();
  const lineup: HalfInningBatterState[] = [];

  for (const s of rawSlots) {
    if (!useDH && (s.position === 'P' || s.playerId === 'PITCHER_SLOT')) {
      lineup.push({
        player: starterPitcher,
        pos: 'P',
        ab: 0,
        runs: 0,
        hits: 0,
        rbi: 0,
        hr: 0,
        bb: 0,
        so: 0,
        sb: 0,
        isPinchHit: false,
      });
      usedIds.add(starterPitcher.id);
      continue;
    }
    const p = players[s.playerId];
    if (p && p.teamId === team.id && !p.injury && p.rosterStatus === 'ichigun' && !usedIds.has(p.id)) {
      lineup.push({
        player: p,
        pos: s.position,
        ab: 0,
        runs: 0,
        hits: 0,
        rbi: 0,
        hr: 0,
        bb: 0,
        so: 0,
        sb: 0,
        isPinchHit: false,
      });
      usedIds.add(p.id);
    }
  }

  // Emergency pad if lineup had gaps
  if (lineup.length < 9) {
    const bench = Object.values(players).filter(
      (p) =>
        p.teamId === team.id &&
        p.primaryPos !== 'P' &&
        !p.injury &&
        p.rosterStatus !== 'retired' &&
        !usedIds.has(p.id),
    );
    const req: (Position | 'DH')[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', useDH ? 'DH' : 'P'];
    for (const rPos of req) {
      if (lineup.some((l) => l.pos === rPos)) continue;
      if (rPos === 'P') {
        lineup.push({
          player: starterPitcher,
          pos: 'P',
          ab: 0,
          runs: 0,
          hits: 0,
          rbi: 0,
          hr: 0,
          bb: 0,
          so: 0,
          sb: 0,
          isPinchHit: false,
        });
      } else {
        const sub = bench.shift();
        if (sub) {
          lineup.push({
            player: sub,
            pos: rPos,
            ab: 0,
            runs: 0,
            hits: 0,
            rbi: 0,
            hr: 0,
            bb: 0,
            so: 0,
            sb: 0,
            isPinchHit: false,
          });
        }
      }
    }
  }

  return lineup.slice(0, 9);
}

export function simulateGame(params: {
  gameId: string;
  day: number;
  dateLabel: string;
  homeTeam: Team;
  awayTeam: Team;
  players: Record<string, Player>;
  useDH: boolean;
  isInterleague: boolean;
  stage: GameResult['stage'];
  attendance: number;
  rng: SeededRng;
  commitStats?: boolean;
}): GameResult {
  const {
    gameId,
    day,
    dateLabel,
    homeTeam,
    awayTeam,
    players,
    useDH,
    isInterleague,
    stage,
    attendance,
    rng,
    commitStats = true,
  } = params;

  const isPostseason = stage !== 'regular';
  const maxInnings = isPostseason ? 15 : 12;

  const awayStarter = pickStartingPitcher(awayTeam, players, day, isPostseason);
  const homeStarter = pickStartingPitcher(homeTeam, players, day, isPostseason);

  const awayLineup = buildGameLineup(awayTeam, players, useDH, awayStarter);
  const homeLineup = buildGameLineup(homeTeam, players, useDH, homeStarter);

  const awayBench = Object.values(players)
    .filter(
      (p) =>
        p.teamId === awayTeam.id &&
        p.primaryPos !== 'P' &&
        p.rosterStatus === 'ichigun' &&
        !p.injury &&
        !awayLineup.some((l) => l.player.id === p.id),
    )
    .sort((a, b) => b.batter.contact + b.batter.power - (a.batter.contact + a.batter.power));

  const homeBench = Object.values(players)
    .filter(
      (p) =>
        p.teamId === homeTeam.id &&
        p.primaryPos !== 'P' &&
        p.rosterStatus === 'ichigun' &&
        !p.injury &&
        !homeLineup.some((l) => l.player.id === p.id),
    )
    .sort((a, b) => b.batter.contact + b.batter.power - (a.batter.contact + a.batter.power));

  const createPitcherApp = (
    p: Player,
    roleLabel: string,
    enteredScoreDiff: number,
    enteredInning: number,
    isStarter: boolean,
  ): PitcherAppearanceState => ({
    player: p,
    roleLabel,
    outs: 0,
    hits: 0,
    runs: 0,
    er: 0,
    bb: 0,
    so: 0,
    hr: 0,
    pitches: 0,
    enteredScoreDiff,
    enteredInning,
    isStarter,
    eligibleForHold: !isStarter && roleLabel !== '抑' && enteredScoreDiff > 0 && enteredScoreDiff <= 3,
  });

  let awayCurrentPitcher = createPitcherApp(awayStarter, '先', 0, 1, true);
  let homeCurrentPitcher = createPitcherApp(homeStarter, '先', 0, 1, true);

  const awayPitcherApps: PitcherAppearanceState[] = [awayCurrentPitcher];
  const homePitcherApps: PitcherAppearanceState[] = [homeCurrentPitcher];
  const awayUsedPitchers = new Set<string>([awayStarter.id]);
  const homeUsedPitchers = new Set<string>([homeStarter.id]);

  // All batter appearances (if pinch hitters replace someone, record both in box score)
  const awayBoxBatters: HalfInningBatterState[] = [...awayLineup];
  const homeBoxBatters: HalfInningBatterState[] = [...homeLineup];

  let awayIdx = 0;
  let homeIdx = 0;
  let awayScore = 0;
  let homeScore = 0;
  let awayHits = 0;
  let homeHits = 0;
  let awayErrors = 0;
  let homeErrors = 0;
  const awayInnings: number[] = [];
  const homeInnings: number[] = [];
  const highlights: string[] = [];

  // Track pitcher-of-record for W/L decisions
  let leadOwner: 'away' | 'home' | null = null;
  let winningPitcherCandidateId: string | null = null;
  let losingPitcherCandidateId: string | null = null;

  const updateLeadTracker = (
    scoringSide: 'away' | 'home',
    prevAway: number,
    prevHome: number,
    newAway: number,
    newHome: number,
    responsiblePitcherId: string,
    activeAwayPitcherId: string,
    activeHomePitcherId: string,
  ) => {
    if (prevAway === prevHome && newAway !== newHome) {
      leadOwner = scoringSide;
      if (scoringSide === 'away') {
        winningPitcherCandidateId = activeAwayPitcherId;
        losingPitcherCandidateId = responsiblePitcherId;
      } else {
        winningPitcherCandidateId = activeHomePitcherId;
        losingPitcherCandidateId = responsiblePitcherId;
      }
    } else if (leadOwner === 'away' && newHome > newAway) {
      leadOwner = 'home';
      winningPitcherCandidateId = activeHomePitcherId;
      losingPitcherCandidateId = responsiblePitcherId;
    } else if (leadOwner === 'home' && newAway > newHome) {
      leadOwner = 'away';
      winningPitcherCandidateId = activeAwayPitcherId;
      losingPitcherCandidateId = responsiblePitcherId;
    } else if (newAway === newHome) {
      leadOwner = null;
      winningPitcherCandidateId = null;
      losingPitcherCandidateId = null;
    }
  };

  const shouldPullPitcher = (
    app: PitcherAppearanceState,
    team: Team,
    inning: number,
    lead: number,
    runnersOn: number,
  ): boolean => {
    const hookMod =
      team.strategy.pitchingHook === 'aggressive'
        ? -12
        : team.strategy.pitchingHook === 'patient'
          ? 12
          : 0;
    if (app.isStarter) {
      const pitchLimit = 84 + app.player.pitcher.stamina * 0.55 + hookMod;
      if (app.pitches >= pitchLimit) return true;
      if (inning >= 7 && lead > 0 && lead <= 3 && app.pitches >= 85 + hookMod * 0.5) return true;
      if (app.runs >= 6 && inning <= 5) return true;
      if (app.runs >= 5 && runnersOn >= 2 && inning >= 5) return true;
      return false;
    } else {
      const rpLimit = 22 + app.player.pitcher.stamina * 0.25;
      if (app.outs >= 3 && inning >= 7 && app.pitches >= 14) return true;
      if (app.pitches >= rpLimit) return true;
      if (app.runs >= 3 && runnersOn >= 2) return true;
      return false;
    }
  };

  const simulateHalfInning = (isTop: boolean, inning: number): number => {
    const batTeam = isTop ? awayTeam : homeTeam;
    const fldTeam = isTop ? homeTeam : awayTeam;
    const batLineup = isTop ? awayLineup : homeLineup;
    const fldLineup = isTop ? homeLineup : awayLineup;
    const batBench = isTop ? awayBench : homeBench;
    const batBox = isTop ? awayBoxBatters : homeBoxBatters;
    const fldPitcherApps = isTop ? homePitcherApps : awayPitcherApps;
    const fldUsedPitchers = isTop ? homeUsedPitchers : awayUsedPitchers;

    let currentFldPitcher = isTop ? homeCurrentPitcher : awayCurrentPitcher;
    let batCursor = isTop ? awayIdx : homeIdx;

    // At start of half-inning >= 7, consider scheduled bullpen change if starter finished prior inning tired or save situation
    const leadForFld = isTop ? homeScore - awayScore : awayScore - homeScore;
    if (
      (currentFldPitcher.isStarter && shouldPullPitcher(currentFldPitcher, fldTeam, inning, leadForFld, 0)) ||
      (!currentFldPitcher.isStarter && currentFldPitcher.outs >= 3) ||
      (inning === 9 && leadForFld >= 1 && leadForFld <= 3 && currentFldPitcher.roleLabel !== '抑')
    ) {
      const next = pickReliefPitcher(
        fldTeam,
        players,
        fldUsedPitchers,
        inning,
        leadForFld,
        leadForFld >= 1 && leadForFld <= 3,
      );
      if (next) {
        currentFldPitcher = createPitcherApp(next.pitcher, next.roleLabel, leadForFld, inning, false);
        fldPitcherApps.push(currentFldPitcher);
        fldUsedPitchers.add(next.pitcher.id);
        if (!useDH) {
          const pSlot = fldLineup.find((s) => s.pos === 'P');
          if (pSlot) pSlot.player = next.pitcher;
        }
      }
    }

    const { defenseByPos, catcher } = getFieldDefenseMap(fldLineup, currentFldPitcher.player);

    let outs = 0;
    let outsIfNoError = 0;
    let halfRuns = 0;
    const bases: [BaseRunner | null, BaseRunner | null, BaseRunner | null] = [null, null, null];

    const scoreRunner = (runner: BaseRunner, batterState: HalfInningBatterState, countRbi: boolean) => {
      const prevA = awayScore;
      const prevH = homeScore;
      if (isTop) awayScore++;
      else homeScore++;
      halfRuns++;

      const bRow = batBox.find((x) => x.player.id === runner.player.id);
      if (bRow) bRow.runs++;
      if (countRbi) batterState.rbi++;

      const respApp =
        fldPitcherApps.find((p) => p.player.id === runner.responsiblePitcherId) ??
        currentFldPitcher;
      respApp.runs++;
      if (!runner.reachedOnError && outsIfNoError < 3) {
        respApp.er++;
      }

      if (commitStats) {
        runner.player.seasonBatting.runs++;
        if (countRbi) batterState.player.seasonBatting.rbi++;
        respApp.player.seasonPitching.runsAllowed++;
        if (!runner.reachedOnError && outsIfNoError < 3) {
          respApp.player.seasonPitching.er++;
        }
      }

      updateLeadTracker(
        isTop ? 'away' : 'home',
        prevA,
        prevH,
        awayScore,
        homeScore,
        respApp.player.id,
        awayCurrentPitcher.player.id,
        homeCurrentPitcher.player.id,
      );
    };

    let safetyPAs = 0;
    while (outs < 3 && safetyPAs < 24) {
      safetyPAs++;

      // Check walk-off in bottom of 9th+
      if (!isTop && inning >= 9 && homeScore > awayScore) {
        break;
      }

      const currentFldLead = isTop ? homeScore - awayScore : awayScore - homeScore;
      const runnersCount = (bases[0] ? 1 : 0) + (bases[1] ? 1 : 0) + (bases[2] ? 1 : 0);

      // Mid-inning pitching change if gassed
      if (
        (currentFldPitcher.isStarter &&
          shouldPullPitcher(currentFldPitcher, fldTeam, inning, currentFldLead, runnersCount)) ||
        (!currentFldPitcher.isStarter &&
          currentFldPitcher.pitches >= 26 + currentFldPitcher.player.pitcher.stamina * 0.2)
      ) {
        const next = pickReliefPitcher(
          fldTeam,
          players,
          fldUsedPitchers,
          inning,
          currentFldLead,
          inning >= 9 && currentFldLead >= 1 && currentFldLead <= 3,
        );
        if (next) {
          currentFldPitcher = createPitcherApp(next.pitcher, next.roleLabel, currentFldLead, inning, false);
          fldPitcherApps.push(currentFldPitcher);
          fldUsedPitchers.add(next.pitcher.id);
          if (!useDH) {
            const pSlot = fldLineup.find((s) => s.pos === 'P');
            if (pSlot) pSlot.player = next.pitcher;
          }
        }
      }

      let slot = batLineup[batCursor % 9];

      // Pinch-hit logic in non-DH games for pitcher in late close innings
      if (
        !useDH &&
        slot.pos === 'P' &&
        inning >= 6 &&
        batBench.length > 0 &&
        Math.abs(awayScore - homeScore) <= 4
      ) {
        const phProb =
          batTeam.strategy.pinchHitFreq === 'high'
            ? 0.9
            : batTeam.strategy.pinchHitFreq === 'low'
              ? 0.45
              : 0.72;
        if (inning >= 7 || rng.chance(phProb)) {
          const ph = batBench.shift()!;
          const phState: HalfInningBatterState = {
            player: ph,
            pos: 'P',
            ab: 0,
            runs: 0,
            hits: 0,
            rbi: 0,
            hr: 0,
            bb: 0,
            so: 0,
            sb: 0,
            isPinchHit: true,
          };
          batLineup[batCursor % 9] = phState;
          batBox.push(phState);
          slot = phState;
          // Force pitching team to bring in reliever next half inning if pitcher was PH'd
          if (isTop) {
            // Away pitcher PH'd -> next half inning away needs reliever
            awayCurrentPitcher.pitches += 200; // trigger pull at top of next inning
          } else {
            homeCurrentPitcher.pitches += 200;
          }
        }
      }

      // Pre-PA Stolen Base attempt (on 1B -> 2B)
      if (bases[0] && !bases[1] && outs < 2) {
        const sbTry = attemptStealPrePa(
          bases[0].player,
          catcher,
          currentFldPitcher.player,
          batTeam.strategy.stealAggression,
          outs,
          false,
          isTop ? awayScore - homeScore : homeScore - awayScore,
          rng,
        );
        if (sbTry.attempted) {
          const runnerRow = batBox.find((x) => x.player.id === bases[0]!.player.id);
          if (sbTry.success) {
            bases[1] = bases[0];
            bases[0] = null;
            if (runnerRow) runnerRow.sb++;
            if (commitStats) bases[1]!.player.seasonBatting.sb++;
          } else {
            if (commitStats) bases[0]!.player.seasonBatting.cs++;
            bases[0] = null;
            outs++;
            outsIfNoError++;
            currentFldPitcher.outs++;
            if (commitStats) currentFldPitcher.player.seasonPitching.outs++;
            if (outs >= 3) break;
          }
        }
      }

      const res = resolvePlateAppearance(
        {
          batter: slot.player,
          pitcher: currentFldPitcher.player,
          catcher,
          defenseByPos,
          bases: [bases[0]?.player ?? null, bases[1]?.player ?? null, bases[2]?.player ?? null],
          outs,
          inning,
          scoreDiff: isTop ? awayScore - homeScore : homeScore - awayScore,
          pitcherPitches: currentFldPitcher.pitches,
          pitcherRole: currentFldPitcher.isStarter
            ? 'SP'
            : currentFldPitcher.roleLabel === '抑'
              ? 'CL'
              : 'RP',
          stadium: homeTeam.stadium,
          isPinchHit: slot.isPinchHit,
          batterHitsToday: slot.hits,
          buntFreq: batTeam.strategy.buntFreq,
        },
        rng,
      );

      slot.isPinchHit = false;
      currentFldPitcher.pitches += res.pitches;
      if (commitStats) {
        currentFldPitcher.player.seasonPitching.pitchesThrown += res.pitches;
        slot.player.seasonBatting.pa++;
      }

      switch (res.outcome) {
        case 'SO': {
          slot.ab++;
          slot.so++;
          currentFldPitcher.so++;
          currentFldPitcher.outs++;
          outs++;
          outsIfNoError++;
          if (commitStats) {
            slot.player.seasonBatting.ab++;
            slot.player.seasonBatting.so++;
            currentFldPitcher.player.seasonPitching.so++;
            currentFldPitcher.player.seasonPitching.outs++;
          }
          break;
        }
        case 'BB':
        case 'HBP': {
          slot.bb++;
          currentFldPitcher.bb++;
          if (commitStats) {
            if (res.outcome === 'BB') {
              slot.player.seasonBatting.bb++;
              currentFldPitcher.player.seasonPitching.bbAllowed++;
            } else {
              slot.player.seasonBatting.hbp++;
              currentFldPitcher.player.seasonPitching.hbpAllowed++;
            }
          }
          const newRunner: BaseRunner = {
            player: slot.player,
            responsiblePitcherId: currentFldPitcher.player.id,
            reachedOnError: false,
          };
          if (bases[0] && bases[1] && bases[2]) {
            scoreRunner(bases[2], slot, true);
            bases[2] = bases[1];
            bases[1] = bases[0];
            bases[0] = newRunner;
          } else if (bases[0] && bases[1]) {
            bases[2] = bases[1];
            bases[1] = bases[0];
            bases[0] = newRunner;
          } else if (bases[0]) {
            bases[1] = bases[0];
            bases[0] = newRunner;
          } else {
            bases[0] = newRunner;
          }
          break;
        }
        case 'HR': {
          slot.ab++;
          slot.hits++;
          slot.hr++;
          if (isTop) awayHits++;
          else homeHits++;
          currentFldPitcher.hits++;
          currentFldPitcher.hr++;
          if (commitStats) {
            slot.player.seasonBatting.ab++;
            slot.player.seasonBatting.hits++;
            slot.player.seasonBatting.hr++;
            currentFldPitcher.player.seasonPitching.hitsAllowed++;
            currentFldPitcher.player.seasonPitching.hrAllowed++;
          }
          const rbiBase = (bases[0] ? 1 : 0) + (bases[1] ? 1 : 0) + (bases[2] ? 1 : 0);
          if (bases[2]) scoreRunner(bases[2], slot, true);
          if (bases[1]) scoreRunner(bases[1], slot, true);
          if (bases[0]) scoreRunner(bases[0], slot, true);
          scoreRunner(
            {
              player: slot.player,
              responsiblePitcherId: currentFldPitcher.player.id,
              reachedOnError: false,
            },
            slot,
            true,
          );
          bases[0] = null;
          bases[1] = null;
          bases[2] = null;
          if (highlights.length < 6) {
            const label = rbiBase === 3 ? '満塁ホームラン' : rbiBase > 0 ? `${rbiBase + 1}ランHR` : 'ソロHR';
            highlights.push(`${inning}回${isTop ? '表' : '裏'} ${slot.player.name} ${label}`);
          }
          break;
        }
        case 'TRIPLE': {
          slot.ab++;
          slot.hits++;
          if (isTop) awayHits++;
          else homeHits++;
          currentFldPitcher.hits++;
          if (commitStats) {
            slot.player.seasonBatting.ab++;
            slot.player.seasonBatting.hits++;
            slot.player.seasonBatting.triples++;
            currentFldPitcher.player.seasonPitching.hitsAllowed++;
          }
          if (bases[2]) scoreRunner(bases[2], slot, true);
          if (bases[1]) scoreRunner(bases[1], slot, true);
          if (bases[0]) scoreRunner(bases[0], slot, true);
          bases[0] = null;
          bases[1] = null;
          bases[2] = {
            player: slot.player,
            responsiblePitcherId: currentFldPitcher.player.id,
            reachedOnError: false,
          };
          break;
        }
        case 'DOUBLE': {
          slot.ab++;
          slot.hits++;
          if (isTop) awayHits++;
          else homeHits++;
          currentFldPitcher.hits++;
          if (commitStats) {
            slot.player.seasonBatting.ab++;
            slot.player.seasonBatting.hits++;
            slot.player.seasonBatting.doubles++;
            currentFldPitcher.player.seasonPitching.hitsAllowed++;
          }
          if (bases[2]) scoreRunner(bases[2], slot, true);
          if (bases[1]) scoreRunner(bases[1], slot, true);
          const r1Scores =
            bases[0] !== null &&
            rng.chance(clamp(0.38 + (bases[0].player.batter.speed - 55) * 0.008 - (res.outfieldArmStrong ? 0.14 : 0), 0.15, 0.72));
          if (bases[0]) {
            if (r1Scores) {
              scoreRunner(bases[0], slot, true);
              bases[2] = null;
            } else {
              bases[2] = bases[0];
            }
          } else {
            bases[2] = null;
          }
          bases[0] = null;
          bases[1] = {
            player: slot.player,
            responsiblePitcherId: currentFldPitcher.player.id,
            reachedOnError: false,
          };
          break;
        }
        case 'SINGLE': {
          slot.ab++;
          slot.hits++;
          if (isTop) awayHits++;
          else homeHits++;
          currentFldPitcher.hits++;
          if (commitStats) {
            slot.player.seasonBatting.ab++;
            slot.player.seasonBatting.hits++;
            currentFldPitcher.player.seasonPitching.hitsAllowed++;
          }
          if (bases[2]) scoreRunner(bases[2], slot, true);
          bases[2] = null;
          if (bases[1]) {
            const r2Scores = rng.chance(
              clamp(0.55 + (bases[1].player.batter.speed - 55) * 0.007 - (res.outfieldArmStrong ? 0.14 : 0), 0.25, 0.85),
            );
            if (r2Scores) {
              scoreRunner(bases[1], slot, true);
            } else {
              bases[2] = bases[1];
            }
            bases[1] = null;
          }
          if (bases[0]) {
            if (!bases[2] && rng.chance(clamp(0.28 + (bases[0].player.batter.speed - 60) * 0.007, 0.1, 0.55))) {
              bases[2] = bases[0];
            } else {
              bases[1] = bases[0];
            }
          }
          bases[0] = {
            player: slot.player,
            responsiblePitcherId: currentFldPitcher.player.id,
            reachedOnError: false,
          };
          break;
        }
        case 'ERROR': {
          slot.ab++;
          if (isTop) homeErrors++;
          else awayErrors++;
          outsIfNoError++;
          if (commitStats) {
            slot.player.seasonBatting.ab++;
            if (res.fielderId && players[res.fielderId]) {
              players[res.fielderId].seasonBatting.errors++;
            }
          }
          if (bases[2]) scoreRunner(bases[2], slot, false);
          bases[2] = bases[1];
          bases[1] = bases[0];
          bases[0] = {
            player: slot.player,
            responsiblePitcherId: currentFldPitcher.player.id,
            reachedOnError: true,
          };
          break;
        }
        case 'SAC_BUNT': {
          if (commitStats) slot.player.seasonBatting.sac++;
          outs++;
          outsIfNoError++;
          currentFldPitcher.outs++;
          if (commitStats) currentFldPitcher.player.seasonPitching.outs++;
          if (bases[2] && outs < 3) {
            scoreRunner(bases[2], slot, true);
            bases[2] = null;
          }
          if (bases[1]) {
            bases[2] = bases[1];
            bases[1] = null;
          }
          if (bases[0]) {
            bases[1] = bases[0];
            bases[0] = null;
          }
          break;
        }
        case 'SAC_FLY': {
          if (commitStats) slot.player.seasonBatting.sf++;
          outs++;
          outsIfNoError++;
          currentFldPitcher.outs++;
          if (commitStats) currentFldPitcher.player.seasonPitching.outs++;
          if (bases[2] && outs < 3) {
            scoreRunner(bases[2], slot, true);
            bases[2] = null;
          }
          break;
        }
        case 'GIDP': {
          slot.ab++;
          if (commitStats) {
            slot.player.seasonBatting.ab++;
            slot.player.seasonBatting.gidp++;
          }
          outs += 2;
          outsIfNoError += 2;
          const creditedOuts = outs > 3 ? 1 : 2;
          currentFldPitcher.outs += creditedOuts;
          if (commitStats) currentFldPitcher.player.seasonPitching.outs += creditedOuts;
          bases[0] = null;
          if (outs < 3) {
            if (bases[2]) {
              scoreRunner(bases[2], slot, false);
              bases[2] = null;
            }
            if (bases[1]) {
              bases[2] = bases[1];
              bases[1] = null;
            }
          }
          break;
        }
        case 'OUT': {
          slot.ab++;
          if (commitStats) slot.player.seasonBatting.ab++;
          outs++;
          outsIfNoError++;
          currentFldPitcher.outs++;
          if (commitStats) currentFldPitcher.player.seasonPitching.outs++;
          break;
        }
      }

      batCursor++;
    }

    if (isTop) {
      awayIdx = batCursor;
      homeCurrentPitcher = currentFldPitcher;
    } else {
      homeIdx = batCursor;
      awayCurrentPitcher = currentFldPitcher;
    }

    return halfRuns;
  };

  for (let inning = 1; inning <= maxInnings; inning++) {
    const topRuns = simulateHalfInning(true, inning);
    awayInnings.push(topRuns);

    if (inning >= 9 && homeScore > awayScore) {
      // Bottom 9+ not needed
      break;
    }

    const botRuns = simulateHalfInning(false, inning);
    homeInnings.push(botRuns);

    if (inning >= 9 && homeScore !== awayScore) {
      break;
    }
  }

  // Decide W, L, H, S
  let winningPitcherId: string | null = null;
  let losingPitcherId: string | null = null;
  let savePitcherId: string | null = null;

  if (awayScore !== homeScore) {
    const winnerApps = awayScore > homeScore ? awayPitcherApps : homePitcherApps;
    const loserApps = awayScore > homeScore ? homePitcherApps : awayPitcherApps;

    // NPB/MLB rule: starter must pitch >= 5 IP (15 outs) to get W
    let winApp = winnerApps.find((a) => a.player.id === winningPitcherCandidateId);
    if (!winApp || (winApp.isStarter && winApp.outs < 15)) {
      winApp =
        winnerApps.find((a) => !a.isStarter && a.outs >= 3) ??
        winnerApps[winnerApps.length - 1];
    }
    if (winApp) {
      winningPitcherId = winApp.player.id;
      const app = winnerApps.find((a) => a.player.id === winningPitcherId);
      if (app && commitStats) app.player.seasonPitching.wins++;
    }

    const loseApp =
      loserApps.find((a) => a.player.id === losingPitcherCandidateId) ?? loserApps[0];
    if (loseApp) {
      losingPitcherId = loseApp.player.id;
      if (commitStats) loseApp.player.seasonPitching.losses++;
    }

    // Save: last pitcher on winning team if not W, pitched >= 1 out, entered with lead <= 3 or finished 3 IP
    const lastWinner = winnerApps[winnerApps.length - 1];
    const winDiff = Math.abs(awayScore - homeScore);
    if (
      lastWinner &&
      lastWinner.player.id !== winningPitcherId &&
      lastWinner.outs >= 1 &&
      ((lastWinner.enteredScoreDiff >= 1 && lastWinner.enteredScoreDiff <= 3 && winDiff <= 3) ||
        lastWinner.outs >= 9)
    ) {
      savePitcherId = lastWinner.player.id;
      if (commitStats) lastWinner.player.seasonPitching.saves++;
    }

    // Holds for setup/middle relievers
    for (const app of winnerApps) {
      if (
        app.player.id !== winningPitcherId &&
        app.player.id !== savePitcherId &&
        app.eligibleForHold &&
        app.outs >= 1
      ) {
        if (commitStats) app.player.seasonPitching.holds++;
      }
    }
  }

  // Commit games played, complete games, shutouts, fatigue & lastPitchedDay
  if (commitStats) {
    const seenBatters = new Set<string>();
    for (const b of [...awayBoxBatters, ...homeBoxBatters]) {
      if (!seenBatters.has(b.player.id)) {
        seenBatters.add(b.player.id);
        b.player.seasonBatting.games++;
        b.player.fatigue = clamp(b.player.fatigue + rng.range(3, 6), 0, 100);
      }
    }

    const recordPitcherAppearance = (apps: PitcherAppearanceState[], oppScore: number) => {
      for (const app of apps) {
        app.player.seasonPitching.games++;
        if (app.isStarter) app.player.seasonPitching.gamesStarted++;
        app.player.lastPitchedDay = day;
        app.player.recentPitchCounts = [...app.player.recentPitchCounts.slice(-4), app.pitches];
        const fatGain = app.isStarter
          ? clamp(app.pitches * 0.56, 20, 78)
          : clamp(app.pitches * 0.88 + 10, 14, 58);
        app.player.fatigue = clamp(Math.round(app.player.fatigue + fatGain), 0, 100);
      }
      if (apps.length === 1 && apps[0].outs >= 27) {
        apps[0].player.seasonPitching.completeGames++;
        if (oppScore === 0) apps[0].player.seasonPitching.shutouts++;
      }
    };

    recordPitcherAppearance(awayPitcherApps, homeScore);
    recordPitcherAppearance(homePitcherApps, awayScore);
  }

  const toBatterBox = (rows: HalfInningBatterState[]): BatterBoxLine[] =>
    rows.map((r, i) => ({
      playerId: r.player.id,
      playerName: r.player.name,
      pos: posLabelJa(r.pos),
      order: Math.min(9, i + 1),
      ab: r.ab,
      runs: r.runs,
      hits: r.hits,
      rbi: r.rbi,
      hr: r.hr,
      bb: r.bb,
      so: r.so,
      sb: r.sb,
    }));

  const toPitcherBox = (apps: PitcherAppearanceState[]): PitcherBoxLine[] =>
    apps.map((a) => ({
      playerId: a.player.id,
      playerName: a.player.name,
      roleLabel: a.roleLabel,
      outs: a.outs,
      hits: a.hits,
      runs: a.runs,
      er: a.er,
      bb: a.bb,
      so: a.so,
      hr: a.hr,
      pitches: a.pitches,
      decision:
        a.player.id === winningPitcherId
          ? 'W'
          : a.player.id === losingPitcherId
            ? 'L'
            : a.player.id === savePitcherId
              ? 'S'
              : undefined,
    }));

  return {
    id: gameId,
    day,
    dateLabel,
    homeTeamId: homeTeam.id,
    awayTeamId: awayTeam.id,
    homeScore,
    awayScore,
    homeHits,
    awayHits,
    homeErrors,
    awayErrors,
    awayInnings,
    homeInnings,
    useDH,
    isInterleague,
    stage,
    winningPitcherId,
    losingPitcherId,
    savePitcherId,
    attendance,
    awayBatters: toBatterBox(awayBoxBatters),
    homeBatters: toBatterBox(homeBoxBatters),
    awayPitchers: toPitcherBox(awayPitcherApps),
    homePitchers: toPitcherBox(homePitcherApps),
    highlights,
  };
}
