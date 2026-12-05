import {
  CORPORATE_TEAMS,
  FOREIGN_COUNTRIES,
  FOREIGN_FIRST_NAMES,
  FOREIGN_LAST_NAMES,
  HIGH_SCHOOLS,
  JP_GIVEN_NAMES,
  JP_SURNAMES,
  UNIVERSITIES,
} from '../data/names';
import { TEAM_TEMPLATES, type TeamTemplate } from '../data/teams';
import {
  PITCH_NAMES,
  POSITIVE_BATTER_TRAITS,
  POSITIVE_PITCHER_TRAITS,
} from '../data/traits';
import type {
  BatterRatings,
  BreakingPitch,
  DraftProspect,
  FieldPosition,
  ForeignCandidate,
  GradeRank,
  GrowthType,
  PitcherRatings,
  PitcherRole,
  PitchType,
  Player,
  PlayerPotential,
  PlayerTraits,
  Position,
  SpecialTrait,
  SubGrade,
  Team,
} from '../types';
import { autoManageTeamRoster } from './aiManager';
import { calcPlayerOverall, ratingToRank, velocityToRank } from './ratings';
import { clamp, SeededRng } from './rng';

let nextPlayerUid = 1;

export function resetGeneratorUid(start = 1): void {
  nextPlayerUid = start;
}

export function makePlayerId(prefix = 'pl'): string {
  return `${prefix}_${nextPlayerUid++}`;
}

export function createEmptyBattingStats() {
  return {
    games: 0,
    pa: 0,
    ab: 0,
    runs: 0,
    hits: 0,
    doubles: 0,
    triples: 0,
    hr: 0,
    rbi: 0,
    bb: 0,
    hbp: 0,
    so: 0,
    sb: 0,
    cs: 0,
    sac: 0,
    sf: 0,
    gidp: 0,
    errors: 0,
  };
}

export function createEmptyPitchingStats() {
  return {
    games: 0,
    gamesStarted: 0,
    wins: 0,
    losses: 0,
    holds: 0,
    saves: 0,
    outs: 0,
    hitsAllowed: 0,
    hrAllowed: 0,
    bbAllowed: 0,
    hbpAllowed: 0,
    so: 0,
    runsAllowed: 0,
    er: 0,
    pitchesThrown: 0,
    completeGames: 0,
    shutouts: 0,
  };
}

export function createEmptyFarmStats() {
  return {
    games: 0,
    ab: 0,
    hits: 0,
    hr: 0,
    rbi: 0,
    sb: 0,
    bb: 0,
    so: 0,
    outs: 0,
    er: 0,
    wins: 0,
    losses: 0,
    pSo: 0,
  };
}

export function createEmptyCareerStats() {
  return {
    seasons: 0,
    games: 0,
    ab: 0,
    hits: 0,
    hr: 0,
    rbi: 0,
    sb: 0,
    bb: 0,
    so: 0,
    pGames: 0,
    wins: 0,
    losses: 0,
    holds: 0,
    saves: 0,
    outs: 0,
    er: 0,
    pSo: 0,
    titles: [],
  };
}

