import type { Player } from '../types';
import { calcPlayerStar } from './ratings';

export type PositionBucketKey =
  | 'SP'
  | 'RP'
  | 'C'
  | '1B'
  | '2B'
  | '3B'
  | 'SS'
  | 'LF'
  | 'CF'
  | 'RF';

export type BucketStatus = 'short' | 'aging' | 'surplus' | 'balanced';

export interface PositionBucketAnalysis {
  key: PositionBucketKey;
  label: string;
  shortLabel: string;
  players: Player[];
  count: number;
  young: number; // <= 22
  prime: number; // 23..28
  mid: number; // 29..33
  vet: number; // >= 34
  avgAge: number;
  topStar: number;
  status: BucketStatus;
  statusLabel: string;
  minTarget: number;
  maxIdeal: number;
}

export interface AgeBandSummary {
  label: string;
  pitchers: number;
  batters: number;
  total: number;
}

export interface RosterInsight {
  severity: 'danger' | 'warning' | 'info' | 'ok';
  text: string;
}

export interface TeamRosterAnalysis {
  totalCount: number;
  pitcherCount: number;
  batterCount: number;
  avgAge: number;
  coreAvgAge: number;
  avgStar: number;
  buckets: PositionBucketAnalysis[];
  ageBands: AgeBandSummary[];
  insights: RosterInsight[];
}

const BUCKET_SPECS: {
  key: PositionBucketKey;
  label: string;
  shortLabel: string;
  minTarget: number;
  maxIdeal: number;
}[] = [
  { key: 'SP', label: '先発投手', shortLabel: '先', minTarget: 9, maxIdeal: 14 },
  { key: 'RP', label: '救援投手', shortLabel: '救', minTarget: 10, maxIdeal: 16 },
  { key: 'C', label: '捕手', shortLabel: '捕', minTarget: 4, maxIdeal: 7 },
  { key: '1B', label: '一塁手', shortLabel: '一', minTarget: 2, maxIdeal: 5 },
  { key: '2B', label: '二塁手', shortLabel: '二', minTarget: 3, maxIdeal: 6 },
  { key: '3B', label: '三塁手', shortLabel: '三', minTarget: 2, maxIdeal: 5 },
  { key: 'SS', label: '遊撃手', shortLabel: '遊', minTarget: 3, maxIdeal: 6 },
  { key: 'LF', label: '左翼手', shortLabel: '左', minTarget: 2, maxIdeal: 5 },
  { key: 'CF', label: '中堅手', shortLabel: '中', minTarget: 3, maxIdeal: 6 },
  { key: 'RF', label: '右翼手', shortLabel: '右', minTarget: 2, maxIdeal: 5 },
];

function getBucketKey(p: Player): PositionBucketKey {
  if (p.primaryPos === 'P') {
    return p.pitcherRole === 'SP' ? 'SP' : 'RP';
  }
  return p.primaryPos;
}

