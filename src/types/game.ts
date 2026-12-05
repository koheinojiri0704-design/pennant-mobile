import type { LeagueId } from './team';

export interface ScheduledGame {
  id: string;
  day: number; // 0-indexed day of regular season
  dateLabel: string; // e.g. "3/28 (金)"
  homeTeamId: string;
  awayTeamId: string;
  isInterleague: boolean;
  useDH: boolean;
  played: boolean;
  resultId?: string;
}

export interface BatterBoxLine {
  playerId: string;
  playerName: string;
  pos: string;
  order: number;
  ab: number;
  runs: number;
  hits: number;
  rbi: number;
  hr: number;
  bb: number;
  so: number;
  sb: number;
}

export interface PitcherBoxLine {
  playerId: string;
  playerName: string;
  roleLabel: string; // 先/中/抑
  outs: number;
  hits: number;
  runs: number;
  er: number;
  bb: number;
  so: number;
  hr: number;
  pitches: number;
  decision?: 'W' | 'L' | 'H' | 'S';
}

export interface GameResult {
  id: string;
  day: number;
  dateLabel: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
  homeHits: number;
  awayHits: number;
  homeErrors: number;
  awayErrors: number;
  awayInnings: number[];
  homeInnings: number[];
  useDH: boolean;
  isInterleague: boolean;
  stage: 'regular' | 'cs_first' | 'cs_final' | 'japan_series';
  winningPitcherId: string | null;
  losingPitcherId: string | null;
  savePitcherId: string | null;
  attendance: number;
  awayBatters: BatterBoxLine[];
  homeBatters: BatterBoxLine[];
  awayPitchers: PitcherBoxLine[];
  homePitchers: PitcherBoxLine[];
  highlights: string[];
}

export interface TeamStanding {
  teamId: string;
  league: LeagueId;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  pct: number;
  gb: number;
  runsScored: number;
  runsAllowed: number;
  streak: number; // +N win streak, -N loss streak
  last10: ('W' | 'L' | 'D')[];
}
