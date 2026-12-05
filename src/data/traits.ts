import type { PitchType, SpecialTrait } from '../types';

export interface TraitInfo {
  name: SpecialTrait;
  polarity: 'positive' | 'negative';
  target: 'batter' | 'pitcher' | 'both';
  summary: string;
}

export const TRAIT_CATALOG: Record<SpecialTrait, TraitInfo> = {
  'アベレージヒッター': {
    name: 'アベレージヒッター',
    polarity: 'positive',
    target: 'batter',
    summary: '安打を量産しやすい。ミート実質+6相当、打率UP',
  },
  'パワーヒッター': {
    name: 'パワーヒッター',
    polarity: 'positive',
    target: 'batter',
    summary: '長打・本塁打が出やすい。弾道補正＆本塁打率UP',
  },
  '広角打法': {
    name: '広角打法',
    polarity: 'positive',
    target: 'batter',
    summary: '逆方向へも強い打球が飛ぶ。長打・本塁打率UP',
  },
  '流し打ち': {
    name: '流し打ち',
    polarity: 'positive',
    target: 'batter',
    summary: '追い込まれても巧みに単打を打つ。安打率UP',
  },
  '固め打ち': {
    name: '固め打ち',
    polarity: 'positive',
    target: 'batter',
    summary: '1試合で安打が出ると乗る。打撃安定UP',
  },
  '初球○': {
    name: '初球○',
    polarity: 'positive',
    target: 'batter',
    summary: '積極打法でミート・パワー微増',
  },
  '満塁男': {
    name: '満塁男',
    polarity: 'positive',
    target: 'batter',
    summary: '満塁の場面で打力大幅UP',
  },
  'サヨナラ男': {
    name: 'サヨナラ男',
    polarity: 'positive',
    target: 'batter',
    summary: '終盤同点・ビハインドの好機で能力UP',
  },
  '代打○': {
    name: '代打○',
    polarity: 'positive',
    target: 'batter',
    summary: '代打起用時に大きく能力発揮',
  },
  '選球眼': {
    name: '選球眼',
    polarity: 'positive',
    target: 'batter',
    summary: 'ボール球を見極め四球率UP・三振減',
  },
  '粘り打ち': {
    name: '粘り打ち',
    polarity: 'positive',
    target: 'batter',
    summary: '三振しにくく、球数を稼ぐ',
  },
  '守備職人': {
    name: '守備職人',
    polarity: 'positive',
    target: 'batter',
    summary: '守備範囲・エラー抑止力が大きく向上',
  },
  'レーザービーム': {
    name: 'レーザービーム',
    polarity: 'positive',
    target: 'batter',
    summary: '外野からの返球が鋭く進塁・単打進塁を阻止',
  },
  '高速チャージ': {
    name: '高速チャージ',
    polarity: 'positive',
    target: 'batter',
    summary: '内野のゴロ処理が素早く併殺・安打阻止に寄与',
  },
  'ヘッスラ': {
    name: 'ヘッスラ',
    polarity: 'positive',
    target: 'batter',
    summary: '内野安打率微増（ケガリスク微増）',
  },
  'チャンスメーカー': {
    name: 'チャンスメーカー',
    polarity: 'positive',
    target: 'batter',
    summary: '走者なしの場面で出塁・安打率UP',
  },
  'ノビ○': {
    name: 'ノビ○',
    polarity: 'positive',
    target: 'pitcher',
    summary: '直球の威力が増し空振り・三振が増え被本塁打減',
  },
  'キレ○': {
    name: 'キレ○',
    polarity: 'positive',
    target: 'pitcher',
    summary: '変化球のキレが鋭く奪三振率UP・被打率減',
  },
  '奪三振': {
    name: '奪三振',
    polarity: 'positive',
    target: 'pitcher',
    summary: '追い込んでからの三振奪取率が大幅UP',
  },
  '重い球': {
    name: '重い球',
    polarity: 'positive',
    target: 'pitcher',
    summary: '長打・本塁打を打たれにくい',
  },
  '尻上がり': {
    name: '尻上がり',
    polarity: 'positive',
    target: 'pitcher',
    summary: '先発時5回以降に能力が向上',
  },
  '逃げ球': {
    name: '逃げ球',
    polarity: 'positive',
    target: 'pitcher',
    summary: '失投しにくく被本塁打を抑制',
  },
  '勝ち運': {
    name: '勝ち運',
    polarity: 'positive',
    target: 'pitcher',
    summary: '先発登板時の粘り強さUP',
  },
  'クロスファイヤー': {
    name: 'クロスファイヤー',
    polarity: 'positive',
    target: 'pitcher',
    summary: '対角線の直球で空振り・見逃しが増加',
  },
  '打たれ強さ○': {
    name: '打たれ強さ○',
    polarity: 'positive',
    target: 'pitcher',
    summary: '連打されても調子や制球が崩れにくい',
  },
  '緩急○': {
    name: '緩急○',
    polarity: 'positive',
    target: 'pitcher',
    summary: '緩急を活かして凡打と三振を誘う',
  },
  '四球(赤)': {
    name: '四球(赤)',
    polarity: 'negative',
    target: 'pitcher',
    summary: '制球が乱れやすく与四球が増加',
  },
  '一発(赤)': {
    name: '一発(赤)',
    polarity: 'negative',
    target: 'pitcher',
    summary: '甘い球が長打・被本塁打になりやすい',
  },
  'エラー(赤)': {
    name: 'エラー(赤)',
    polarity: 'negative',
    target: 'batter',
    summary: '守備での失策確率が上昇',
  },
  '三振(赤)': {
    name: '三振(赤)',
    polarity: 'negative',
    target: 'batter',
    summary: '空振りが増え三振率が上昇',
  },
  'スロースターター(赤)': {
    name: 'スロースターター(赤)',
    polarity: 'negative',
    target: 'pitcher',
    summary: '1〜2回の立ち上がりに球威・制球が不安定',
  },
  '短気(赤)': {
    name: '短気(赤)',
    polarity: 'negative',
    target: 'both',
    summary: 'ピンチや凡退時に調子が崩れやすい',
  },
};

export const PITCH_NAMES: Record<PitchType, string[]> = {
  slider: ['スライダー', '高速スライダー', 'カット気味のスライダー'],
  curve: ['カーブ', 'スローカーブ', 'ドロップカーブ'],
  fork: ['フォーク', 'スプリット', 'SFF'],
  changeup: ['チェンジアップ', 'サークルチェンジ'],
  sinker: ['シンカー', '高速シンカー', 'ツーシーム'],
  cutter: ['カットボール'],
  shuuto: ['シュート', '高速シュート'],
};

export const POSITIVE_BATTER_TRAITS: SpecialTrait[] = [
  'アベレージヒッター',
  'パワーヒッター',
  '広角打法',
  '流し打ち',
  '固め打ち',
  '初球○',
  '満塁男',
  'サヨナラ男',
  '代打○',
  '選球眼',
  '粘り打ち',
  '守備職人',
  'レーザービーム',
  '高速チャージ',
  'ヘッスラ',
  'チャンスメーカー',
];

export const POSITIVE_PITCHER_TRAITS: SpecialTrait[] = [
  'ノビ○',
  'キレ○',
  '奪三振',
  '重い球',
  '尻上がり',
  '逃げ球',
  '勝ち運',
  'クロスファイヤー',
  '打たれ強さ○',
  '緩急○',
];
