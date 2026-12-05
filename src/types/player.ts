export type Position = 'P' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF';

export type FieldPosition = Exclude<Position, 'P'>;

export type Handedness = 'R' | 'L';
export type BatSide = 'R' | 'L' | 'S';
export type RosterStatus = 'ichigun' | 'nigun' | 'free_agent' | 'mlb' | 'retired';
export type PitcherRole = 'SP' | 'RP' | 'CL';
export type GrowthType = 'early' | 'normal' | 'late' | 'super_late';
export type ConditionLevel = -2 | -1 | 0 | 1 | 2;
export type GradeRank = 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export type SubGrade = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export type PitchType =
  | 'slider'
  | 'curve'
  | 'fork'
  | 'changeup'
  | 'sinker'
  | 'cutter'
  | 'shuuto';

export interface BreakingPitch {
  name: string;
  level: number; // 1..7
  type: PitchType;
}

export interface BatterRatings {
  trajectory: 1 | 2 | 3 | 4;
  contact: number; // ミート 1..100
  power: number; // パワー 1..100
  speed: number; // 走力 1..100
  arm: number; // 肩力 1..100
  fielding: number; // 守備力 1..100
  catching: number; // 捕球 1..100
  eye: number; // 選球眼 1..100
}

export interface PitcherRatings {
  velocity: number; // 130..165 km/h
  control: number; // 1..100
  stamina: number; // 1..100
  pitches: BreakingPitch[];
}

export interface PlayerPotential {
  contact: number;
  power: number;
  speed: number;
  arm: number;
  fielding: number;
  catching: number;
  eye: number;
  velocity: number;
  control: number;
  stamina: number;
  breakingMax: number;
}

export type SpecialTrait =
  | 'アベレージヒッター'
  | 'パワーヒッター'
  | '広角打法'
  | '流し打ち'
  | '固め打ち'
  | '初球○'
  | '満塁男'
  | 'サヨナラ男'
  | '代打○'
  | '選球眼'
  | '粘り打ち'
  | '守備職人'
  | 'レーザービーム'
  | '高速チャージ'
  | 'ヘッスラ'
  | 'ノビ○'
  | 'キレ○'
  | '奪三振'
  | '重い球'
  | '尻上がり'
  | '逃げ球'
  | '勝ち運'
  | 'クロスファイヤー'
  | '打たれ強さ○'
  | '緩急○'
  | '四球(赤)'
  | '一発(赤)'
  | 'エラー(赤)'
  | '三振(赤)'
  | 'スロースターター(赤)'
  | '短気(赤)'
  | 'チャンスメーカー';

export interface PlayerTraits {
  chance: SubGrade; // チャンス
  vsLeft: SubGrade; // 対左投手 / 対左打者
  steal: SubGrade; // 盗塁
  injuryRes: SubGrade; // ケガしにくさ
  recovery: SubGrade; // 回復
  catcherLead: SubGrade; // キャッチャー
  pinch: SubGrade; // 対ピンチ
  poise: SubGrade; // 打たれ強さ/精神
  specials: SpecialTrait[];
}

export type InjurySeverity = 'minor' | 'moderate' | 'severe';

export interface PlayerInjury {
  name: string;
  severity: InjurySeverity;
  daysRemaining: number;
  totalDays: number;
  statPenaltyApplied: boolean;
}

export interface PlayerContract {
  salary: number; // 万円
  yearsLeft: number;
  totalYears: number;
  isMultiYear: boolean;
  faRank?: 'A' | 'B' | 'C';
}

export type TrainingFocus =
  | 'auto'
  | 'contact'
  | 'power'
  | 'speed'
  | 'fielding'
  | 'eye'
  | 'velocity'
  | 'control'
  | 'stamina'
  | 'breaking';

export interface SeasonBattingStats {
  games: number;
  pa: number;
  ab: number;
  runs: number;
  hits: number;
  doubles: number;
  triples: number;
  hr: number;
  rbi: number;
  bb: number;
  hbp: number;
  so: number;
  sb: number;
  cs: number;
  sac: number;
  sf: number;
  gidp: number;
  errors: number;
}

export interface SeasonPitchingStats {
  games: number;
  gamesStarted: number;
  wins: number;
  losses: number;
  holds: number;
  saves: number;
  outs: number; // IP * 3
  hitsAllowed: number;
  hrAllowed: number;
  bbAllowed: number;
  hbpAllowed: number;
  so: number;
  runsAllowed: number;
  er: number;
  pitchesThrown: number;
  completeGames: number;
  shutouts: number;
}

export interface FarmStats {
  games: number;
  ab: number;
  hits: number;
  hr: number;
  rbi: number;
  sb: number;
  bb: number;
  so: number;
  outs: number;
  er: number;
  wins: number;
  losses: number;
  pSo: number;
}

export interface CareerStats {
  seasons: number;
  games: number;
  ab: number;
  hits: number;
  hr: number;
  rbi: number;
  sb: number;
  bb: number;
  so: number;
  pGames: number;
  wins: number;
  losses: number;
  holds: number;
  saves: number;
  outs: number;
  er: number;
  pSo: number;
  titles: string[];
}

export interface Player {
  id: string;
  name: string;
  teamId: string | null;
  isForeign: boolean;
  age: number;
  proYears: number;
  serviceYears: number; // FA資格まで8年
  rosterStatus: RosterStatus;
  demotedUntilDay: number; // 再登録可能日 (seasonDay)
  lastPitchedDay: number; // 登板日 (休養日数計算用)
  recentPitchCounts: number[]; // 直近登板球数
  bats: BatSide;
  throws: Handedness;
  primaryPos: Position;
  subPositions: Partial<Record<Position, number>>;
  pitcherRole?: PitcherRole;
  batter: BatterRatings;
  pitcher: PitcherRatings;
  potential: PlayerPotential;
  growthType: GrowthType;
  condition: ConditionLevel;
  fatigue: number; // 0..100
  traits: PlayerTraits;
  injury: PlayerInjury | null;
  contract: PlayerContract;
  trainingFocus: TrainingFocus;
  xp: {
    contact: number;
    power: number;
    speed: number;
    fielding: number;
    eye: number;
    velocity: number;
    control: number;
    stamina: number;
    breaking: number;
  };
  seasonBatting: SeasonBattingStats;
  seasonPitching: SeasonPitchingStats;
  farmStats: FarmStats;
  career: CareerStats;
  awakened: boolean;
  history: string[];
  uniformNumber: number;
}
