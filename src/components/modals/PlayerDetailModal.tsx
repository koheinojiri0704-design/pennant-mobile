import { TRAIT_CATALOG } from '../../data/traits';
import {
  calcPlayerOverall,
  conditionLabel,
  formatAvg,
  formatEra,
  formatInnings,
  formatOps,
  formatSalary,
  posLabelJa,
  ratingToRank,
  velocityToRank,
} from '../../engine/ratings';
import type { GameState, Player, SubGrade, TrainingFocus } from '../../types';
import { PosPill, RankBadge, TeamBadge } from '../common/Badges';

interface Props {
  player: Player;
  state: GameState;
  onClose: () => void;
  onChangeTrainingFocus?: (playerId: string, focus: TrainingFocus) => void;
}

function getBarColor(val: number): string {
  if (val >= 90) return '#D97706';
  if (val >= 80) return '#EC4899';
  if (val >= 70) return '#EA580C';
  if (val >= 60) return '#EAB308';
  if (val >= 50) return '#16A34A';
  if (val >= 40) return '#0284C7';
  return '#64748B';
}

function RatingBarRow({ label, value, displayText }: { label: string; value: number; displayText?: string }) {
  const rank = ratingToRank(value);
  return (
    <div className="rating-row">
      <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>{label}</span>
      <RankBadge rank={rank} />
      <div className="rating-bar-bg">
        <div
          className="rating-bar-fill"
          style={{ width: `${Math.min(100, Math.max(5, value))}%`, backgroundColor: getBarColor(value) }}
        />
      </div>
      <span className="tabular" style={{ textAlign: 'right', fontWeight: 800 }}>
        {displayText ?? value}
      </span>
    </div>
  );
}

function SubGradeTile({ label, grade }: { label: string; grade: SubGrade }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '5px 8px',
        borderRadius: '7px',
        background: 'var(--bg-subtle)',
        border: '1px solid var(--border-color)',
        fontSize: '11px',
      }}
    >
      <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>{label}</span>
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
  const isUserPlayer = player.teamId === state.userTeamId;
  const cond = conditionLabel(player.condition);
  const ovr = calcPlayerOverall(player);
  const growthLabel =
    player.growthType === 'early'
      ? '早熟'
      : player.growthType === 'normal'
        ? '普通'
        : player.growthType === 'late'
          ? '晩成'
          : '超晩成';

  const b = player.seasonBatting;
  const pt = player.seasonPitching;
  const fs = player.farmStats;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            {team && <TeamBadge team={team} />}
            <PosPill pos={player.primaryPos} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 900, fontSize: '16px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>{player.name}</span>
                <span className="tabular" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  #{player.uniformNumber}
                </span>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                {player.age}歳 / プロ{player.proYears}年目 / {player.throws}投{player.bats === 'S' ? '両' : player.bats === 'L' ? '左' : '右'}打
                {player.isForeign ? ' / 外国人' : ''}
                {player.awakened ? ' / ★覚醒済' : ''}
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
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: '6px',
              background: 'var(--bg-subtle)',
              padding: '9px',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              textAlign: 'center',
            }}
          >
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>総合力</div>
              <div className="tabular" style={{ fontWeight: 900, fontSize: '15px' }}>{ovr}</div>
            </div>
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>調子</div>
              <div style={{ fontWeight: 800, fontSize: '13px', color: cond.color }}>
                {cond.emoji} {cond.text}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>疲労</div>
              <div
                className="tabular"
                style={{
                  fontWeight: 800,
                  fontSize: '13px',
                  color: player.fatigue >= 65 ? '#DC2626' : 'var(--text-primary)',
                }}
              >
                {player.fatigue}%
              </div>
            </div>
            <div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>所属</div>
              <div style={{ fontWeight: 800, fontSize: '12px' }}>
                {player.rosterStatus === 'ichigun'
                  ? '1軍'
                  : player.rosterStatus === 'nigun'
                    ? '2軍'
                    : player.rosterStatus === 'free_agent'
                      ? 'FA/自由'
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

          {/* Core Ratings */}
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="card-header" style={{ marginBottom: '8px' }}>
              <h3 className="card-title">能力パラメータ</h3>
              <span className="section-sub">成長タイプ: {growthLabel}</span>
            </div>

            {player.primaryPos === 'P' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                <div className="rating-row">
                  <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>球速</span>
                  <RankBadge rank={velocityToRank(player.pitcher.velocity)} />
                  <div className="rating-bar-bg">
                    <div
                      className="rating-bar-fill"
                      style={{
                        width: `${Math.min(100, ((player.pitcher.velocity - 125) / 40) * 100)}%`,
                        backgroundColor: '#DC2626',
                      }}
                    />
                  </div>
                  <span className="tabular" style={{ textAlign: 'right', fontWeight: 800 }}>
                    {player.pitcher.velocity}km
                  </span>
                </div>
                <RatingBarRow label="コントロール" value={player.pitcher.control} />
                <RatingBarRow label="スタミナ" value={player.pitcher.stamina} />

                <div style={{ marginTop: '6px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                    変化球・球種（{player.pitcherRole ?? 'SP'}）
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {player.pitcher.pitches.map((ptc, i) => (
                      <div
                        key={i}
                        style={{
                          padding: '4px 9px',
                          borderRadius: '7px',
                          background: '#EFF6FF',
                          border: '1px solid #BFDBFE',
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#1E3A8A',
                        }}
                      >
                        {ptc.name} <span className="tabular">Lv.{ptc.level}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px', marginBottom: '2px' }}>
                  <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>弾道</span>
                  <span style={{ fontWeight: 900, color: '#D97706' }}>
                    {'↗'.repeat(player.batter.trajectory)} ({player.batter.trajectory})
                  </span>
                </div>
                <RatingBarRow label="ミート" value={player.batter.contact} />
                <RatingBarRow label="パワー" value={player.batter.power} />
                <RatingBarRow label="走力" value={player.batter.speed} />
                <RatingBarRow label="肩力" value={player.batter.arm} />
                <RatingBarRow label="守備力" value={player.batter.fielding} />
                <RatingBarRow label="捕球" value={player.batter.catching} />
                <RatingBarRow label="選球眼" value={player.batter.eye} />

                {Object.keys(player.subPositions).length > 0 && (
                  <div style={{ marginTop: '4px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                    守備適性：
                    {Object.entries(player.subPositions)
                      .map(([pos, prof]) => `${posLabelJa(pos as Player['primaryPos'])}(${prof}%)`)
                      .join(' / ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sub-grades & Special Traits */}
          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="card-header" style={{ marginBottom: '8px' }}>
              <h3 className="card-title">特殊能力</h3>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '5px', marginBottom: '8px' }}>
              <SubGradeTile label="チャンス" grade={player.traits.chance} />
              <SubGradeTile label="対左" grade={player.traits.vsLeft} />
              <SubGradeTile label="ケガ耐性" grade={player.traits.injuryRes} />
              <SubGradeTile label="回復" grade={player.traits.recovery} />
              {player.primaryPos === 'P' ? (
                <SubGradeTile label="対ピンチ" grade={player.traits.pinch} />
              ) : (
                <SubGradeTile label="盗塁" grade={player.traits.steal} />
              )}
              {player.primaryPos === 'C' ? (
                <SubGradeTile label="キャッチャー" grade={player.traits.catcherLead} />
              ) : (
                <SubGradeTile label="精神" grade={player.traits.poise} />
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
              <div className="section-sub">特殊能力（青特・赤特）なし</div>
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
