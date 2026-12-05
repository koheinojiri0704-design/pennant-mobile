import type { Position } from './player';

export type LeagueId = 'central' | 'pacific';

export interface StadiumInfo {
  name: string;
  capacity: number;
  hrFactor: number; // 0.82 - 1.18
  hitFactor: number; // 0.94 - 1.06
  surface: 'natural' | 'turf';
}

export interface LineupSlot {
  playerId: string;
  position: Position | 'DH';
}

export interface BullpenAssignments {
  closerId: string | null;
  setupIds: string[];
  middleIds: string[];
  longIds: string[];
}

export type PitchingHookStyle = 'aggressive' | 'normal' | 'patient';
export type AggressionLevel = 'high' | 'normal' | 'low';
export type TeamPracticeFocus = 'balanced' | 'batting' | 'pitching' | 'defense' | 'conditioning';

export interface TeamStrategy {
  pitchingHook: PitchingHookStyle;
  stealAggression: AggressionLevel;
  buntFreq: AggressionLevel;
  pinchHitFreq: AggressionLevel;
  teamPractice: TeamPracticeFocus;
}

export interface TeamFacilities {
  scout: number; // 1..5
  training: number; // 1..5
  medical: number; // 1..5
  marketing: number; // 1..5
}

export interface SeasonFinance {
  ticketRevenue: number; // 万円
  sponsorRevenue: number;
  merchRevenue: number;
  prizeRevenue: number;
  payrollExpense: number;
  facilityMaintenance: number;
  upgradeExpense: number;
  signingExpense: number;
  draftBonusExpense?: number;
  postingRevenue?: number;
  totalAttendance: number;
  homeGamesPlayed: number;
}

export interface Team {
  id: string;
  name: string;
  shortName: string;
  code: string;
  league: LeagueId;
  color: string;
  secondaryColor: string;
  stadium: StadiumInfo;
  fanBase: number; // 1..100
  funds: number; // 万円
  facilities: TeamFacilities;
  lineupNoDH: LineupSlot[]; // 9 slots
  lineupDH: LineupSlot[]; // 9 slots
  rotation: string[]; // 5..6 SP ids
  rotationIndex: number;
  bullpen: BullpenAssignments;
  strategy: TeamStrategy;
  seasonFinance: SeasonFinance;
  championships: number; // 日本一回数
  pennants: number; // リーグ優勝回数
}