function generateJapaneseName(rng: SeededRng, usedNames: Set<string>): string {
  for (let i = 0; i < 30; i++) {
    const name = `${rng.pick(JP_SURNAMES)} ${rng.pick(JP_GIVEN_NAMES)}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
  return `${rng.pick(JP_SURNAMES)} ${rng.pick(JP_GIVEN_NAMES)}`;
}

function generateForeignName(rng: SeededRng, usedNames: Set<string>): string {
  for (let i = 0; i < 30; i++) {
    const name = `${rng.pick(FOREIGN_FIRST_NAMES)}・${rng.pick(FOREIGN_LAST_NAMES)}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
  return `${rng.pick(FOREIGN_FIRST_NAMES)}・${rng.pick(FOREIGN_LAST_NAMES)}`;
}

function rollSubGrade(rng: SeededRng, tierOffset = 0): SubGrade {
  const roll = rng.normal(3.0 + tierOffset * 0.45, 1.15);
  const idx = clamp(Math.round(roll), 0, 6);
  const grades: SubGrade[] = ['G', 'F', 'E', 'D', 'C', 'B', 'A'];
  return grades[idx];
}

function generateBreakingPitches(rng: SeededRng, numPitches: number, baseSkill: number): BreakingPitch[] {
  const types: PitchType[] = ['slider', 'curve', 'fork', 'changeup', 'sinker', 'cutter', 'shuuto'];
  const chosenTypes = rng.shuffle(types).slice(0, numPitches);
  return chosenTypes.map((type, idx) => {
    const maxLv = idx === 0 ? Math.round(clamp(baseSkill / 14 + rng.range(0, 1.5), 2, 7)) : Math.round(clamp(baseSkill / 18 + rng.range(-0.5, 1.5), 1, 6));
    return {
      type,
      name: rng.pick(PITCH_NAMES[type]),
      level: clamp(maxLv, 1, 7),
    };
  });
}

function createTraits(
  rng: SeededRng,
  isPitcher: boolean,
  tier: 'star' | 'regular' | 'depth' | 'prospect',
  primaryPos: Position,
): PlayerTraits {
  const tierOff = tier === 'star' ? 1.1 : tier === 'regular' ? 0.35 : tier === 'depth' ? -0.2 : -0.4;
  const specials: SpecialTrait[] = [];

  if (isPitcher) {
    const posCount = tier === 'star' ? rng.int(2, 3) : tier === 'regular' ? rng.int(1, 2) : rng.chance(0.35) ? 1 : 0;
    const pool = rng.shuffle(POSITIVE_PITCHER_TRAITS);
    for (let i = 0; i < posCount; i++) specials.push(pool[i]);
    if (rng.chance(tier === 'star' ? 0.12 : 0.22)) {
      specials.push(rng.pick(['四球(赤)', '一発(赤)', 'スロースターター(赤)']));
    }
  } else {
    const posCount = tier === 'star' ? rng.int(2, 3) : tier === 'regular' ? rng.int(1, 2) : rng.chance(0.4) ? 1 : 0;
    const pool = rng.shuffle(POSITIVE_BATTER_TRAITS);
    for (let i = 0; i < posCount; i++) specials.push(pool[i]);
    if (rng.chance(tier === 'star' ? 0.1 : 0.22)) {
      specials.push(rng.pick(['三振(赤)', 'エラー(赤)']));
    }
  }

  return {
    chance: rollSubGrade(rng, tierOff),
    vsLeft: rollSubGrade(rng, tierOff * 0.6),
    steal: rollSubGrade(rng, 0),
    injuryRes: rollSubGrade(rng, 0.2),
    recovery: rollSubGrade(rng, 0.2),
    catcherLead: primaryPos === 'C' ? rollSubGrade(rng, tierOff * 0.9 + 0.3) : 'D',
    pinch: rollSubGrade(rng, tierOff),
    poise: rollSubGrade(rng, tierOff * 0.7),
    specials,
  };
}

function buildSubPositions(primaryPos: Position, rng: SeededRng): Partial<Record<Position, number>> {
  const subs: Partial<Record<Position, number>> = {};
  if (primaryPos === 'P' || primaryPos === 'C') return subs;
  if (primaryPos === 'SS' && rng.chance(0.75)) subs['2B'] = rng.int(75, 92);
  if (primaryPos === 'SS' && rng.chance(0.55)) subs['3B'] = rng.int(68, 86);
  if (primaryPos === '2B' && rng.chance(0.65)) subs['SS'] = rng.int(65, 84);
  if (primaryPos === '2B' && rng.chance(0.55)) subs['3B'] = rng.int(68, 85);
  if (primaryPos === '3B' && rng.chance(0.65)) subs['1B'] = rng.int(74, 92);
  if (primaryPos === '1B' && rng.chance(0.45)) subs['3B'] = rng.int(60, 78);
  if (primaryPos === '1B' && rng.chance(0.35)) subs['LF'] = rng.int(60, 76);
  if (primaryPos === 'CF') {
    subs['LF'] = rng.int(80, 94);
    subs['RF'] = rng.int(80, 94);
  }
  if (primaryPos === 'LF' && rng.chance(0.75)) subs['RF'] = rng.int(76, 92);
  if (primaryPos === 'RF' && rng.chance(0.75)) subs['LF'] = rng.int(76, 92);
  if ((primaryPos === 'LF' || primaryPos === 'RF') && rng.chance(0.38)) subs['CF'] = rng.int(64, 82);
  return subs;
}

export function generatePlayer(params: {
  rng: SeededRng;
  usedNames: Set<string>;
  teamId: string | null;
  primaryPos: Position;
  pitcherRole?: PitcherRole;
  tier: 'star' | 'regular' | 'depth' | 'prospect';
  age: number;
  isForeign?: boolean;
  styleBias?: TeamTemplate['teamStyle'];
  uniformNumber?: number;
  rosterStatus?: Player['rosterStatus'];
}): Player {
  const {
    rng,
    usedNames,
    teamId,
    primaryPos,
    pitcherRole,
    tier,
    age,
    isForeign = false,
    styleBias = 'balanced',
    uniformNumber = rng.int(1, 99),
    rosterStatus = 'nigun',
  } = params;

  const isPitcher = primaryPos === 'P';
  const name = isForeign ? generateForeignName(rng, usedNames) : generateJapaneseName(rng, usedNames);

  const tierMean =
    tier === 'star' ? 76 : tier === 'regular' ? 62 : tier === 'depth' ? 49 : 39;

  const offBoost = styleBias === 'sluggers' ? 4 : styleBias === 'pitching' ? -2 : 0;
  const pitBoost = styleBias === 'pitching' ? 4 : styleBias === 'sluggers' ? -2 : 0;
  const spdBoost = styleBias === 'speed_defense' ? 5 : 0;

  let batter: BatterRatings;
  let pitcher: PitcherRatings;

  if (isPitcher) {
    batter = {
      trajectory: 1,
      contact: rng.clampNormal(18, 5, 10, 35),
      power: rng.clampNormal(16, 6, 8, 35),
      speed: rng.clampNormal(36, 10, 15, 65),
      arm: rng.clampNormal(65, 8, 45, 88),
      fielding: rng.clampNormal(48, 8, 30, 75),
      catching: rng.clampNormal(46, 8, 28, 72),
      eye: rng.clampNormal(20, 6, 10, 38),
    };
    const role = pitcherRole ?? (rng.chance(0.45) ? 'SP' : rng.chance(0.85) ? 'RP' : 'CL');
    const velBase =
      tier === 'star'
        ? 152 + (isForeign ? 2 : 0)
        : tier === 'regular'
          ? 148 + (isForeign ? 2 : 0)
          : tier === 'depth'
            ? 144
            : 141;
    const velocity = rng.clampNormal(velBase + (role !== 'SP' ? 2 : 0) + pitBoost * 0.4, 3.2, 134, 163);
    const control = rng.clampNormal(tierMean + pitBoost + (role === 'SP' ? 2 : -1), 9, 25, 95);
    const stamina =
      role === 'SP'
        ? rng.clampNormal(tierMean + 10, 8, 46, 96)
        : rng.clampNormal(35, 7, 20, 56);
    const numPitches =
      role === 'SP' ? rng.int(3, 4) : rng.int(2, 3);
    const pitches = generateBreakingPitches(rng, numPitches, tierMean + pitBoost);
    pitcher = { velocity, control, stamina, pitches };
  } else {
    const isMiddleInf = primaryPos === 'SS' || primaryPos === '2B' || primaryPos === 'CF';
    const isCorner = primaryPos === '1B' || primaryPos === '3B' || primaryPos === 'LF' || primaryPos === 'RF';
    const isCatcher = primaryPos === 'C';

    const contact = rng.clampNormal(
      tierMean + offBoost * 0.7 + (isForeign ? 3 : 0) + (isCatcher ? -4 : 0),
      9,
      24,
      95,
    );
    const power = rng.clampNormal(
      tierMean + offBoost * 1.1 + (isCorner ? 7 : isMiddleInf ? -6 : -3) + (isForeign ? 10 : 0),
      11,
      20,
      98,
    );
    const speed = rng.clampNormal(
      (tier === 'prospect' ? 54 : 56) + spdBoost + (isMiddleInf ? 13 : isCatcher ? -14 : isCorner ? -7 : 0),
      11,
      18,
      97,
    );
    const fielding = rng.clampNormal(
      tierMean * 0.92 + spdBoost * 0.7 + (isMiddleInf || isCatcher ? 8 : isCorner ? -5 : 0),
      9,
      26,
      96,
    );
    const catching = rng.clampNormal(
      tierMean * 0.9 + spdBoost * 0.5 + (isCatcher ? 8 : 0),
      9,
      26,
      95,
    );
    const arm = rng.clampNormal(
      56 + (isCatcher || primaryPos === 'RF' || primaryPos === 'SS' || primaryPos === '3B' ? 11 : -3),
      10,
      30,
      96,
    );
    const eye = rng.clampNormal(tierMean * 0.94 + offBoost * 0.5, 9, 25, 95);
    const trajectory: 1 | 2 | 3 | 4 =
      power >= 78 ? (rng.chance(0.45) ? 4 : 3) : power >= 60 ? (rng.chance(0.45) ? 3 : 2) : rng.chance(0.7) ? 2 : 1;

    batter = { trajectory, contact, power, speed, arm, fielding, catching, eye };
    pitcher = {
      velocity: 132,
      control: 25,
      stamina: 25,
      pitches: [{ name: 'スライダー', level: 1, type: 'slider' }],
    };
  }

  const ceilingBoost = tier === 'prospect' ? rng.int(16, 36) : age <= 24 ? rng.int(8, 22) : rng.int(2, 8);
  const potential: PlayerPotential = {
    contact: clamp(batter.contact + ceilingBoost + rng.int(-3, 8), 35, 99),
    power: clamp(batter.power + ceilingBoost + rng.int(-3, 8), 35, 99),
    speed: clamp(batter.speed + Math.round(ceilingBoost * 0.6), 30, 99),
    arm: clamp(batter.arm + Math.round(ceilingBoost * 0.5), 35, 99),
    fielding: clamp(batter.fielding + ceilingBoost, 35, 99),
    catching: clamp(batter.catching + ceilingBoost, 35, 99),
    eye: clamp(batter.eye + ceilingBoost, 35, 99),
    velocity: clamp(pitcher.velocity + (tier === 'prospect' ? rng.int(4, 11) : rng.int(1, 5)), 136, 165),
    control: clamp(pitcher.control + ceilingBoost + rng.int(-2, 8), 35, 99),
    stamina: clamp(pitcher.stamina + ceilingBoost, 30, 99),
    breakingMax: clamp(Math.max(...pitcher.pitches.map((p) => p.level)) + (tier === 'prospect' ? 2 : 1), 2, 7),
  };

  const growthType: GrowthType = rng.pick(['early', 'normal', 'normal', 'late', 'super_late']);
  const traits = createTraits(rng, isPitcher, tier, primaryPos);

  const player: Player = {
    id: makePlayerId(),
    name,
    teamId,
    isForeign,
    age,
    proYears: Math.max(0, age - (isForeign ? 23 : rng.chance(0.5) ? 18 : 22)),
    serviceYears: Math.max(0, Math.min(12, age - 22 + rng.int(-1, 1))),
    rosterStatus,
    demotedUntilDay: -1,
    lastPitchedDay: -10,
    recentPitchCounts: [],
    bats: isForeign ? rng.pick(['R', 'R', 'L', 'S']) : rng.pick(['R', 'R', 'R', 'L', 'L', 'S']),
    throws: isPitcher ? (rng.chance(0.72) ? 'R' : 'L') : primaryPos === 'C' || primaryPos === '2B' || primaryPos === '3B' || primaryPos === 'SS' ? 'R' : rng.chance(0.75) ? 'R' : 'L',
    primaryPos,
    subPositions: buildSubPositions(primaryPos, rng),
    pitcherRole: isPitcher ? (pitcherRole ?? 'SP') : undefined,
    batter,
    pitcher,
    potential,
    growthType,
    condition: rng.pick([-1, 0, 0, 0, 1]),
    fatigue: 0,
    traits,
    injury: null,
    contract: {
      salary: 1000,
      yearsLeft: isForeign ? 1 : tier === 'star' && rng.chance(0.35) ? rng.int(2, 3) : 1,
      totalYears: 1,
      isMultiYear: false,
    },
    trainingFocus: 'auto',
    xp: {
      contact: 0,
      power: 0,
      speed: 0,
      fielding: 0,
      eye: 0,
      velocity: 0,
      control: 0,
      stamina: 0,
      breaking: 0,
    },
    seasonBatting: createEmptyBattingStats(),
    seasonPitching: createEmptyPitchingStats(),
    farmStats: createEmptyFarmStats(),
    career: createEmptyCareerStats(),
    awakened: false,
    history: [],
    uniformNumber,
  };

  player.contract.totalYears = player.contract.yearsLeft;
  player.contract.isMultiYear = player.contract.yearsLeft > 1;

  // Set realistic salary by tier & age
  const ovr = calcPlayerOverall(player);
  if (isForeign) {
    player.contract.salary = Math.round(clamp((ovr - 45) * 750, 4000, 35000) / 500) * 500;
  } else if (tier === 'star') {
    player.contract.salary = Math.round(clamp((ovr - 50) * 1400 + age * 250, 12000, 55000) / 500) * 500;
  } else if (tier === 'regular') {
    player.contract.salary = Math.round(clamp((ovr - 42) * 380 + player.proYears * 220, 2800, 14000) / 100) * 100;
  } else if (tier === 'depth') {
    player.contract.salary = Math.round(clamp(1000 + player.proYears * 140, 1000, 3800) / 100) * 100;
  } else {
    player.contract.salary = rng.int(6, 13) * 100;
  }

  return player;
}

export function generateInitialLeague(seed = Date.now()): {
  teams: Record<string, Team>;
  teamOrder: string[];
  players: Record<string, Player>;
  usedNames: Set<string>;
} {
  const rng = new SeededRng(seed);
  resetGeneratorUid(1);
  const usedNames = new Set<string>();
  const teams: Record<string, Team> = {};
  const teamOrder: string[] = [];
  const players: Record<string, Player> = {};

  for (const tpl of TEAM_TEMPLATES) {
    const team: Team = {
      id: tpl.id,
      name: tpl.name,
      shortName: tpl.shortName,
      code: tpl.code,
      league: tpl.league,
      color: tpl.color,
      secondaryColor: tpl.secondaryColor,
      stadium: { ...tpl.stadium },
      fanBase: tpl.fanBase,
      funds: tpl.funds,
      facilities: {
        scout: tpl.funds >= 170000 ? 3 : 2,
        training: tpl.funds >= 170000 ? 3 : 2,
        medical: 2,
        marketing: tpl.fanBase >= 80 ? 3 : 2,
      },
      lineupNoDH: [],
      lineupDH: [],
      rotation: [],
      rotationIndex: 0,
      bullpen: { closerId: null, setupIds: [], middleIds: [], longIds: [] },
      strategy: {
        pitchingHook: 'normal',
        stealAggression: tpl.teamStyle === 'speed_defense' ? 'high' : 'normal',
        buntFreq: tpl.teamStyle === 'speed_defense' ? 'high' : 'normal',
        pinchHitFreq: 'normal',
        teamPractice: 'balanced',
      },
      seasonFinance: {
        ticketRevenue: 0,
        sponsorRevenue: 0,
        merchRevenue: 0,
        prizeRevenue: 0,
        payrollExpense: 0,
        facilityMaintenance: 0,
        upgradeExpense: 0,
        signingExpense: 0,
        totalAttendance: 0,
        homeGamesPlayed: 0,
      },
      championships: 0,
      pennants: 0,
    };

    teams[team.id] = team;
    teamOrder.push(team.id);

    const usedNumbers = new Set<number>();
    const pickNum = () => {
      for (let i = 0; i < 40; i++) {
        const n = rng.int(1, 99);
        if (!usedNumbers.has(n)) {
          usedNumbers.add(n);
          return n;
        }
      }
      return rng.int(0, 99);
    };

    const addPlayer = (p: Player) => {
      players[p.id] = p;
    };

    // 25 Pitchers:
    // 2 Ace/Star SP, 4 Regular SP, 3 Depth SP, 3 Prospect SP
    // 1 Star CL, 2 Star/Reg Setup RP, 5 Regular/Depth RP, 3 Depth RP, 2 Prospect RP
    const spAges = [rng.int(26, 33), rng.int(24, 30), rng.int(23, 32), rng.int(24, 34), rng.int(22, 29), rng.int(21, 27), rng.int(22, 30), rng.int(20, 26), rng.int(19, 25), rng.int(18, 21), rng.int(18, 22), rng.int(19, 22)];
    const spTiers: ('star' | 'regular' | 'depth' | 'prospect')[] = [
      'star', 'star', 'regular', 'regular', 'regular', 'regular',
      'depth', 'depth', 'depth', 'prospect', 'prospect', 'prospect',
    ];
    for (let i = 0; i < 12; i++) {
      const isFor = i === 3 && rng.chance(0.65);
      addPlayer(
        generatePlayer({
          rng,
          usedNames,
          teamId: team.id,
          primaryPos: 'P',
          pitcherRole: 'SP',
          tier: spTiers[i],
          age: spAges[i],
          isForeign: isFor,
          styleBias: tpl.teamStyle,
          uniformNumber: pickNum(),
          rosterStatus: i < 7 ? 'ichigun' : 'nigun',
        }),
      );
    }

    const rpTiers: ('star' | 'regular' | 'depth' | 'prospect')[] = [
      'star', 'star', 'regular', 'regular', 'regular', 'regular',
      'depth', 'depth', 'depth', 'depth', 'depth', 'prospect', 'prospect',
    ];
    for (let i = 0; i < 13; i++) {
      const isFor = i === 1 && rng.chance(0.75);
      const role: PitcherRole = i === 0 ? 'CL' : 'RP';
      const age =
        rpTiers[i] === 'prospect'
          ? rng.int(18, 22)
          : rpTiers[i] === 'star'
            ? rng.int(25, 33)
            : rng.int(22, 34);
      addPlayer(
        generatePlayer({
          rng,
          usedNames,
          teamId: team.id,
          primaryPos: 'P',
          pitcherRole: role,
          tier: rpTiers[i],
          age,
          isForeign: isFor,
          styleBias: tpl.teamStyle,
          uniformNumber: pickNum(),
          rosterStatus: i < 8 ? 'ichigun' : 'nigun',
        }),
      );
    }

    // 27 Position Players (total 52/team)
    const fieldSpecs: { pos: FieldPosition; tier: 'star' | 'regular' | 'depth' | 'prospect'; isFor?: boolean; ig: boolean }[] = [
      // Starters + key backups (16 1軍)
      { pos: 'C', tier: 'regular', ig: true },
      { pos: '1B', tier: 'star', isFor: rng.chance(0.55), ig: true },
      { pos: '2B', tier: 'regular', ig: true },
      { pos: '3B', tier: 'star', ig: true },
      { pos: 'SS', tier: 'regular', ig: true },
      { pos: 'LF', tier: 'regular', isFor: rng.chance(0.45), ig: true },
      { pos: 'CF', tier: 'star', ig: true },
      { pos: 'RF', tier: 'regular', ig: true },
      { pos: 'C', tier: 'depth', ig: true },
      { pos: '1B', tier: 'regular', ig: true },
      { pos: '3B', tier: 'depth', ig: true },
      { pos: 'SS', tier: 'depth', ig: true },
      { pos: '2B', tier: 'depth', ig: true },
      { pos: 'LF', tier: 'depth', ig: true },
      { pos: 'CF', tier: 'depth', ig: true },
      { pos: 'RF', tier: 'depth', ig: true },
      // 2軍 depth + prospects (11 players)
      { pos: 'C', tier: 'depth', ig: false },
      { pos: 'C', tier: 'prospect', ig: false },
      { pos: '1B', tier: 'prospect', ig: false },
      { pos: '2B', tier: 'prospect', ig: false },
      { pos: '3B', tier: 'depth', ig: false },
      { pos: 'SS', tier: 'prospect', ig: false },
      { pos: 'LF', tier: 'prospect', ig: false },
      { pos: 'CF', tier: 'depth', ig: false },
      { pos: 'RF', tier: 'prospect', ig: false },
      { pos: '2B', tier: 'depth', ig: false },
      { pos: 'RF', tier: 'depth', ig: false },
    ];

    for (const spec of fieldSpecs) {
      const age =
        spec.tier === 'prospect'
          ? rng.int(18, 21)
          : spec.tier === 'star'
            ? rng.int(24, 32)
            : spec.tier === 'regular'
              ? rng.int(23, 33)
              : rng.int(21, 34);
      addPlayer(
        generatePlayer({
          rng,
          usedNames,
          teamId: team.id,
          primaryPos: spec.pos,
          tier: spec.tier,
          age,
          isForeign: spec.isFor ?? false,
          styleBias: tpl.teamStyle,
          uniformNumber: pickNum(),
          rosterStatus: spec.ig ? 'ichigun' : 'nigun',
        }),
      );
    }

    // Pay initial annual overhead tracking placeholder? Payroll happens in offseason / season finance
    autoManageTeamRoster(team, players, 0);
  }

  return { teams, teamOrder, players, usedNames };
}

function addScoutUncertainty(val: number, scoutLevel: number, rng: SeededRng): GradeRank {
  const spread = Math.max(2, (6 - scoutLevel) * 3.5);
  return ratingToRank(clamp(val + rng.normal(0, spread), 15, 99));
}

export function generateDraftClass(
  rng: SeededRng,
  usedNames: Set<string>,
  scoutLevel: number,
  count = 72,
): DraftProspect[] {
  const prospects: DraftProspect[] = [];
  const positions: Position[] = ['P', 'P', 'P', 'P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

  for (let i = 0; i < count; i++) {
    const pos = i < 32 ? 'P' : rng.pick(positions);
    const originRoll = rng.next();
    const origin: DraftProspect['origin'] =
      originRoll < 0.42 ? '高卒' : originRoll < 0.78 ? '大卒' : '社会人';
    const age = origin === '高卒' ? 18 : origin === '大卒' ? 22 : rng.int(23, 25);
    const schoolOrOrg =
      origin === '高卒'
        ? rng.pick(HIGH_SCHOOLS)
        : origin === '大卒'
          ? rng.pick(UNIVERSITIES)
          : rng.pick(CORPORATE_TEAMS);

    // Top 12 prospects are Round-1 caliber, 13..30 Round 2-3, rest late-round gems/depth
    const isTop = i < 12;
    const isMid = i >= 12 && i < 34;
    const tier: 'regular' | 'depth' | 'prospect' = isTop ? 'regular' : isMid ? 'depth' : 'prospect';
    const role: PitcherRole | undefined =
      pos === 'P' ? (rng.chance(0.58) ? 'SP' : 'RP') : undefined;

    const p = generatePlayer({
      rng,
      usedNames,
      teamId: null,
      primaryPos: pos,
      pitcherRole: role,
      tier,
      age,
      rosterStatus: 'nigun',
    });

    // High schoolers have lower current ratings but huge latent ceiling
    if (origin === '高卒') {
      if (pos === 'P') {
        p.pitcher.control = clamp(p.pitcher.control - 7, 22, 82);
        p.pitcher.stamina = clamp(p.pitcher.stamina - 4, 28, 86);
      } else {
        p.batter.contact = clamp(p.batter.contact - 6, 22, 82);
        p.batter.power = clamp(p.batter.power - 5, 20, 86);
      }
      const boost = rng.int(12, 24);
      p.potential.contact = clamp(p.potential.contact + boost, 55, 99);
      p.potential.power = clamp(p.potential.power + boost, 55, 99);
      p.potential.control = clamp(p.potential.control + boost, 55, 99);
      p.potential.velocity = clamp(p.potential.velocity + 4, 144, 165);
    }

    p.contract.salary = isTop ? 1500 : isMid ? 1100 : 800;

    const potAvg =
      pos === 'P'
        ? (p.potential.control + p.potential.stamina + (p.potential.velocity - 130) * 2.3) / 3
        : (p.potential.contact + p.potential.power + p.potential.fielding) / 3;
    const potentialRank: 'S' | 'A' | 'B' | 'C' =
      potAvg >= 82 ? 'S' : potAvg >= 72 ? 'A' : potAvg >= 62 ? 'B' : 'C';

    const comment =
      pos === 'P'
        ? isTop
          ? `最速${p.pitcher.velocity}km/hの本格派。即戦力〜エース候補。`
          : `伸びしろ豊かな${origin}${role === 'SP' ? '先発' : 'リリーフ'}右/左腕。`
        : isTop
          ? `${origin}No.1クラスの${pos}。走攻守に高いセンス。`
          : `将来の中軸候補として期待される${origin}野手。`;

    prospects.push({
      id: p.id,
      name: p.name,
      age,
      origin,
      schoolOrOrg,
      primaryPos: pos,
      bats: p.bats,
      throws: p.throws,
      isPitcher: pos === 'P',
      pitcherRole: p.pitcherRole,
      velocity: p.pitcher.velocity,
      pitches: p.pitcher.pitches,
      displayedGrades:
        pos === 'P'
          ? {
              contactOrControl: addScoutUncertainty(p.pitcher.control, scoutLevel, rng),
              powerOrStamina: addScoutUncertainty(p.pitcher.stamina, scoutLevel, rng),
              speedOrVel: velocityToRank(p.pitcher.velocity),
              defenseOrStuff: addScoutUncertainty(calcPlayerOverall(p), scoutLevel, rng),
              potentialRank,
            }
          : {
              contactOrControl: addScoutUncertainty(p.batter.contact, scoutLevel, rng),
              powerOrStamina: addScoutUncertainty(p.batter.power, scoutLevel, rng),
              speedOrVel: addScoutUncertainty(p.batter.speed, scoutLevel, rng),
              defenseOrStuff: addScoutUncertainty(p.batter.fielding, scoutLevel, rng),
              potentialRank,
            },
      scoutComment: comment,
      projectedRound: isTop ? 1 : isMid ? rng.int(2, 3) : rng.int(4, 5),
      truePlayer: p,
      draftedByTeamId: null,
      draftRound: null,
      draftPickOrder: null,
    });
  }

  return prospects;
}

export function generateForeignMarket(
  rng: SeededRng,
  usedNames: Set<string>,
  scoutLevel: number,
  count = 16,
): ForeignCandidate[] {
  const candidates: ForeignCandidate[] = [];
  const batterPositions: Position[] = ['1B', '3B', 'LF', 'RF'];

  for (let i = 0; i < count; i++) {
    const isPitcher = i < Math.ceil(count * 0.5);
    const pos: Position = isPitcher ? 'P' : rng.pick(batterPositions);
    const tier = rng.chance(0.32) ? 'star' : 'regular';
    const age = rng.int(25, 32);
    const p = generatePlayer({
      rng,
      usedNames,
      teamId: null,
      primaryPos: pos,
      pitcherRole: isPitcher ? (rng.chance(0.5) ? 'SP' : 'RP') : undefined,
      tier,
      age,
      isForeign: true,
      rosterStatus: 'free_agent',
    });

    const askingSalary = Math.round(clamp(p.contract.salary * rng.range(0.9, 1.25), 4000, 28000) / 500) * 500;
    p.contract.salary = askingSalary;

    const velLow = Math.max(138, p.pitcher.velocity - (6 - scoutLevel));
    const velHigh = Math.min(165, p.pitcher.velocity + (6 - scoutLevel));

    candidates.push({
      id: p.id,
      name: p.name,
      age,
      originCountry: rng.pick(FOREIGN_COUNTRIES),
      primaryPos: pos,
      isPitcher,
      askingSalary,
      displayedGrades: isPitcher
        ? {
            main1: addScoutUncertainty(p.pitcher.control, scoutLevel, rng),
            main2: addScoutUncertainty(p.pitcher.stamina, scoutLevel, rng),
            main3: addScoutUncertainty(calcPlayerOverall(p), scoutLevel, rng),
          }
        : {
            main1: addScoutUncertainty(p.batter.contact, scoutLevel, rng),
            main2: addScoutUncertainty(p.batter.power, scoutLevel, rng),
            main3: addScoutUncertainty(p.batter.fielding, scoutLevel, rng),
          },
      velocityRange: `${velLow}〜${velHigh}km/h`,
      traitsHint: p.traits.specials.slice(0, 2),
      scoutComment: isPitcher
        ? `最速${velLow}〜${velHigh}km/hのパワーピッチャー。${p.pitcherRole === 'SP' ? '先発ローテ候補' : 'セットアッパー/抑え候補'}。`
        : `長打力が魅力の大砲候補。中軸として期待大。`,
      truePlayer: p,
      signedByTeamId: null,
    });
  }

  return candidates;
}
