import type { InjurySeverity } from '../types';

export interface InjuryTemplate {
  name: string;
  severity: InjurySeverity;
  minDays: number;
  maxDays: number;
  roleBias: 'all' | 'pitcher' | 'batter';
  statPenaltyMin: number; // permanent stat drop on severe injuries (before medical mitigation)
  statPenaltyMax: number;
}

export const INJURY_CATALOG: InjuryTemplate[] = [
  // 軽傷 (minor): 3〜10日、恒久能力低下なし
  {
    name: '軽度の太もも裏張り',
    severity: 'minor',
    minDays: 4,
    maxDays: 8,
    roleBias: 'batter',
    statPenaltyMin: 0,
    statPenaltyMax: 0,
  },
  {
    name: '右手首の軽い捻挫',
    severity: 'minor',
    minDays: 5,
    maxDays: 10,
    roleBias: 'batter',
    statPenaltyMin: 0,
    statPenaltyMax: 0,
  },
  {
    name: '背中・肩の張り',
    severity: 'minor',
    minDays: 4,
    maxDays: 9,
    roleBias: 'pitcher',
    statPenaltyMin: 0,
    statPenaltyMax: 0,
  },
  {
    name: '指先のマメ・裂傷',
    severity: 'minor',
    minDays: 3,
    maxDays: 7,
    roleBias: 'pitcher',
    statPenaltyMin: 0,
    statPenaltyMax: 0,
  },
  {
    name: '軽度の腰痛',
    severity: 'minor',
    minDays: 5,
    maxDays: 10,
    roleBias: 'all',
    statPenaltyMin: 0,
    statPenaltyMax: 0,
  },
  {
    name: '死球による打撲',
    severity: 'minor',
    minDays: 3,
    maxDays: 8,
    roleBias: 'batter',
    statPenaltyMin: 0,
    statPenaltyMax: 0,
  },

  // 中等症 (moderate): 14〜42日、復帰後にわずかな感覚低下の可能性
  {
    name: 'ハムストリングス肉離れ',
    severity: 'moderate',
    minDays: 18,
    maxDays: 35,
    roleBias: 'batter',
    statPenaltyMin: 1,
    statPenaltyMax: 3,
  },
  {
    name: '左脇腹の筋挫傷',
    severity: 'moderate',
    minDays: 20,
    maxDays: 38,
    roleBias: 'all',
    statPenaltyMin: 1,
    statPenaltyMax: 3,
  },
  {
    name: '肘の炎症（違和感）',
    severity: 'moderate',
    minDays: 16,
    maxDays: 32,
    roleBias: 'pitcher',
    statPenaltyMin: 1,
    statPenaltyMax: 3,
  },
  {
    name: '足首の靭帯損傷',
    severity: 'moderate',
    minDays: 21,
    maxDays: 42,
    roleBias: 'batter',
    statPenaltyMin: 1,
    statPenaltyMax: 4,
  },
  {
    name: '指の軽度骨折',
    severity: 'moderate',
    minDays: 24,
    maxDays: 40,
    roleBias: 'all',
    statPenaltyMin: 1,
    statPenaltyMax: 2,
  },

  // 重傷 (severe): 60〜160日、深刻な能力低下リスクあり（医務室Lvで軽減）
  {
    name: '前十字靭帯の重度損傷',
    severity: 'severe',
    minDays: 95,
    maxDays: 160,
    roleBias: 'batter',
    statPenaltyMin: 6,
    statPenaltyMax: 13,
  },
  {
    name: '肩関節唇損傷',
    severity: 'severe',
    minDays: 80,
    maxDays: 150,
    roleBias: 'pitcher',
    statPenaltyMin: 6,
    statPenaltyMax: 14,
  },
  {
    name: '尺側側副靭帯損傷（肘の大ケガ）',
    severity: 'severe',
    minDays: 90,
    maxDays: 160,
    roleBias: 'pitcher',
    statPenaltyMin: 5,
    statPenaltyMax: 13,
  },
  {
    name: 'アキレス腱断裂',
    severity: 'severe',
    minDays: 100,
    maxDays: 160,
    roleBias: 'all',
    statPenaltyMin: 7,
    statPenaltyMax: 14,
  },
  {
    name: '腰椎椎間板ヘルニア',
    severity: 'severe',
    minDays: 65,
    maxDays: 120,
    roleBias: 'all',
    statPenaltyMin: 4,
    statPenaltyMax: 10,
  },
];
