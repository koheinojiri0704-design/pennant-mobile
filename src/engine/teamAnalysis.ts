import type { GameState, Player } from '../types';
import {
  calcBatterOverall,
  calcPitcherOverall,
  calcPlayerOverall,
  calcPlayerStar,
  formatSalary,
} from './ratings';
import { computePlayerFaOutlook, isPlayerCoreOnTeam } from './scouting';
import { computePlayerTradeValue } from './trade';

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
  const active = teamPlayers.filter(
    (p) => p.rosterStatus !== 'retired' && p.rosterStatus !== 'mlb',
  );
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

export type TeamAxisKey =
  | 'hitting'
  | 'power'
  | 'speedDef'
  | 'starting'
  | 'bullpen'
  | 'depthYouth';

export interface TeamAxisComparison {
  key: TeamAxisKey;
  label: string;
  score: number;
  leagueAvg: number;
  diff: number;
  rank: number; // 1..12
  category: 'strength' | 'neutral' | 'weakness';
}

export interface PositionActionItem {
  key: PositionBucketKey;
  label: string;
  shortLabel: string;
  priority: 'high' | 'medium';
  tag: string;
  reason: string;
  route: string;
}

export interface TradeCandidateItem {
  playerId: string;
  reasonTag: string;
  reasonDetail: string;
  tradeValue: number;
}

export interface LeagueTeamComparisonReport {
  teamId: string;
  roster: TeamRosterAnalysis;
  overallScore: number;
  overallRank: number;
  leagueAvgAge: number;
  leagueCoreAvgAge: number;
  axes: TeamAxisComparison[];
  strengths: string[];
  weaknesses: string[];
  reinforcementNeeds: PositionActionItem[];
  surplusPositions: PositionActionItem[];
  tradeCandidates: TradeCandidateItem[];
}

function boundScore(v: number, min = 20, max = 99): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

const AXIS_DEFS: { key: TeamAxisKey; label: string }[] = [
  { key: 'hitting', label: '打撃力' },
  { key: 'power', label: '長打力' },
  { key: 'speedDef', label: '機動力・守備' },
  { key: 'starting', label: '先発投手' },
  { key: 'bullpen', label: '救援投手' },
  { key: 'depthYouth', label: '層・将来性' },
];

