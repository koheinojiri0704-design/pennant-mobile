import { TRAIT_CATALOG } from '../../data/traits';
import {
  conditionLabel,
  formatAvg,
  formatEra,
  formatInnings,
  formatOps,
  formatSalary,
  getRankStyle,
  posLabelJa,
  ratingToRank,
  velocityToRank,
} from '../../engine/ratings';
import { getPlayerFullMemo } from '../../engine/scouting';
import type { GameState, Player, SubGrade, TrainingFocus } from '../../types';
import { AgeBadge, ConditionBadge, PosPill, RankBadge, StarBadge, TeamBadge } from '../common/Badges';
import { PitchCompass, TrajectoryArrow } from '../common/PawapuroCharts';
import { PlayerAvatar } from '../common/PlayerAvatar';

interface Props {
  player: Player;
  state: GameState;
  onClose: () => void;
  onChangeTrainingFocus?: (playerId: string, focus: TrainingFocus) => void;
}

function PawapuroRatingTile({
  label,
  value,
  rankOverride,
  displayText,
}: {
  label: string;
  value: number;
  rankOverride?: ReturnType<typeof ratingToRank>;
  displayText?: string;
}) {
  const rank = rankOverride ?? ratingToRank(value);
  const style = getRankStyle(rank);
  const pct = rankOverride
    ? Math.min(100, Math.max(8, ((value - 125) / 40) * 100))
    : Math.min(100, Math.max(5, value));

  return (
    <div className="pawa-stat-tile">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
        <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)' }}>{label}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
          <RankBadge rank={rank} />
          <span className="tabular" style={{ fontWeight: 900, fontSize: '13px', minWidth: '22px', textAlign: 'right' }}>
            {displayText ?? value}
          </span>
        </div>
      </div>
      <div className="rating-bar-bg">
        <div className="rating-bar-fill" style={{ width: `${pct}%`, backgroundColor: style.bar }} />
      </div>
    </div>
  );
}

function SubGradePlate({ label, grade }: { label: string; grade: SubGrade }) {
  const plateClass =
    grade === 'A' || grade === 'B' || grade === 'C'
      ? 'pawa-plate-blue'
      : grade === 'F' || grade === 'G'
        ? 'pawa-plate-red'
        : 'pawa-plate-neutral';
  return (
    <div
      className={`pawa-plate ${plateClass}`}
      style={{ justifyContent: 'space-between', width: '100%', padding: '5px 7px' }}
    >
      <span style={{ fontSize: '11px', fontWeight: 800 }}>{label}</span>
      <RankBadge rank={grade} />
    </div>
  );
}

const BATTER_FOCUSES: { value: TrainingFocus; label: string }[] = [
  { value: 'auto', label: 'おまかせ（バランス）' },
  { value: 'contact', label: 'ミート集中' },
  { value: 'power', label: 'パワー集中' },
  { value: 'speed', label: '走力集中' },
  { value: 'fielding', label: '守備集中' },
  { value: 'eye', label: '選球眼集中' },
];

const PITCHER_FOCUSES: { value: TrainingFocus; label: string }[] = [
  { value: 'auto', label: 'おまかせ（バランス）' },
  { value: 'velocity', label: '球速強化' },
  { value: 'control', label: 'コントロール強化' },
  { value: 'stamina', label: 'スタミナ強化' },
  { value: 'breaking', label: '変化球磨き' },
];

