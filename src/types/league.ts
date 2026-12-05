import type { BreakingPitch, GradeRank, Player, Position, SpecialTrait } from './player';
import type { LeagueId, Team } from './team';
import type { GameResult, ScheduledGame, TeamStanding } from './game';

export type SeasonPhase =
  | 'regular'
  | 'cs_first'
  | 'cs_final'
  | 'japan_series'
  | 'offseason';

export type OffseasonStep =
  | 'awards'
  | 'cuts'
  | 'draft'
  | 'contracts'
  | 'active_draft'
  | 'free_agency'
  | 'foreign_pickup'
  | 'spring_camp';

export interface PlayoffSeries {
  id: string;
  label: string;
  league: LeagueId | 'nippon';
  higherSeedTeamId: string;
  lowerSeedTeamId: string;
  higherWins: number;
  lowerWins: number;
  draws: number;
  targetWins: number; // 2 for CS First, 4 for CS Final & Japan Series
  advantageWin: boolean;
  games: GameResult[];
  winnerTeamId: string | null;
}

export interface PostseasonState {
  centralFirst: PlayoffSeries | null;
  pacificFirst: PlayoffSeries | null;
  centralFinal: PlayoffSeries | null;
  pacificFinal: PlayoffSeries | null;
  japanSeries: PlayoffSeries | null;
  japanChampionId: string | null;
}

export interface DraftProspect {
  id: string;
  name: string;
  age: number;
  origin: '高卒' | '大卒' | '社会人';
  schoolOrOrg: string;
  primaryPos: Position;
  bats: 'R' | 'L' | 'S';
  throws: 'R' | 'L';
  isPitcher: boolean;
  pitcherRole?: 'SP' | 'RP' | 'CL';
  velocity: number;
  pitches: BreakingPitch[];
  displayedGrades: {
    contactOrControl: GradeRank;
    powerOrStamina: GradeRank;
    speedOrVel: GradeRank;
    defenseOrStuff: GradeRank;
    potentialRank: 'S' | 'A' | 'B' | 'C';
  };
  scoutComment: string;
  projectedRound: number; // 1..5
  truePlayer: Player;
  draftedByTeamId: string | null;
  draftRound: number | null;
  draftPickOrder: number | null;
}

export interface ForeignCandidate {
  id: string;
  name: string;
  age: number;
  originCountry: string;
  primaryPos: Position;
  isPitcher: boolean;
  askingSalary: number; // 万円
  displayedGrades: {
    main1: GradeRank;
    main2: GradeRank;
    main3: GradeRank;
  };
  velocityRange: string;
  traitsHint: SpecialTrait[];
  scoutComment: string;
  truePlayer: Player;
  signedByTeamId: string | null;
}

export interface ContractOfferState {
  playerId: string;
  playerName: string;
  age: number;
  pos: Position;
  prevSalary: number;
  fairSalary: number;
  offerSalary: number;
  offerYears: number;
  status: 'pending' | 'accepted' | 'rejected' | 'released' | 'held_out';
  willingMin: number;
  message: string;
}

export interface FreeAgentListing {
  playerId: string;
  originTeamId: string;
  rank: 'A' | 'B' | 'C';
  askingSalary: number;
  askingYears: number;
  interestedTeamIds: string[];
  signedTeamId: string | null;
  compensationResolved: boolean;
  requiresProtectionChoice: boolean;
}

export interface PostingRequest {
  playerId: string;
  playerName: string;
  originTeamId: string;
  pos: Position;
  age: number;
  ovr: number;
  estimatedFee: number; // 万円
  mlbClubName: string;
  mlbContractLabel: string;
  type: 'posting' | 'overseas_fa';
  status: 'pending' | 'approved_mlb' | 'rejected' | 'failed_negotiation';
  message: string;
}

export interface MlbReturneeNotice {
  playerId: string;
  playerName: string;
  age: number;
  pos: Position;
  prevMlbClub: string;
  askingSalary: number;
  signedTeamId: string | null;
}

export interface ActiveDraftResult {
  releasedFromTeamId: string;
  acquiredByTeamId: string;
  playerId: string;
  playerName: string;
  pos: Position;
  age: number;
}