export function analyzeLeagueTeamComparison(
  state: GameState,
  targetTeamId: string,
): LeagueTeamComparisonReport {
  const allTeamIds = state.teamOrder.length > 0 ? state.teamOrder : [targetTeamId];

  const snapshots = allTeamIds.map((tid) => {
    const roster = Object.values(state.players).filter(
      (p) => p.teamId === tid && p.rosterStatus !== 'retired' && p.rosterStatus !== 'mlb',
    );
    const analysis = analyzeTeamRoster(roster);
    const healthy = roster.filter((p) => !p.injury);
    const pool = healthy.length >= 12 ? healthy : roster;

    const batters = pool
      .filter((p) => p.primaryPos !== 'P')
      .sort((a, b) => calcBatterOverall(b) - calcBatterOverall(a));
    const topBatters = batters.slice(0, 10);

    const pitchers = pool.filter((p) => p.primaryPos === 'P');
    const starters = pitchers
      .filter((p) => p.pitcherRole === 'SP')
      .sort((a, b) => calcPitcherOverall(b) - calcPitcherOverall(a))
      .slice(0, 6);
    const relievers = pitchers
      .filter((p) => p.pitcherRole !== 'SP')
      .sort((a, b) => calcPitcherOverall(b) - calcPitcherOverall(a))
      .slice(0, 7);

    const youthPool = roster
      .filter((p) => p.age <= 25)
      .sort((a, b) => calcPlayerStar(b) - calcPlayerStar(a))
      .slice(0, 10);
    const benchMid = [
      ...batters.slice(9, 15),
      ...pitchers
        .slice()
        .sort((a, b) => calcPitcherOverall(b) - calcPitcherOverall(a))
        .slice(11, 16),
    ];

    const hittingRaw =
      topBatters.length > 0
        ? topBatters.reduce((s, p) => {
            const trBonus =
              (p.traits.specials.includes('アベレージヒッター') ? 2.5 : 0) +
              (p.traits.specials.includes('広角打法') ? 1.5 : 0);
            return s + p.batter.contact * 0.62 + p.batter.eye * 0.38 + trBonus;
          }, 0) / topBatters.length
        : 45;

    const powerRaw =
      topBatters.length > 0
        ? topBatters.reduce((s, p) => {
            const phBonus = p.traits.specials.includes('パワーヒッター') ? 3 : 0;
            return s + p.batter.power * 0.78 + (p.batter.trajectory - 1) * 9 + phBonus;
          }, 0) / topBatters.length
        : 45;

    const speedDefRaw =
      topBatters.length > 0
        ? topBatters.reduce((s, p) => {
            const defTrait = p.traits.specials.includes('守備職人') ? 2.5 : 0;
            return (
              s +
              p.batter.speed * 0.36 +
              p.batter.fielding * 0.34 +
              p.batter.catching * 0.15 +
              p.batter.arm * 0.15 +
              defTrait
            );
          }, 0) / topBatters.length
        : 45;

    const spAvg =
      starters.length > 0
        ? starters.reduce((s, p) => s + calcPitcherOverall(p), 0) / starters.length
        : 45;
    const spPenalty = starters.length < 5 ? (5 - starters.length) * 4 : 0;
    const startingRaw = spAvg - spPenalty;

    const rpAvg =
      relievers.length > 0
        ? relievers.reduce((s, p, idx) => {
            const w = idx < 2 ? 1.25 : 1.0;
            return s + calcPitcherOverall(p) * w;
          }, 0) / relievers.reduce((wSum, _, idx) => wSum + (idx < 2 ? 1.25 : 1.0), 0)
        : 45;

    const youthCount = roster.filter((p) => p.age <= 25).length;
    const youthAvgStar =
      youthPool.length > 0
        ? youthPool.reduce((s, p) => s + calcPlayerStar(p), 0) / youthPool.length
        : 120;
    const youthFactor = Math.max(
      20,
      Math.min(95, (youthAvgStar - 100) * 0.25 + Math.min(20, youthCount) * 1.6),
    );
    const benchAvgOvr =
      benchMid.length > 0
        ? benchMid.reduce((s, p) => s + calcPlayerOverall(p), 0) / benchMid.length
        : 50;
    const depthYouthRaw = youthFactor * 0.55 + benchAvgOvr * 0.45 + 8;

    const scores: Record<TeamAxisKey, number> = {
      hitting: boundScore(hittingRaw),
      power: boundScore(powerRaw),
      speedDef: boundScore(speedDefRaw),
      starting: boundScore(startingRaw),
      bullpen: boundScore(rpAvg),
      depthYouth: boundScore(depthYouthRaw, 25, 96),
    };

    const overallScore = Math.round(
      scores.hitting * 0.2 +
        scores.power * 0.16 +
        scores.speedDef * 0.14 +
        scores.starting * 0.22 +
        scores.bullpen * 0.18 +
        scores.depthYouth * 0.1,
    );

    return {
      tid,
      roster,
      analysis,
      scores,
      overallScore,
    };
  });

  const targetSnap =
    snapshots.find((s) => s.tid === targetTeamId) ?? snapshots[0];
  const nTeams = Math.max(1, snapshots.length);

  const leagueAvgAge = Number(
    (snapshots.reduce((s, x) => s + x.analysis.avgAge, 0) / nTeams).toFixed(1),
  );
  const leagueCoreAvgAge = Number(
    (snapshots.reduce((s, x) => s + x.analysis.coreAvgAge, 0) / nTeams).toFixed(1),
  );
  const overallRank =
    1 + snapshots.filter((x) => x.overallScore > targetSnap.overallScore).length;

  const axes: TeamAxisComparison[] = AXIS_DEFS.map((def) => {
    const score = targetSnap.scores[def.key];
    const leagueAvg = Number(
      (snapshots.reduce((s, x) => s + x.scores[def.key], 0) / nTeams).toFixed(1),
    );
    const diff = Number((score - leagueAvg).toFixed(1));
    const rank = 1 + snapshots.filter((x) => x.scores[def.key] > score).length;
    const category: TeamAxisComparison['category'] =
      rank <= 4 ? 'strength' : rank >= 9 ? 'weakness' : 'neutral';
    return {
      key: def.key,
      label: def.label,
      score,
      leagueAvg,
      diff,
      rank,
      category,
    };
  });

  const strengths: string[] = [];
  for (const ax of [...axes].sort((a, b) => a.rank - b.rank)) {
    if (ax.rank <= 4) {
      strengths.push(
        `「${ax.label}」12球団${ax.rank}位（平均比 +${ax.diff.toFixed(1)}）`,
      );
    }
  }
  if (targetSnap.analysis.coreAvgAge <= leagueCoreAvgAge - 1.2) {
    const ageDiff = (targetSnap.analysis.coreAvgAge - leagueCoreAvgAge).toFixed(1);
    strengths.push(
      `「主力の若さ」主力平均 ${targetSnap.analysis.coreAvgAge}歳（平均比 ${ageDiff}歳）`,
    );
  }
  if (strengths.length === 0) {
    const best = [...axes].sort((a, b) => a.rank - b.rank)[0];
    strengths.push(
      `「${best.label}」がチーム内の相対的な強み（12球団${best.rank}位）`,
    );
  }

  const weaknesses: string[] = [];
  for (const ax of [...axes].sort((a, b) => b.rank - a.rank)) {
    if (ax.rank >= 9) {
      weaknesses.push(
        `「${ax.label}」12球団${ax.rank}位（平均比 ${ax.diff.toFixed(1)}）`,
      );
    }
  }
  if (targetSnap.analysis.coreAvgAge >= leagueCoreAvgAge + 1.2) {
    const ageDiff = (targetSnap.analysis.coreAvgAge - leagueCoreAvgAge).toFixed(1);
    weaknesses.push(
      `「主力の高齢化」主力平均 ${targetSnap.analysis.coreAvgAge}歳（平均比 +${ageDiff}歳）。世代交代が課題`,
    );
  }
  if (weaknesses.length === 0) {
    const worst = [...axes].sort((a, b) => b.rank - a.rank)[0];
    if (worst.diff < 0) {
      weaknesses.push(
        `大きな穴はないものの「${worst.label}」（12球団${worst.rank}位）の底上げ余地あり`,
      );
    } else {
      weaknesses.push('突出した弱点はなく、攻守バランスの取れた安定した編成');
    }
  }

  // League-average top ★ per position bucket for quality comparison
  const leagueBucketAvgTopStar: Record<PositionBucketKey, number> = {
    SP: 0,
    RP: 0,
    C: 0,
    '1B': 0,
    '2B': 0,
    '3B': 0,
    SS: 0,
    LF: 0,
    CF: 0,
    RF: 0,
  };
  for (const bKey of Object.keys(leagueBucketAvgTopStar) as PositionBucketKey[]) {
    const sumTop = snapshots.reduce((s, snap) => {
      const b = snap.analysis.buckets.find((bk) => bk.key === bKey);
      return s + (b?.topStar ?? 0);
    }, 0);
    leagueBucketAvgTopStar[bKey] = Math.round(sumTop / nTeams);
  }

  const reinforcementNeeds: PositionActionItem[] = [];
  const surplusPositions: PositionActionItem[] = [];

  for (const b of targetSnap.analysis.buckets) {
    const leagueTop = leagueBucketAvgTopStar[b.key];
    const isShort = b.status === 'short';
    const isAging = b.status === 'aging' || (b.young === 0 && b.avgAge >= 29.5);
    const isWeakStarter = b.count > 0 && (b.topStar < leagueTop - 25 || b.topStar < 225);

    if (isShort || isAging || isWeakStarter) {
      const priority: 'high' | 'medium' =
        isShort || (isAging && isWeakStarter) || b.topStar < leagueTop - 45
          ? 'high'
          : 'medium';

      let tag = '主力底上げ';
      let reason = `最高★${b.topStar}（他球団平均★${leagueTop}）と戦力層がやや物足りない`;
      let route = 'FA・外国人やトレードで即戦力補強を検討';

      if (isShort && isWeakStarter) {
        tag = '最優先補強';
        reason = `人数不足（${b.count}名）かつ柱となる主力も手薄（最高★${b.topStar}）`;
        route = 'トレード・FA補強＋ドラフト上位指名を推奨';
      } else if (isShort) {
        tag = '人数不足';
        reason = `在籍${b.count}名（推奨${b.minTarget}名以上）で故障時に層が厳しくなる`;
        route = 'ドラフト・トレードでの選手層拡充推奨';
      } else if (isAging) {
        tag = '世代交代急務';
        reason = `平均${b.avgAge}歳（〜22歳 ${b.young}名）と高齢化傾向`;
        route = 'ドラフトで若手後継者を優先獲得推奨';
      }

      reinforcementNeeds.push({
        key: b.key,
        label: b.label,
        shortLabel: b.shortLabel,
        priority,
        tag,
        reason,
        route,
      });
    }

    const primaries = b.players.filter((p) => p.age >= 22 && p.age <= 32 && calcPlayerStar(p) >= 210);
    const isSurplus = b.status === 'surplus';
    const isCongested =
      (b.key !== 'SP' && b.key !== 'RP' && primaries.length >= 3) ||
      (b.key === 'SP' && b.count >= 14) ||
      (b.key === 'RP' && b.count >= 16);

    if (isSurplus || isCongested) {
      surplusPositions.push({
        key: b.key,
        label: b.label,
        shortLabel: b.shortLabel,
        priority: isSurplus ? 'high' : 'medium',
        tag: isSurplus ? '人員余剰' : 'ポジション渋滞',
        reason:
          primaries.length >= 3 && b.key !== 'SP' && b.key !== 'RP'
            ? `主力級（★210+）が${primaries.length}名競合し、控えに回りがち`
            : `在籍${b.count}名（上限目安${b.maxIdeal}名）で他位置より厚め`,
        route: '余剰選手をトレード放出要員にして弱点補強に活用可',
      });
    }
  }

  reinforcementNeeds.sort((a, b) => (a.priority === 'high' ? -1 : 1) - (b.priority === 'high' ? -1 : 1));

  // Pick top 5 Trade Candidates on targetTeam
  const targetTeam = state.teams[targetSnap.tid];
  const scoredCandidates: { item: TradeCandidateItem; score: number }[] = [];

  for (const b of targetSnap.analysis.buckets) {
    b.players.forEach((p, idx) => {
      if (p.injury?.severity === 'severe') return;
      const posRank = idx + 1;
      const isCore = isPlayerCoreOnTeam(p, targetTeam);
      const ovr = calcPlayerOverall(p);
      const fa = computePlayerFaOutlook(p, state);
      const tv = computePlayerTradeValue(p);

      const isBlockedBackup =
        !isCore &&
        ((p.primaryPos !== 'P' && posRank >= 2) ||
          (p.primaryPos === 'P' &&
            ((p.pitcherRole === 'SP' && posRank >= 7) ||
              (p.pitcherRole !== 'SP' && posRank >= 8)))) &&
        p.age >= 23 &&
        p.age <= 32 &&
        ovr >= 55;

      const isHighFaRisk = fa.riskLevel === 'high' && fa.yearsToFa <= 1 && ovr >= 64;
      const isOverpaidVet = !isCore && p.age >= 32 && p.contract.salary >= 6500;

      if (!isBlockedBackup && !isHighFaRisk && !isOverpaidVet) return;

      let priorityScore = tv * 0.4 + ovr;
      let reasonTag = 'トレード候補';
      let reasonDetail = `${b.label}の層が厚く出番が限定`;

      if (isBlockedBackup) {
        const surplusBonus = b.status === 'surplus' || surplusPositions.some((sp) => sp.key === b.key) ? 25 : 0;
        const nigunBonus = p.rosterStatus === 'nigun' ? 20 : 0;
        priorityScore += surplusBonus + nigunBonus;
        reasonTag = p.rosterStatus === 'nigun' ? '2軍待機・出場機会少' : '控え渋滞・放出候補';
        reasonDetail = `${b.label}に上位選手が控え出番限定（★${calcPlayerStar(p)}・${p.age}歳）`;
      } else if (isHighFaRisk) {
        priorityScore += 30;
        reasonTag = 'FA流出リスク・売り時検討';
        reasonDetail = `${fa.yearsToFa === 0 ? 'すでにFA権保有' : '来オフFA見込み'}で流出懸念あり`;
      } else if (isOverpaidVet) {
        priorityScore += 10;
        reasonTag = '年俸整理・世代交代';
        reasonDetail = `${formatSalary(p.contract.salary)}・控え中心で整理候補`;
      }

      scoredCandidates.push({
        item: {
          playerId: p.id,
          reasonTag,
          reasonDetail,
          tradeValue: tv,
        },
        score: priorityScore,
      });
    });
  }

  scoredCandidates.sort((a, b) => b.score - a.score);

  return {
    teamId: targetSnap.tid,
    roster: targetSnap.analysis,
    overallScore: targetSnap.overallScore,
    overallRank,
    leagueAvgAge,
    leagueCoreAvgAge,
    axes,
    strengths: strengths.slice(0, 4),
    weaknesses: weaknesses.slice(0, 4),
    reinforcementNeeds: reinforcementNeeds.slice(0, 5),
    surplusPositions: surplusPositions.slice(0, 4),
    tradeCandidates: scoredCandidates.slice(0, 5).map((s) => s.item),
  };
}