export function analyzeTeamRoster(teamPlayers: Player[]): TeamRosterAnalysis {
  const active = teamPlayers.filter((p) => p.rosterStatus !== 'retired');
  const totalCount = active.length;
  const pitchers = active.filter((p) => p.primaryPos === 'P');
  const batters = active.filter((p) => p.primaryPos !== 'P');

  const avgAge =
    totalCount > 0
      ? Number((active.reduce((s, p) => s + p.age, 0) / totalCount).toFixed(1))
      : 0;

  const byStar = [...active].sort((a, b) => calcPlayerStar(b) - calcPlayerStar(a));
  const coreSlice = byStar.slice(0, Math.min(18, byStar.length));
  const coreAvgAge =
    coreSlice.length > 0
      ? Number((coreSlice.reduce((s, p) => s + p.age, 0) / coreSlice.length).toFixed(1))
      : 0;
  const avgStar =
    totalCount > 0
      ? Math.round(active.reduce((s, p) => s + calcPlayerStar(p), 0) / totalCount)
      : 0;

  // Group into 10 position buckets
  const grouped: Record<PositionBucketKey, Player[]> = {
    SP: [],
    RP: [],
    C: [],
    '1B': [],
    '2B': [],
    '3B': [],
    SS: [],
    LF: [],
    CF: [],
    RF: [],
  };
  for (const p of active) {
    grouped[getBucketKey(p)].push(p);
  }

  const buckets: PositionBucketAnalysis[] = BUCKET_SPECS.map((spec) => {
    const list = [...grouped[spec.key]].sort((a, b) => calcPlayerStar(b) - calcPlayerStar(a));
    const count = list.length;
    const young = list.filter((p) => p.age <= 22).length;
    const prime = list.filter((p) => p.age >= 23 && p.age <= 28).length;
    const mid = list.filter((p) => p.age >= 29 && p.age <= 33).length;
    const vet = list.filter((p) => p.age >= 34).length;
    const bAvgAge =
      count > 0 ? Number((list.reduce((s, p) => s + p.age, 0) / count).toFixed(1)) : 0;
    const topStar = list[0] ? calcPlayerStar(list[0]) : 0;
    const topAge = list[0]?.age ?? 0;

    let status: BucketStatus = 'balanced';
    let statusLabel = '適正';
    if (count < spec.minTarget) {
      status = 'short';
      statusLabel = '不足';
    } else if (
      bAvgAge >= 30.0 ||
      (young + prime === 0 && count > 0) ||
      (topAge >= 32 && young === 0 && prime <= 1)
    ) {
      status = 'aging';
      statusLabel = '高齢化';
    } else if (count > spec.maxIdeal) {
      status = 'surplus';
      statusLabel = '過多';
    }

    return {
      key: spec.key,
      label: spec.label,
      shortLabel: spec.shortLabel,
      players: list,
      count,
      young,
      prime,
      mid,
      vet,
      avgAge: bAvgAge,
      topStar,
      status,
      statusLabel,
      minTarget: spec.minTarget,
      maxIdeal: spec.maxIdeal,
    };
  });

  // 5-band Age Distribution
  const bandDefs = [
    { label: '18〜21', min: 0, max: 21 },
    { label: '22〜25', min: 22, max: 25 },
    { label: '26〜29', min: 26, max: 29 },
    { label: '30〜33', min: 30, max: 33 },
    { label: '34歳〜', min: 34, max: 99 },
  ];
  const ageBands: AgeBandSummary[] = bandDefs.map((bd) => {
    const pCount = pitchers.filter((p) => p.age >= bd.min && p.age <= bd.max).length;
    const bCount = batters.filter((p) => p.age >= bd.min && p.age <= bd.max).length;
    return {
      label: bd.label,
      pitchers: pCount,
      batters: bCount,
      total: pCount + bCount,
    };
  });

  // GM Strategy Insights
  const insights: RosterInsight[] = [];
  const shorts = buckets.filter((b) => b.status === 'short');
  const agings = buckets.filter((b) => b.status === 'aging');
  const surpluses = buckets.filter((b) => b.status === 'surplus');

  if (shorts.length > 0) {
    insights.push({
      severity: 'danger',
      text: `【人数不足】${shorts.map((b) => `${b.label}(${b.count}人)`).join('・')}の層が薄め。ドラフトやトレードでの補強候補です。`,
    });
  }
  if (agings.length > 0) {
    insights.push({
      severity: 'warning',
      text: `【高齢化注意】${agings.map((b) => `${b.label}(平均${b.avgAge}歳)`).join('・')}は若手後継者の育成・獲得が急務です。`,
    });
  }
  if (surpluses.length > 0) {
    insights.push({
      severity: 'info',
      text: `【人員余剰】${surpluses.map((b) => `${b.label}(${b.count}人)`).join('・')}は厚め。余剰戦力をトレード要員に活用できます。`,
    });
  }

  const band26_29 = ageBands[2];
  const band30plus = ageBands[3].total + ageBands[4].total;
  const bandUnder25 = ageBands[0].total + ageBands[1].total;
  if (band30plus > bandUnder25 + 6) {
    insights.push({
      severity: 'warning',
      text: `30歳以上が${band30plus}人に対し25歳以下が${bandUnder25}人と高齢化傾向。中堅放出＋ドラフト若返りを推奨します。`,
    });
  } else if (band26_29.total >= 16) {
    insights.push({
      severity: 'info',
      text: `26〜29歳の働き盛り世代が${band26_29.total}人と集中。この中堅層の一部をトレードに使い層を整える戦略も有効です。`,
    });
  }

  if (insights.length === 0) {
    insights.push({
      severity: 'ok',
      text: 'ポジション人数・年齢バランスともに非常に良好な編成状態です。',
    });
  }

  return {
    totalCount,
    pitcherCount: pitchers.length,
    batterCount: batters.length,
    avgAge,
    coreAvgAge,
    avgStar,
    buckets,
    ageBands,
    insights: insights.slice(0, 4),
  };
}
