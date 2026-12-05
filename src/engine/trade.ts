import type { GameState, NewsItem, Player, Team, TradeOffer } from '../types';
import { syncPlayerLineupsAfterRosterChange } from './aiManager';
import { calcPlayerOverall } from './ratings';
import { clamp, SeededRng } from './rng';

export function computePlayerTradeValue(p: Player): number {
  const ovr = calcPlayerOverall(p);
  // Base value from OVR (nonlinear so stars are worth much more than depth)
  const skillVal = Math.pow(Math.max(10, ovr - 30), 1.65) * 1.1;

  // Age curve multiplier
  const ageMult =
    p.age <= 21
      ? 1.35
      : p.age <= 25
        ? 1.25
        : p.age <= 28
          ? 1.12
          : p.age <= 31
            ? 0.94
            : p.age <= 34
              ? 0.72
              : 0.45;

  // Potential upside for youth
  const potAvg =
    p.primaryPos === 'P'
      ? (p.potential.control + p.potential.stamina + (p.potential.velocity - 130) * 2.2) / 3
      : (p.potential.contact + p.potential.power + p.potential.fielding) / 3;
  const potUpside = p.age <= 25 ? Math.max(0, potAvg - ovr) * 2.8 : 0;

  // Salary burden penalty for overpaid veterans
  const salaryPenalty = Math.max(0, (p.contract.salary - 8000) / 1000) * (ovr < 68 ? 14 : 5);
  const injuryPenalty = p.injury ? (p.injury.severity === 'severe' ? 80 : 25) : 0;

  return Math.max(15, Math.round(skillVal * ageMult + potUpside - salaryPenalty - injuryPenalty));
}

export interface TradeEvaluation {
  accepted: boolean;
  userOfferValue: number;
  cpuDemandValue: number;
  feedback: string;
}

export function evaluateTradeProposal(
  userTeam: Team,
  partnerTeam: Team,
  userGiveIds: string[],
  cpuGiveIds: string[],
  cashFromUser: number, // + means user pays cash, - means user asks cash
  players: Record<string, Player>,
): TradeEvaluation {
  if (userGiveIds.length === 0 && cpuGiveIds.length === 0) {
    return {
      accepted: false,
      userOfferValue: 0,
      cpuDemandValue: 0,
      feedback: 'トレード対象の選手を選択してください。',
    };
  }
  if (userGiveIds.length > 3 || cpuGiveIds.length > 3) {
    return {
      accepted: false,
      userOfferValue: 0,
      cpuDemandValue: 0,
      feedback: '一度に交渉できる選手は最大3対3までです。',
    };
  }
  if (cashFromUser > userTeam.funds) {
    return {
      accepted: false,
      userOfferValue: 0,
      cpuDemandValue: 0,
      feedback: '球団資金が不足しています。',
    };
  }
  if (cashFromUser < 0 && Math.abs(cashFromUser) > partnerTeam.funds * 0.4) {
    return {
      accepted: false,
      userOfferValue: 0,
      cpuDemandValue: 0,
      feedback: '相手球団はその金額の金銭譲渡に応じられません。',
    };
  }

  const userPlayers = userGiveIds.map((id) => players[id]).filter(Boolean);
  const cpuPlayers = cpuGiveIds.map((id) => players[id]).filter(Boolean);

  // Positional need bonus for partner team
  const partnerRoster = Object.values(players).filter(
    (p) => p.teamId === partnerTeam.id && p.rosterStatus !== 'retired',
  );
  const posNeedBonus = (p: Player): number => {
    if (p.primaryPos === 'P') {
      const healthyP = partnerRoster.filter((x) => x.primaryPos === 'P' && !x.injury).length;
      return healthyP < 23 ? 1.12 : 1.0;
    }
    const atPos = partnerRoster.filter(
      (x) => x.primaryPos === p.primaryPos && calcPlayerOverall(x) >= 62,
    ).length;
    return atPos === 0 ? 1.15 : 1.0;
  };

  const userOfferBase = userPlayers.reduce(
    (sum, p) => sum + computePlayerTradeValue(p) * posNeedBonus(p),
    0,
  );
  const cashScore = cashFromUser / 140; // 1400万円 ~= 10 value points
  const userOfferValue = Math.round(userOfferBase + cashScore);

  const cpuGiveValue = cpuPlayers.reduce((sum, p) => {
    const base = computePlayerTradeValue(p);
    // Untouchable franchise star premium
    const ovr = calcPlayerOverall(p);
    const starPrem = ovr >= 76 ? 1.25 : ovr >= 70 ? 1.12 : 1.0;
    return sum + base * starPrem;
  }, 0);

  // Partner wants ~5% surplus unless dumping salary or acquiring exact need
  const cpuDemandValue = Math.round(cpuGiveValue * 1.05);

  if (cpuGiveIds.length === 0 && cashFromUser <= 0) {
    return {
      accepted: false,
      userOfferValue,
      cpuDemandValue: 1,
      feedback: '相手球団からの交換要員（または金銭）が指定されていません。',
    };
  }

  const diff = userOfferValue - cpuDemandValue;
  if (diff >= 0) {
    return {
      accepted: true,
      userOfferValue,
      cpuDemandValue,
      feedback: `${partnerTeam.shortName}「条件に合意しました。ぜひトレードを成立させましょう！」`,
    };
  }
  if (diff >= -25) {
    return {
      accepted: false,
      userOfferValue,
      cpuDemandValue,
      feedback: `${partnerTeam.shortName}「非常に惜しい条件ですが、もう少し上積み（選手または金銭）が必要です。」`,
    };
  }
  if (diff >= -80) {
    return {
      accepted: false,
      userOfferValue,
      cpuDemandValue,
      feedback: `${partnerTeam.shortName}「戦力バランス的に見合いません。条件を見直してください。」`,
    };
  }
  return {
    accepted: false,
    userOfferValue,
    cpuDemandValue,
    feedback: `${partnerTeam.shortName}「主力クラスの放出に見合う対価ではありません。交渉決裂です。」`,
  };
}

