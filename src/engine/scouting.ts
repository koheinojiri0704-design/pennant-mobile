import type { GrowthType, Player } from '../types';

export interface CoachGrowthReport {
  observerLabel: string;
  confidenceLabel: '低' | 'やや低' | '中' | '高' | '極高';
  confidenceColor: string;
  confidenceBg: string;
  memo: string;
  phaseHint?: string;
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

/**
 * Generates a deterministic coaching / scouting observation about a player's hidden growthType.
 * Raw growthType is never revealed unconditionally; coach/scout facility level determines accuracy.
 */
export function getCoachGrowthMemo(
  player: Player,
  facilityLevel: number,
  isOwnTeam: boolean,
): CoachGrowthReport {
  const effLv = isOwnTeam ? Math.max(1, Math.min(5, facilityLevel)) : Math.max(1, Math.min(5, facilityLevel - 1));
  const observerLabel = isOwnTeam
    ? `担当コーチメモ（コーチLv.${facilityLevel}）`
    : `スカウト所見（スカウトLv.${facilityLevel}）`;

  const h = hashStr(`${player.id}_${effLv}_${isOwnTeam ? 'own' : 'opp'}`);
  const roll100 = h % 100;
  // Older veterans have clearer track records, making reads slightly easier
  const ageBonus = player.age >= 30 ? 18 : player.age >= 26 ? 10 : 0;

  if (effLv === 1) {
    const isVague = (h >>> 7) % 100 < 48;
    const accurate = roll100 < 42 + ageBonus;
    const guessed: GrowthType = accurate
      ? player.growthType
      : ALL_TYPES[(ALL_TYPES.indexOf(player.growthType) + 1 + ((h >>> 3) % 3)) % ALL_TYPES.length];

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
    const accurate = roll100 < 62 + ageBonus;
    const guessed = accurate ? player.growthType : neighborType(player.growthType, h >>> 5);
    return {
      observerLabel,
      confidenceLabel: 'やや低',
      confidenceColor: '#0369A1',
      confidenceBg: '#E0F2FE',
      memo: buildHunchMemo(guessed, 2, player.age),
    };
  }

  if (effLv === 3) {
    const accurate = roll100 < 80 + ageBonus;
    const guessed = accurate ? player.growthType : neighborType(player.growthType, h >>> 5);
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
    const accurate = roll100 < 93 + ageBonus;
    const guessed = accurate ? player.growthType : neighborType(player.growthType, h >>> 5);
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