export function PlayerDetailModal({ player, state, onClose, onChangeTrainingFocus }: Props) {
  const team = player.teamId ? state.teams[player.teamId] : null;
  const cond = conditionLabel(player.condition);

  const fullMemo = getPlayerFullMemo(player, state);
  const { isOwnTeam: isUserPlayer, facilityLv, growthReport: coachReport } = fullMemo;

  const b = player.seasonBatting;
  const pt = player.seasonPitching;
  const fs = player.farmStats;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <PlayerAvatar
              player={player}
              teamColor={team?.color}
              secondaryColor={team?.secondaryColor}
              size={54}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                {team && <TeamBadge team={team} />}
                <PosPill pos={player.primaryPos} />
                <AgeBadge age={player.age} />
                <StarBadge player={player} size="lg" />
              </div>
              <div style={{ fontWeight: 900, fontSize: '16px', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
                <span>{player.name}</span>
                <span className="tabular" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  #{player.uniformNumber}
                </span>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                プロ{player.proYears}年目 / {player.throws}投
                {player.bats === 'S' ? '両' : player.bats === 'L' ? '左' : '右'}打
                {player.isForeign ? ' / 外国人' : ''}
                {player.awakened ? ' / ★覚醒' : ''}
              </div>
            </div>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>

        <div className="modal-body">
          {/* Status Overview Bar */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '6px',
              background: 'var(--bg-subtle)',
              padding: '8px 10px',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              textAlign: 'center',
            }}
          >
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>調子</div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 800, fontSize: '12px', color: cond.color, marginTop: '2px' }}>
                <ConditionBadge condition={player.condition} />
                <span>{cond.text}</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>疲労</div>
              <div
                className="tabular"
                style={{
                  fontWeight: 800,
                  fontSize: '13px',
                  marginTop: '2px',
                  color: player.fatigue >= 65 ? '#DC2626' : 'var(--text-primary)',
                }}
              >
                {player.fatigue}%
              </div>
            </div>
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>所属</div>
              <div style={{ fontWeight: 800, fontSize: '12px', marginTop: '2px' }}>
                {player.rosterStatus === 'ichigun'
                  ? '1軍'
                  : player.rosterStatus === 'nigun'
                    ? '2軍'
                    : player.rosterStatus === 'free_agent'
                      ? 'FA/自由'
                      : player.rosterStatus === 'mlb'
                        ? 'MLB移籍'
                        : '引退'}
              </div>
            </div>
          </div>

          {player.injury && (
            <div className="alert-banner alert-danger">
              <div style={{ fontWeight: 800, fontSize: '13px' }}>
                負傷離脱中：{player.injury.name}（
                {player.injury.severity === 'minor'
                  ? '軽傷'
                  : player.injury.severity === 'moderate'
                    ? '中等症'
                    : '重傷'}
                ）
              </div>
              <div style={{ fontSize: '12px' }}>
                復帰まで残り約 {player.injury.daysRemaining}日
                {player.injury.statPenaltyApplied ? '（※重傷により一部能力が低下）' : ''}
              </div>
            </div>
          )}

          {/* Core Pawapuro Abilities */}
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="card-header" style={{ marginBottom: '8px' }}>
              <h3 className="card-title">選手能力</h3>
              <span className="section-sub">
                {player.primaryPos === 'P' ? `${player.throws}投` : `${player.bats === 'S' ? '両' : player.bats === 'L' ? '左' : '右'}打`}
              </span>
            </div>

            {player.primaryPos === 'P' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div className="pawa-stat-grid">
                  <PawapuroRatingTile
                    label="球速"
                    value={player.pitcher.velocity}
                    rankOverride={velocityToRank(player.pitcher.velocity)}
                    displayText={`${player.pitcher.velocity}km`}
                  />
                  <PawapuroRatingTile label="コントロール" value={player.pitcher.control} />
                  <PawapuroRatingTile label="スタミナ" value={player.pitcher.stamina} />
                  <div className="pawa-stat-tile" style={{ justifyContent: 'center', alignItems: 'center' }}>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>適性役割</span>
                    <span style={{ fontWeight: 900, fontSize: '14px', color: 'var(--bg-navy)' }}>
                      {player.pitcherRole === 'CL' ? '抑え' : player.pitcherRole === 'RP' ? '中継ぎ' : '先発'}
                    </span>
                  </div>
                </div>

                <PitchCompass pitches={player.pitcher.pitches} throwsHand={player.throws} />
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '5px 10px',
                    borderRadius: '8px',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  <span style={{ fontWeight: 800, fontSize: '12px', color: 'var(--text-secondary)' }}>弾道</span>
                  <TrajectoryArrow trajectory={player.batter.trajectory} />
                </div>

                <div className="pawa-stat-grid">
                  <PawapuroRatingTile label="ミート" value={player.batter.contact} />
                  <PawapuroRatingTile label="パワー" value={player.batter.power} />
                  <PawapuroRatingTile label="走力" value={player.batter.speed} />
                  <PawapuroRatingTile label="肩力" value={player.batter.arm} />
                  <PawapuroRatingTile label="守備力" value={player.batter.fielding} />
                  <PawapuroRatingTile label="捕球" value={player.batter.catching} />
                  <PawapuroRatingTile label="選球眼" value={player.batter.eye} />
                  <div className="pawa-stat-tile" style={{ justifyContent: 'center' }}>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>サブポジ</span>
                    <span style={{ fontSize: '11px', fontWeight: 800 }}>
                      {Object.keys(player.subPositions).length > 0
                        ? Object.entries(player.subPositions)
                            .map(([pos, prof]) => `${posLabelJa(pos as Player['primaryPos'])}${prof}%`)
                            .join(' ')
                        : 'なし'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Coach / Scout & Front-Office Observation Memo (raw growthType hidden) */}
          <div className="coach-memo-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 900, fontSize: '12px', color: 'var(--bg-navy)' }}>
                📋 {isUserPlayer
                  ? `担当コーチメモ＆フロント所見（コーチLv.${facilityLv}）`
                  : `スカウト＆フロント所見（スカウトLv.${facilityLv}）`}
              </span>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  padding: '2px 6px',
                  borderRadius: '4px',
                  backgroundColor: coachReport.confidenceBg,
                  color: coachReport.confidenceColor,
                }}
              >
                見極め確度：{coachReport.confidenceLabel}
              </span>
            </div>

            {/* 1. 成長・伸びしろ */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginTop: '2px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)' }}>
                  成長・伸びしろ
                </span>
                <span
                  className="memo-tag"
                  style={{ backgroundColor: fullMemo.growthStatusBg, color: fullMemo.growthStatusColor }}
                >
                  {fullMemo.growthStatusTag}
                </span>
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                {fullMemo.growthCeilingMemo} {coachReport.memo}
              </div>
              {coachReport.phaseHint && (
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--accent-blue)' }}>
                  {coachReport.phaseHint}
                </div>
              )}
            </div>

            {/* 2. 起用・トレード評価 */}
            <div className="memo-section-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)' }}>
                  起用・トレード評価
                </span>
                <span
                  className="memo-tag"
                  style={{ backgroundColor: fullMemo.roleBg, color: fullMemo.roleColor }}
                >
                  {fullMemo.roleTag}
                </span>
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                {fullMemo.roleMemo}
              </div>
            </div>

            {/* 3. FA・メジャー動向 */}
            <div className="memo-section-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)' }}>
                  FA・メジャー動向
                </span>
                <span
                  className="memo-tag"
                  style={{ backgroundColor: fullMemo.faOutlook.tagBg, color: fullMemo.faOutlook.tagColor }}
                >
                  {fullMemo.faOutlook.tag}
                </span>
                {fullMemo.faOutlook.mlbTag && (
                  <span
                    className="memo-tag"
                    style={{
                      backgroundColor: fullMemo.faOutlook.mlbTagBg ?? '#EEF2FF',
                      color: fullMemo.faOutlook.mlbTagColor ?? '#3730A3',
                    }}
                  >
                    {fullMemo.faOutlook.mlbTag}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                {fullMemo.faOutlook.memo}
              </div>
              {fullMemo.faOutlook.mlbMemo && (
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', lineHeight: 1.45 }}>
                  🌎 {fullMemo.faOutlook.mlbMemo}
                </div>
              )}
            </div>

            {facilityLv < 5 && (
              <div className="section-sub" style={{ marginTop: '2px' }}>
                ※ 球団経営＞設備投資で「{isUserPlayer ? 'コーチ陣・練習設備' : 'スカウト網'}」を強化すると成長・伸びしろの見極め精度が上がります
              </div>
            )}
          </div>

          {/* Sub-grades & Special Traits */}
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="card-header" style={{ marginBottom: '8px' }}>
              <h3 className="card-title">特殊能力</h3>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '5px', marginBottom: '8px' }}>
              <SubGradePlate label="チャンス" grade={player.traits.chance} />
              <SubGradePlate label="対左" grade={player.traits.vsLeft} />
              <SubGradePlate label="ケガ" grade={player.traits.injuryRes} />
              <SubGradePlate label="回復" grade={player.traits.recovery} />
              {player.primaryPos === 'P' ? (
                <SubGradePlate label="対ピンチ" grade={player.traits.pinch} />
              ) : (
                <SubGradePlate label="盗塁" grade={player.traits.steal} />
              )}
              {player.primaryPos === 'C' ? (
                <SubGradePlate label="捕手リード" grade={player.traits.catcherLead} />
              ) : (
                <SubGradePlate label="精神" grade={player.traits.poise} />
              )}
            </div>

            {player.traits.specials.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                {player.traits.specials.map((sp) => {
                  const info = TRAIT_CATALOG[sp];
                  const isNeg = info?.polarity === 'negative';
                  return (
                    <span
                      key={sp}
                      className={`trait-chip ${isNeg ? 'trait-neg' : 'trait-pos'}`}
                      title={info?.summary}
                    >
                      {sp}
                    </span>
                  );
                })}
              </div>
            ) : (
              <div className="section-sub">青特・赤特なし</div>
            )}
          </div>

          {/* Contract & Training */}
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="card-header" style={{ marginBottom: '6px' }}>
              <h3 className="card-title">契約・育成</h3>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '12px' }}>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>推定年俸：</span>
                <strong className="tabular">{formatSalary(player.contract.salary)}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>契約：</span>
                <strong>
                  {player.contract.isMultiYear
                    ? `${player.contract.totalYears}年契約（残${player.contract.yearsLeft}年）`
                    : '単年契約'}
                </strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>FA資格：</span>
                <strong>
                  {player.isForeign
                    ? '対象外（外国人）'
                    : player.serviceYears >= 8
                      ? '取得済'
                      : `あと${Math.max(1, 8 - player.serviceYears)}年`}
                </strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>一軍出場年数：</span>
                <strong className="tabular">{player.serviceYears}年</strong>
              </div>
            </div>

            {isUserPlayer && onChangeTrainingFocus && (
              <div style={{ marginTop: '10px' }}>
                <label
                  htmlFor="player-training-focus"
                  style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}
                >
                  個人練習方針
                </label>
                <select
                  id="player-training-focus"
                  className="select-field"
                  value={player.trainingFocus}
                  onChange={(e) => onChangeTrainingFocus(player.id, e.target.value as TrainingFocus)}
                >
                  {(player.primaryPos === 'P' ? PITCHER_FOCUSES : BATTER_FOCUSES).map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Season 1軍 & 2軍 & Career Stats */}
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="card-header" style={{ marginBottom: '6px' }}>
              <h3 className="card-title">今季成績・通算成績</h3>
            </div>
            {player.primaryPos === 'P' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                <div>
                  <strong>1軍：</strong>
                  <span className="tabular">
                    {pt.games}登板 {pt.wins}勝{pt.losses}敗 {pt.holds}H {pt.saves}S 防御率{' '}
                    {formatEra(pt.er, pt.outs)} ({formatInnings(pt.outs)}回 / {pt.so}奪三振)
                  </span>
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>
                  <strong>2軍：</strong>
                  <span className="tabular">
                    {formatInnings(fs.outs)}回 防御率 {formatEra(fs.er, fs.outs)} ({fs.wins}勝{fs.losses}敗 / {fs.pSo}奪三振)
                  </span>
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
                  <strong>通算（{player.career.seasons}年）：</strong>
                  <span className="tabular">
                    {player.career.pGames}登板 {player.career.wins}勝{player.career.losses}敗 {player.career.saves}S 防御率{' '}
                    {formatEra(player.career.er, player.career.outs)}
                  </span>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                <div>
                  <strong>1軍：</strong>
                  <span className="tabular">
                    {b.games}試合 打率 {formatAvg(b.hits, b.ab)} ({b.ab}-{b.hits}) {b.hr}本 {b.rbi}打点 {b.sb}盗塁 OPS{' '}
                    {formatOps(b.hits, b.doubles, b.triples, b.hr, b.bb, b.hbp, b.ab, b.sf)}
                  </span>
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>
                  <strong>2軍：</strong>
                  <span className="tabular">
                    {fs.games}試合 打率 {formatAvg(fs.hits, fs.ab)} ({fs.ab}-{fs.hits}) {fs.hr}本 {fs.rbi}打点 {fs.sb}盗塁
                  </span>
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
                  <strong>通算（{player.career.seasons}年）：</strong>
                  <span className="tabular">
                    {player.career.games}試合 打率 {formatAvg(player.career.hits, player.career.ab)} {player.career.hits}安打 {player.career.hr}本 {player.career.rbi}打点 {player.career.sb}盗塁
                  </span>
                </div>
              </div>
            )}

            {(player.career.titles.length > 0 || player.history.length > 0) && (
              <div style={{ marginTop: '8px', borderTop: '1px solid var(--border-color)', paddingTop: '6px' }}>
                {player.career.titles.length > 0 && (
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#B45309', marginBottom: '4px' }}>
                    獲得タイトル：{player.career.titles.join(' / ')}
                  </div>
                )}
                {player.history.slice(-4).map((h, i) => (
                  <div key={i} style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    • {h}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