export function executeTrade(
  state: GameState,
  teamAId: string,
  teamBId: string,
  aGiveIds: string[],
  bGiveIds: string[],
  cashFromA: number,
): NewsItem {
  const teamA = state.teams[teamAId];
  const teamB = state.teams[teamBId];

  const aNames: string[] = [];
  const bNames: string[] = [];

  for (const id of aGiveIds) {
    const p = state.players[id];
    if (!p) continue;
    p.teamId = teamBId;
    p.rosterStatus = 'nigun';
    p.demotedUntilDay = -1;
    p.history.push(`${state.year}年 ${teamA.shortName}から${teamB.shortName}へトレード移籍`);
    aNames.push(p.name);
  }
  for (const id of bGiveIds) {
    const p = state.players[id];
    if (!p) continue;
    p.teamId = teamAId;
    const igCount = Object.values(state.players).filter(
      (x) => x.teamId === teamAId && x.rosterStatus === 'ichigun',
    ).length;
    const igFor = Object.values(state.players).filter(
      (x) => x.teamId === teamAId && x.rosterStatus === 'ichigun' && x.isForeign,
    ).length;
    p.rosterStatus = !p.injury && igCount < 31 && (!p.isForeign || igFor < 4) ? 'ichigun' : 'nigun';
    p.demotedUntilDay = -1;
    p.history.push(`${state.year}年 ${teamB.shortName}から${teamA.shortName}へトレード移籍`);
    bNames.push(p.name);
  }

  teamA.funds -= cashFromA;
  teamB.funds += cashFromA;

  syncPlayerLineupsAfterRosterChange(teamA, state.players);
  syncPlayerLineupsAfterRosterChange(teamB, state.players);

  const cashText =
    cashFromA > 0
      ? `＋金銭${cashFromA.toLocaleString()}万円`
      : cashFromA < 0
        ? `（${teamB.shortName}から金銭${Math.abs(cashFromA).toLocaleString()}万円）`
        : '';

  const news: NewsItem = {
    id: `news_trade_${state.year}_${state.seasonDay}_${teamAId}_${teamBId}`,
    year: state.year,
    day: state.seasonDay,
    dateLabel: `${state.year}年`,
    category: 'trade',
    headline: `【トレード成立】${teamA.shortName}⇔${teamB.shortName}`,
    detail: `${teamA.shortName}（${aNames.join('・') || '金銭'}）⇔ ${teamB.shortName}（${bNames.join('・') || '金銭'}）${cashText}`,
    teamId: teamAId,
  };
  state.news.unshift(news);
  return news;
}

export function maybeGenerateCpuTradeOffer(
  state: GameState,
  rng: SeededRng,
): TradeOffer | null {
  if (state.pendingTradeOffer) return null;
  if (state.seasonDay < 25 || state.seasonDay > 125) return null; // roughly April 22 ~ July 31

  const userTeamId = state.userTeamId;
  const userPlayers = Object.values(state.players).filter(
    (p) => p.teamId === userTeamId && p.rosterStatus !== 'retired' && !p.injury,
  );
  if (userPlayers.length < 36) return null;

  // Pick a random CPU team
  const cpuIds = state.teamOrder.filter((id) => id !== userTeamId);
  const partnerId = rng.pick(cpuIds);
  const partner = state.teams[partnerId];
  const partnerPlayers = Object.values(state.players).filter(
    (p) => p.teamId === partnerId && p.rosterStatus !== 'retired' && !p.injury,
  );
  if (partnerPlayers.length < 36) return null;

  // Pick a target mid-tier/young player from user and offer a comparable player + optional cash
  const userCandidates = userPlayers.filter((p) => {
    const ovr = calcPlayerOverall(p);
    return ovr >= 50 && ovr <= 70;
  });
  if (userCandidates.length === 0) return null;
  const target = rng.pick(userCandidates);
  const targetVal = computePlayerTradeValue(target);

  const partnerMatches = partnerPlayers
    .filter((p) => {
      const val = computePlayerTradeValue(p);
      return Math.abs(val - targetVal) <= 38 && p.primaryPos !== target.primaryPos;
    })
    .sort((a, b) => Math.abs(computePlayerTradeValue(a) - targetVal) - Math.abs(computePlayerTradeValue(b) - targetVal));

  if (partnerMatches.length === 0) return null;
  const offered = partnerMatches[0];
  const cashGap = Math.max(0, Math.round((targetVal - computePlayerTradeValue(offered)) * 120 / 100) * 100);
  const cashFromCpu = clamp(cashGap, 0, Math.min(5000, Math.floor(partner.funds * 0.1)));

  return {
    id: `offer_${state.year}_${state.seasonDay}_${partnerId}`,
    fromTeamId: partnerId,
    toTeamId: userTeamId,
    givePlayerIds: [offered.id],
    receivePlayerIds: [target.id],
    cashFromCpu,
    message: `${partner.name}からトレードの打診が届いています：「${offered.name}（${offered.age}歳）${cashFromCpu > 0 ? `＋金銭${cashFromCpu.toLocaleString()}万円` : ''}」と「${target.name}（${target.age}歳）」の交換はいかがでしょうか？`,
    expiresDay: state.seasonDay + 7,
  };
}
