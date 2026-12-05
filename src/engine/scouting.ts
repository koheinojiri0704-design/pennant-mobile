import type { GameState, GrowthType, Player, Team } from '../types';
import { calcPlayerOverall, calcPlayerStar, formatFunds } from './ratings';
import { clamp } from './rng';

export interface CoachGrowthReport {
  observerLabel: string;
  confidenceLabel: '低' | 'やや低' | '中' | '高' | '極高';
  confidenceColor: string;
  confidenceBg: string;
  memo: string;
  phaseHint?: string;
}

export interface MlbAmbitionProfile {
  hasMlbDream: boolean;
  ambitionScore: number;
  estimatedPostingFee: number; // 万円
  label: string;
}

export interface FaOutlookReport {
  riskLevel: 'high' | 'medium' | 'low' | 'none';
  tag: string;
  tagBg: string;
  tagColor: string;
  memo: string;
  yearsToFa: number;
  declareProb: number;
  leaveProb: number;
  mlbTag?: string;
  mlbTagBg?: string;
  mlbTagColor?: string;
  mlbMemo?: string;
  estimatedPostingFee?: number;
}

export interface PlayerFullMemoReport {
  growthReport: CoachGrowthReport;
  facilityLv: number;
  isOwnTeam: boolean;
  growthStatusTag: string;
  growthStatusBg: string;
  growthStatusColor: string;
  growthCeilingMemo: string;
  roleTag: string;
  roleBg: string;
  roleColor: string;
  roleMemo: string;
  faOutlook: FaOutlookReport;
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const ALL_TYPES: GrowthType[] = ['early', 'normal', 'late', 'super_late'];

function neighborType(g: GrowthType, roll: number): GrowthType {
  switch (g) {
    case 'early':
      return 'normal';
    case 'normal':
      return roll % 2 === 0 ? 'early' : 'late';
    case 'late':
      return roll % 2 === 0 ? 'normal' : 'super_late';
    case 'super_late':
      return 'late';
  }
}

function getPeakWindow(g: GrowthType): { start: number; end: number; label: string } {
  switch (g) {
    case 'early':
      return { start: 23, end: 27, label: '早熟型（23〜27歳頃がピーク）' };
    case 'normal':
      return { start: 26, end: 30, label: '普通型（26〜30歳頃がピーク）' };
    case 'late':
      return { start: 28, end: 33, label: '晩成型（28〜33歳頃がピーク）' };
    case 'super_late':
      return { start: 30, end: 35, label: '超晩成型（30〜35歳頃まで成長）' };
  }
}

function buildHunchMemo(guessed: GrowthType, effLv: number, age: number): string {
  if (effLv === 2) {
    switch (guessed) {
      case 'early':
        return '若いうちから技術がまとまっており、早めの時期にピークを迎えるタイプに見える。';
      case 'normal':
        return 'バランスの取れた成長曲線。標準的な年齢（20代後半）で全盛期を迎えそうだ。';
      case 'late':
        return '体の出来上がりや適応に少し時間がかかるタイプかもしれない。長い目で見たい。';
      case 'super_late':
        return '大器晩成の気配がある。30歳前後までじっくり力を伸ばしそうな雰囲気。';
    }
  }
  if (effLv === 3) {
    switch (guessed) {
      case 'early':
        return '完成が早く早熟型の傾向が強い。20代前半〜中盤からの積極起用が良さそうだ。';
      case 'normal':
        return '標準的な成長ペース（普通型の可能性大）。20代後半にかけて順調に力を発揮しそう。';
      case 'late':
        return 'キャリアを重ねるごとに良くなる晩成型の気配。20代後半から一気に伸びるだろう。';
      case 'super_late':
        return 'かなり息の長い超晩成傾向がうかがえる。焦らず育てれば30代で大きく花開くはず。';
    }
  }
  if (effLv === 4) {
    switch (guessed) {
      case 'early':
        return '動作の習得が非常に早く「早熟型」と見てほぼ間違いない。ピークは23〜27歳頃になりそうだ。';
      case 'normal':
        return '極めて王道な「普通型」の成長曲線と評価できる。26〜30歳頃に最大の全盛期を迎える見込み。';
      case 'late':
        return '伸び代が長く続く「晩成型」の可能性が高い。28〜33歳頃にかけて最も脂が乗るタイプだ。';
      case 'super_late':
        return '息の長い「超晩成型」と見極めている。30歳を過ぎてからも大きく成長が見込める逸材だ。';
    }
  }
  // Lv 5: 100% accurate definitive assessment
  const win = getPeakWindow(guessed);
  const ageNote =
    age <= win.start
      ? '現在はまだピーク前の上昇カーブにあり、練習次第でさらなる伸びしろがある。'
      : age <= win.end
        ? 'まさに全盛期ピークの真っ只中。一軍の主力として最大限活かしたい時期だ。'
        : 'ピークを過ぎて経験値で勝負する円熟期。衰えのケアと世代交代の準備を意識したい。';
  return `【確定評価：${win.label}】${ageNote}`;
}

function computePhaseHint(player: Player, guessed: GrowthType): string {
  const win = getPeakWindow(guessed);
  const potHeadroom =
    player.primaryPos === 'P'
      ? Math.max(0, player.potential.control - player.pitcher.control) +
        Math.max(0, player.potential.stamina - player.pitcher.stamina)
      : Math.max(0, player.potential.contact - player.batter.contact) +
        Math.max(0, player.potential.power - player.batter.power);

  const stage =
    player.age < win.start
      ? '上昇期'
      : player.age <= win.end
        ? '全盛期'
        : '円熟/ベテラン期';
  const room =
    potHeadroom >= 28 ? '伸びしろ大' : potHeadroom >= 12 ? '伸びしろあり' : '完成に近い';
  return `成長段階：${stage} ／ 潜在感触：${room}`;
}

function resolveGrowthRead(
  player: Player,
  facilityLevel: number,
  isOwnTeam: boolean,
): { effLv: number; hash: number; guessed: GrowthType; isVague: boolean } {
  const effLv = isOwnTeam
    ? Math.max(1, Math.min(5, facilityLevel))
    : Math.max(1, Math.min(5, facilityLevel - 1));
  const h = hashStr(`${player.id}_${effLv}_${isOwnTeam ? 'own' : 'opp'}`);
  const roll100 = h % 100;
  const ageBonus = player.age >= 30 ? 18 : player.age >= 26 ? 10 : 0;

  if (effLv === 1) {
    const isVague = (h >>> 7) % 100 < 48;
    const accurate = roll100 < 42 + ageBonus;
    const guessed: GrowthType = accurate
      ? player.growthType
      : ALL_TYPES[(ALL_TYPES.indexOf(player.growthType) + 1 + ((h >>> 3) % 3)) % ALL_TYPES.length];
    return { effLv, hash: h, guessed, isVague };
  }
  if (effLv === 2) {
    const accurate = roll100 < 62 + ageBonus;
    const guessed = accurate ? player.growthType : neighborType(player.growthType, h >>> 5);
    return { effLv, hash: h, guessed, isVague: false };
  }
  if (effLv === 3) {
    const accurate = roll100 < 80 + ageBonus;
    const guessed = accurate ? player.growthType : neighborType(player.growthType, h >>> 5);
    return { effLv, hash: h, guessed, isVague: false };
  }
  if (effLv === 4) {
    const accurate = roll100 < 93 + ageBonus;
    const guessed = accurate ? player.growthType : neighborType(player.growthType, h >>> 5);
    return { effLv, hash: h, guessed, isVague: false };
  }
  return { effLv: 5, hash: h, guessed: player.growthType, isVague: false };
}

/**
 * Generates a deterministic coaching / scouting observation about a player's hidden growthType.
 * Raw growthType is never revealed unconditionally; coach/scout facility level determines accuracy.
 */
export function getCoachGrowthMemo(
  player: Player,
  facilityLevel: number,
  isOwnTeam: boolean,
): CoachGrowthReport {
  const observerLabel = isOwnTeam
    ? `担当コーチメモ（コーチLv.${facilityLevel}）`
    : `スカウト所見（スカウトLv.${facilityLevel}）`;
  const { effLv, guessed, isVague } = resolveGrowthRead(player, facilityLevel, isOwnTeam);

  if (effLv === 1) {
    const memo = isVague
      ? 'まだ練習や実戦でのデータが乏しく、成長のピーク時期までは見極めきれていない。'
      : guessed === 'early'
        ? '早熟かもしれないが、現段階では判断材料が少なく確信は持てない。'
        : guessed === 'normal'
          ? 'おそらく標準的な成長タイプと思われるが、今後の伸び方次第で変わる可能性もある。'
          : 'じっくり伸びるタイプにも見えるが、見誤っている可能性も十分にある。';

    return {
      observerLabel,
      confidenceLabel: '低',
      confidenceColor: '#64748B',
      confidenceBg: '#F1F5F9',
      memo,
    };
  }

  if (effLv === 2) {
    return {
      observerLabel,
      confidenceLabel: 'やや低',
      confidenceColor: '#0369A1',
      confidenceBg: '#E0F2FE',
      memo: buildHunchMemo(guessed, 2, player.age),
    };
  }

  if (effLv === 3) {
    return {
      observerLabel,
      confidenceLabel: '中',
      confidenceColor: '#B45309',
      confidenceBg: '#FEF3C7',
      memo: buildHunchMemo(guessed, 3, player.age),
      phaseHint: computePhaseHint(player, guessed),
    };
  }

  if (effLv === 4) {
    return {
      observerLabel,
      confidenceLabel: '高',
      confidenceColor: '#047857',
      confidenceBg: '#ECFDF5',
      memo: buildHunchMemo(guessed, 4, player.age),
      phaseHint: computePhaseHint(player, guessed),
    };
  }

  // Level 5: 100% accurate
  return {
    observerLabel,
    confidenceLabel: '極高',
    confidenceColor: '#9D174D',
    confidenceBg: '#FCE7F3',
    memo: buildHunchMemo(player.growthType, 5, player.age),
    phaseHint: computePhaseHint(player, player.growthType),
  };
}

export function isPlayerCoreOnTeam(player: Player, team: Team | undefined): boolean {
  if (!team) return false;
  if (team.lineupNoDH.some((s) => s.playerId === player.id)) return true;
  if (team.lineupDH.some((s) => s.playerId === player.id)) return true;
  if (team.rotation.includes(player.id)) return true;
  if (team.bullpen.closerId === player.id) return true;
  if (team.bullpen.setupIds.includes(player.id)) return true;
  return false;
}

function getTeamRegularWinPct(state: GameState, teamId: string | null): number {
  if (!teamId) return 0.5;
  let wins = 0;
  let losses = 0;
  for (const g of state.recentResults) {
    if (g.stage !== 'regular') continue;
    if (g.homeTeamId === teamId) {
      if (g.homeScore > g.awayScore) wins++;
      else if (g.homeScore < g.awayScore) losses++;
    } else if (g.awayTeamId === teamId) {
      if (g.awayScore > g.homeScore) wins++;
      else if (g.awayScore < g.homeScore) losses++;
    }
  }
  return wins + losses >= 25 ? wins / (wins + losses) : 0.5;
}

export function estimatePostingFee(player: Player): number {
  const ovr = calcPlayerOverall(player);
  const baseM = ovr >= 84 ? 120 : ovr >= 80 ? 85 : ovr >= 76 ? 55 : ovr >= 72 ? 32 : 16;
  const ageMult =
    player.age <= 25 ? 1.25 : player.age <= 27 ? 1.15 : player.age <= 29 ? 1.0 : 0.72;
  const contractM = baseM * ageMult;
  // NPB-MLB tiered release fee: 20% of first $25M, 17.5% of next $25M, 15% above $50M
  const feeUsdM =
    Math.min(contractM, 25) * 0.2 +
    Math.max(0, Math.min(contractM - 25, 25)) * 0.175 +
    Math.max(0, contractM - 50) * 0.15;
  // Convert $1M @ 150 JPY/USD = 15,000 万円
  return Math.max(25000, Math.round((feeUsdM * 15000) / 500) * 500);
}

export function computePlayerMlbAmbition(player: Player): MlbAmbitionProfile {
  const ovr = calcPlayerOverall(player);
  const fee = estimatePostingFee(player);
  if (player.isForeign || player.age >= 35 || ovr < 68) {
    return {
      hasMlbDream: false,
      ambitionScore: 0,
      estimatedPostingFee: fee,
      label: 'NPB専念志向',
    };
  }
  const base = hashStr(`${player.id}_mlb_dream`) % 100;
  const ovrBoost = ovr >= 80 ? 38 : ovr >= 74 ? 24 : ovr >= 70 ? 12 : -20;
  const ageBoost = player.age <= 27 ? 10 : 0;
  const score = clamp(base + ovrBoost + ageBoost, 0, 100);
  const hasMlbDream = !player.isForeign && player.age <= 34 && ovr >= 70 && score >= 62;
  return {
    hasMlbDream,
    ambitionScore: score,
    estimatedPostingFee: fee,
    label: hasMlbDream ? 'MLB挑戦志向あり' : 'NPB専念志向',
  };
}

export function computePlayerFaOutlook(player: Player, state: GameState): FaOutlookReport {
  const yearsToFa = Math.max(0, 8 - player.serviceYears);
  if (player.isForeign) {
    return {
      riskLevel: 'none',
      tag: 'FA対象外',
      tagBg: '#F1F5F9',
      tagColor: '#475569',
      memo: '外国人枠選手のため国内FA権取得の対象外。単年・複数年契約での残留交渉が中心となる。',
      yearsToFa,
      declareProb: 0,
      leaveProb: 0,
    };
  }

  const ovr = calcPlayerOverall(player);
  const amb = computePlayerMlbAmbition(player);
  const mlbFields: Partial<FaOutlookReport> =
    amb.hasMlbDream && ovr >= 71
      ? player.serviceYears >= 8
        ? {
            mlbTag: '海外FA（MLB）リスク',
            mlbTagBg: '#FEE2E2',
            mlbTagColor: '#B91C1C',
            mlbMemo:
              'メジャー挑戦志向が強く、海外FA権を行使して譲渡金なしでMLBへ流出する恐れがある。',
            estimatedPostingFee: amb.estimatedPostingFee,
          }
        : player.serviceYears >= 4
          ? {
              mlbTag: 'ポスティング直訴の可能性',
              mlbTagBg: '#EEF2FF',
              mlbTagColor: '#3730A3',
              mlbMemo: `MLB志向が強くオフにポスティングを直訴する可能性あり（容認時の想定譲渡金 ${formatFunds(amb.estimatedPostingFee)}）。`,
              estimatedPostingFee: amb.estimatedPostingFee,
            }
          : {
              mlbTag: '将来のMLB志向',
              mlbTagBg: '#EEF2FF',
              mlbTagColor: '#3730A3',
              mlbMemo: `将来のメジャー挑戦を目標に掲げており、実力が伸びればポスティング希望の可能性がある（現想定譲渡金 ${formatFunds(amb.estimatedPostingFee)}）。`,
              estimatedPostingFee: amb.estimatedPostingFee,
            }
      : {};

  if (player.contract.isMultiYear && player.contract.yearsLeft > 1) {
    return {
      riskLevel: 'low',
      tag: '複数年契約中',
      tagBg: '#ECFDF5',
      tagColor: '#047857',
      memo: `複数年契約（残り${player.contract.yearsLeft}年）を結んでおり、契約期間中のFA移籍リスクはない。`,
      yearsToFa,
      declareProb: 0,
      leaveProb: 0.25,
      ...mlbFields,
    };
  }

  if (player.age >= 37 || ovr < 58) {
    return {
      riskLevel: 'low',
      tag: '移籍リスク極低',
      tagBg: '#F1F5F9',
      tagColor: '#475569',
      memo:
        player.age >= 37
          ? 'ベテラン域に入っており、他球団へFA移籍する可能性は極めて低い。'
          : '市場需要との兼ね合いからFA宣言・移籍の可能性は低く、自球団での定着が見込める。',
      yearsToFa,
      declareProb: 0,
      leaveProb: 0.2,
    };
  }

  const team = player.teamId ? state.teams[player.teamId] : undefined;
  const isCore = isPlayerCoreOnTeam(player, team);
  const dissatisfied = (!isCore || player.rosterStatus === 'nigun') && ovr >= 60;
  const loyalty = hashStr(`${player.id}_fa_loyalty`) % 100; // >=72 loyal, <=34 ambitious
  const winPct = getTeamRegularWinPct(state, player.teamId);

  const baseDeclare = ovr >= 70 ? 0.42 : ovr >= 62 ? 0.28 : 0.16;
  const loyaltyDeclareAdj = loyalty >= 72 ? -0.2 : loyalty <= 34 ? 0.22 : 0;
  const playingTimeAdj = dissatisfied ? 0.18 : 0;
  const teamAdj = winPct < 0.42 ? 0.08 : winPct >= 0.56 ? -0.08 : 0;
  const declareProb = clamp(
    Number((baseDeclare + loyaltyDeclareAdj + playingTimeAdj + teamAdj).toFixed(2)),
    0.06,
    0.85,
  );

  const baseLeave = 0.58;
  const loyaltyLeaveAdj = loyalty >= 72 ? -0.24 : loyalty <= 34 ? 0.2 : 0;
  const leaveProb = clamp(
    Number((baseLeave + loyaltyLeaveAdj + (dissatisfied ? 0.16 : 0)).toFixed(2)),
    0.2,
    0.88,
  );

  const whenTxt = yearsToFa === 0 ? 'すでにFA権保有' : `あと${yearsToFa}年でFA取得見込み`;
  const riskLevel: FaOutlookReport['riskLevel'] =
    declareProb >= 0.48 ? 'high' : declareProb >= 0.26 ? 'medium' : 'low';

  if (riskLevel === 'high') {
    return {
      riskLevel,
      tag: 'FA移籍リスク高',
      tagBg: '#FEE2E2',
      tagColor: '#B91C1C',
      memo: dissatisfied
        ? `${whenTxt}。実力に対して1軍主力での出番が少なく、市場評価を求めFA移籍してしまう可能性が高い。起用増かトレード活用も検討したい。`
        : `${whenTxt}。他球団からの評価を重視するタイプで、大型オファー次第ではFAで移籍してしまう恐れあり。早めの複数年契約や誠意ある年俸提示が有効。`,
      yearsToFa,
      declareProb,
      leaveProb,
      ...mlbFields,
    };
  }

  if (riskLevel === 'medium') {
    return {
      riskLevel,
      tag: 'FA動向要注意',
      tagBg: '#FEF3C7',
      tagColor: '#B45309',
      memo: `${whenTxt}。起用法やチーム成績・年俸次第でFA宣言の可能性はあるものの、納得いく条件提示があれば残留交渉は十分可能。`,
      yearsToFa,
      declareProb,
      leaveProb,
      ...mlbFields,
    };
  }

  return {
    riskLevel,
    tag: '残留志向・移籍低',
    tagBg: '#ECFDF5',
    tagColor: '#047857',
    memo: `${whenTxt}。球団への愛着やチームへの信頼が厚く、FA権を得ても他球団へ移籍しなさそうなタイプ。`,
    yearsToFa,
    declareProb,
    leaveProb,
    ...mlbFields,
  };
}

function getBucketKeyForMemo(p: Player): string {
  if (p.primaryPos === 'P') {
    return p.pitcherRole === 'SP' ? 'SP' : 'RP';
  }
  return p.primaryPos;
}

export function getPlayerFullMemo(player: Player, state: GameState): PlayerFullMemoReport {
  const userTeam = state.teams[state.userTeamId];
  const isOwnTeam = player.teamId === state.userTeamId;
  const facilityLv = isOwnTeam ? userTeam?.facilities.training ?? 2 : userTeam?.facilities.scout ?? 2;

  const growthReport = getCoachGrowthMemo(player, facilityLv, isOwnTeam);
  const { effLv, hash, guessed, isVague } = resolveGrowthRead(player, facilityLv, isOwnTeam);
  const win = getPeakWindow(guessed);

  const rawHeadroom =
    player.primaryPos === 'P'
      ? Math.max(0, player.potential.control - player.pitcher.control) +
        Math.max(0, player.potential.stamina - player.pitcher.stamina) +
        Math.max(0, player.potential.velocity - player.pitcher.velocity) * 3
      : Math.max(0, player.potential.contact - player.batter.contact) +
        Math.max(0, player.potential.power - player.batter.power) +
        Math.max(0, player.potential.speed - player.batter.speed) * 0.5 +
        Math.max(0, player.potential.fielding - player.batter.fielding) * 0.5 +
        Math.max(0, player.potential.eye - player.batter.eye) * 0.5;

  const noise = effLv >= 4 ? 0 : effLv === 3 ? ((hash >>> 9) % 7) - 3 : ((hash >>> 9) % 15) - 7;
  const estHeadroom = Math.max(0, rawHeadroom + noise);

  let growthStatusTag = '成長余地あり';
  let growthStatusBg = '#ECFDF5';
  let growthStatusColor = '#047857';
  let growthCeilingMemo = 'まだ潜在能力に余力があり、重点練習や実戦経験で一段上へ伸びていく見込み。';

  if (effLv === 1 && isVague) {
    growthStatusTag = '見極め中';
    growthStatusBg = '#F1F5F9';
    growthStatusColor = '#475569';
    growthCeilingMemo =
      'データ不足のため伸びしろの正確な見極めには至っていない。コーチ陣・練習設備の強化で詳細が判明する。';
  } else if (player.age > win.end) {
    growthStatusTag = '衰えの兆し';
    growthStatusBg = '#FEE2E2';
    growthStatusColor = '#B91C1C';
    growthCeilingMemo =
      'ピークを過ぎて緩やかに衰えが見え始める時期。大幅な成長は見込みにくいため、経験値で勝負しつつ後継準備を進めたい。';
  } else if (player.age <= win.start && estHeadroom >= 28) {
    growthStatusTag = '伸び盛り';
    growthStatusBg = '#E0F2FE';
    growthStatusColor = '#0369A1';
    growthCeilingMemo =
      '今まさに伸び盛り！実戦登板・打席を多く与えれば、能力が大きく跳ねるポテンシャルを秘めている。';
  } else if (estHeadroom < 10) {
    growthStatusTag = 'ほぼ頭打ち';
    growthStatusBg = '#F1F5F9';
    growthStatusColor = '#475569';
    growthCeilingMemo =
      '潜在能力をほぼ出し切っており、ここからの大幅な能力上昇は望みにくい。現在の完成度で戦力計算する段階。';
  } else if (player.age > win.start && player.age <= win.end) {
    growthStatusTag = '全盛期ピーク';
    growthStatusBg = '#FEF3C7';
    growthStatusColor = '#B45309';
    growthCeilingMemo =
      '選手として最も脂が乗った全盛期。多少の伸びしろを残しつつ、主力としてフル稼働させたい時期だ。';
  }

  // Playing-time & Trade Evaluation
  const playerTeam = player.teamId ? state.teams[player.teamId] : undefined;
  const isCore = isPlayerCoreOnTeam(player, playerTeam);
  const bucketKey = getBucketKeyForMemo(player);
  const samePosTeammates = Object.values(state.players)
    .filter(
      (p) =>
        p.teamId === player.teamId &&
        p.rosterStatus !== 'retired' &&
        getBucketKeyForMemo(p) === bucketKey,
    )
    .sort((a, b) => calcPlayerStar(b) - calcPlayerStar(a));

  const posRank = samePosTeammates.findIndex((p) => p.id === player.id) + 1;
  const topRival = samePosTeammates[0];
  const topStar = topRival ? calcPlayerStar(topRival) : 0;
  const ovr = calcPlayerOverall(player);

  let roleTag = '1軍定着狙い';
  let roleBg = '#F1F5F9';
  let roleColor = '#475569';
  let roleMemo = '1軍定着と底上げを狙う立場。調子やケガ人の動向に応じて起用機会を探りたい。';

  if (player.injury) {
    roleTag = '負傷療養中';
    roleBg = '#FEE2E2';
    roleColor = '#B91C1C';
    roleMemo = `${player.injury.name}で離脱中（全治残り${player.injury.daysRemaining}日）。無理せず万全な復帰を待ちたい。`;
  } else if (isCore && posRank === 1) {
    roleTag = '不動の主力';
    roleBg = '#ECFDF5';
    roleColor = '#047857';
    roleMemo = '同ポジションで頭一つ抜けた絶対的な軸。チーム戦略の中心として年間通して起用したい。';
  } else if (player.age <= 23 && !isCore && topRival && topRival.id !== player.id && topRival.age >= 29) {
    roleTag = '次期レギュラー候補';
    roleBg = '#E0F2FE';
    roleColor = '#0369A1';
    roleMemo = `同位置の主力・${topRival.name}（${topRival.age}歳）に続く次世代の後継筆頭。2軍戦や代打・終盤起用で計画的に育てたい。`;
  } else if (
    !isCore &&
    ((player.primaryPos !== 'P' && posRank >= 2) ||
      (player.primaryPos === 'P' &&
        ((player.pitcherRole === 'SP' && posRank >= 7) ||
          (player.pitcherRole !== 'SP' && posRank >= 8)))) &&
    player.age >= 23 &&
    player.age <= 32 &&
    ovr >= 55
  ) {
    roleTag = 'トレード候補';
    roleBg = '#FEF3C7';
    roleColor = '#B45309';
    roleMemo = `同ポジションに${topRival?.name ?? '主力'}（★${topStar}）らが控えスタメン・主力機会が少なめ。不足ポジション補強へのトレード要員としても有望。`;
  } else if (player.rosterStatus === 'nigun' && !isCore && ovr >= 60 && player.age >= 24) {
    roleTag = '2軍待機・放出検討';
    roleBg = '#FEF3C7';
    roleColor = '#B45309';
    roleMemo = `他球団なら1軍で使える実力がありながら2軍待機が続いている。出番を作るかトレードに出すか見極めたい。`;
  } else if (player.age >= 33 && !isCore) {
    roleTag = 'ベテラン控え';
    roleBg = '#F1F5F9';
    roleColor = '#475569';
    roleMemo = '経験豊富な控え戦力。勝負所の切り札・控え要員、あるいは若返りの際の入れ替え対象になりやすい。';
  } else if (isCore) {
    roleTag = '1軍レギュラー・主戦';
    roleBg = '#ECFDF5';
    roleColor = '#047857';
    roleMemo = '1軍ローテーション・主力陣の一角として起用中。調子の波を見ながら打順や登板順を微調整しよう。';
  }

  return {
    growthReport,
    facilityLv,
    isOwnTeam,
    growthStatusTag,
    growthStatusBg,
    growthStatusColor,
    growthCeilingMemo,
    roleTag,
    roleBg,
    roleColor,
    roleMemo,
    faOutlook: computePlayerFaOutlook(player, state),
  };
}