export interface SeasonAwardSummary {
  year: number;
  centralChampId: string;
  pacificChampId: string;
  japanSeriesChampId: string;
  centralMvpId: string;
  pacificMvpId: string;
  sawamuraId: string | null;
  centralRoyId: string | null;
  pacificRoyId: string | null;
  titles: {
    label: string;
    league: LeagueId;
    playerId: string;
    playerName: string;
    teamId: string;
    valueText: string;
  }[];
  retiredPlayerIds: string[];
}

export interface DraftState {
  prospects: DraftProspect[];
  round: number; // 1..6 (6 = done)
  r1Step: 'nominate' | 'lottery_result' | 'done';
  r1Bids: Record<string, string>; // teamId -> prospectId
  r1Log: string[];
  waiverOrder: string[]; // 12 teamIds for current round
  pickCursor: number; // 0..11
  userDoneDrafting: boolean;
  picksLog: string[];
}

export interface OffseasonState {
  step: OffseasonStep;
  awards: SeasonAwardSummary | null;
  cutsDone: boolean;
  draft: DraftState | null;
  contracts: ContractOfferState[];
  activeDraftNominations: string[]; // user's 2 nominated playerIds
  activeDraftPoolIds: string[]; // all CPU+user nominated playerIds
  activeDraftResults: ActiveDraftResult[];
  activeDraftDone: boolean;
  faListings: FreeAgentListing[];
  pendingCompensation: {
    faPlayerId: string;
    fromTeamId: string; // team that lost FA (user or CPU)
    toTeamId: string; // team that signed FA
    rank: 'A' | 'B';
    mode: 'user_lost_pick' | 'user_must_protect';
    protectedIds: string[];
  } | null;
  foreignPool: ForeignCandidate[];
  userSignedForeignIds: string[];
  postingRequests?: PostingRequest[];
  mlbReturnees?: MlbReturneeNotice[];
}

export type NewsCategory = 'game' | 'awakening' | 'injury' | 'trade' | 'record' | 'offseason';

export interface NewsItem {
  id: string;
  year: number;
  day: number;
  dateLabel: string;
  category: NewsCategory;
  headline: string;
  detail: string;
  teamId?: string;
  playerId?: string;
}

export interface TradeOffer {
  id: string;
  fromTeamId: string;
  toTeamId: string;
  givePlayerIds: string[]; // CPU gives
  receivePlayerIds: string[]; // CPU wants from user
  cashFromCpu: number; // 万円
  message: string;
  expiresDay: number;
}

export interface WeeklyDigest {
  fromDay: number;
  toDay: number;
  dateRangeLabel: string;
  wins: number;
  losses: number;
  draws: number;
  games: {
    gameId: string;
    dateLabel: string;
    opponentId: string;
    opponentShort: string;
    isHome: boolean;
    userScore: number;
    oppScore: number;
    outcome: 'W' | 'L' | 'D';
  }[];
  topBatter: { playerId: string; name: string; summary: string } | null;
  topPitcher: { playerId: string; name: string; summary: string } | null;
  events: string[];
  stoppedReason?: string;
}

export interface AutoStopSettings {
  onIchigunInjury: boolean;
  onTradeOffer: boolean;
  onTradeDeadline: boolean;
  onInterleagueStart: boolean;
  onSeasonEnd: boolean;
}

export interface HistoryRecord {
  year: number;
  centralStandings: TeamStanding[];
  pacificStandings: TeamStanding[];
  japanChampionId: string;
  centralMvpName: string;
  pacificMvpName: string;
  userRank: number;
  userWins: number;
  userLosses: number;
  userDraws: number;
}

export interface GameState {
  version: number;
  seed: number;
  rngState: number;
  year: number;
  seasonDay: number; // 0..totalDays
  totalSeasonDays: number;
  phase: SeasonPhase;
  userTeamId: string;
  teams: Record<string, Team>;
  teamOrder: string[];
  players: Record<string, Player>;
  schedule: ScheduledGame[];
  recentResults: GameResult[]; // keep compact (up to ~200 recent games + all user games)
  postseason: PostseasonState;
  offseason: OffseasonState | null;
  foreignScoutPool: ForeignCandidate[]; // mid-season foreign market
  pendingTradeOffer: TradeOffer | null;
  news: NewsItem[];
  lastDigest: WeeklyDigest | null;
  autoStop: AutoStopSettings;
  history: HistoryRecord[];
}
