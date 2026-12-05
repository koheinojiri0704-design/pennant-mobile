import { useMemo, useState } from 'react';
import { formatSalary } from '../../engine/ratings';
import { analyzeLeagueTeamComparison, type PositionBucketKey } from '../../engine/teamAnalysis';
import type { GameState } from '../../types';
import { AgeBadge, ConditionBadge, InjuryPill, PosPill, StarBadge } from '../common/Badges';
import { PlayerAvatar } from '../common/PlayerAvatar';

interface Props {
  state: GameState;
  onSelectPlayer: (playerId: string) => void;
}

function heatBg(val: number, kind: 'young' | 'prime' | 'mid' | 'vet'): string {
  if (val === 0) return '#F8FAFC';
  if (kind === 'young') return val >= 3 ? '#BAE6FD' : '#E0F2FE';
  if (kind === 'prime') return val >= 3 ? '#A7F3D0' : '#ECFDF5';
  if (kind === 'mid') return val >= 3 ? '#FDE68A' : '#FEF3C7';
  return val >= 2 ? '#FECACA' : '#FEE2E2';
}

export function TeamAnalysisView({ state, onSelectPlayer }: Props) {
  const [selectedTeamId, setSelectedTeamId] = useState<string>(state.userTeamId);
  const [selectedPosKey, setSelectedPosKey] = useState<PositionBucketKey>('SP');

  const team = state.teams[selectedTeamId] ?? state.teams[state.userTeamId];

  const report = useMemo(
    () => analyzeLeagueTeamComparison(state, team.id),
    [state, team.id],
  );
  const analysis = report.roster;

  const activeBucket =
    analysis.buckets.find((b) => b.key === selectedPosKey) ?? analysis.buckets[0];

  const maxBandTotal = Math.max(1, ...analysis.ageBands.map((b) => b.total));
  const avgAgeDelta = Number((analysis.avgAge - report.leagueAvgAge).toFixed(1));
  const coreAgeDelta = Number((analysis.coreAvgAge - report.leagueCoreAvgAge).toFixed(1));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* 1. Team Selector & Summary KPIs */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">戦力・年齢構成分析</h3>
          <span
            className="memo-tag"
            style={{
              background:
                report.overallRank <= 3
                  ? '#FEF3C7'
                  : report.overallRank <= 6
                    ? '#DBEAFE'
                    : '#F1F5F9',
              color:
                report.overallRank <= 3
                  ? '#B45309'
                  : report.overallRank <= 6
                    ? '#1D4ED8'
                    : '#475569',
            }}
          >
            12球団総合 {report.overallRank}位
          </span>
        </div>

        <select
          aria-label="分析する球団を選択"
          className="select-field"
          style={{ marginBottom: '10px' }}
          value={team.id}
          onChange={(e) => setSelectedTeamId(e.target.value)}
        >
          {state.teamOrder.map((tid) => (
            <option key={tid} value={tid}>
              {state.teams[tid].name}
              {tid === state.userTeamId ? '（自球団）' : ''}
            </option>
          ))}
        </select>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '6px',
            background: 'var(--bg-subtle)',
            padding: '8px 6px',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
            textAlign: 'center',
          }}
        >
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>支配下</div>
            <div className="tabular" style={{ fontWeight: 900, fontSize: '14px' }}>
              {analysis.totalCount}人
            </div>
            <div className="tabular" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
              投{analysis.pitcherCount}/野{analysis.batterCount}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>全体平均</div>
            <div className="tabular" style={{ fontWeight: 900, fontSize: '14px' }}>
              {analysis.avgAge}歳
            </div>
            <div
              className="tabular"
              style={{
                fontSize: '10px',
                color: avgAgeDelta <= -0.8 ? '#047857' : avgAgeDelta >= 0.8 ? '#B45309' : 'var(--text-muted)',
              }}
            >
              平均比{avgAgeDelta > 0 ? `+${avgAgeDelta}` : avgAgeDelta}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>主力平均</div>
            <div
              className="tabular"
              style={{
                fontWeight: 900,
                fontSize: '14px',
                color: analysis.coreAvgAge >= 30 ? '#B45309' : 'var(--text-primary)',
              }}
            >
              {analysis.coreAvgAge}歳
            </div>
            <div
              className="tabular"
              style={{
                fontSize: '10px',
                color: coreAgeDelta <= -1 ? '#047857' : coreAgeDelta >= 1 ? '#B91C1C' : 'var(--text-muted)',
              }}
            >
              平均比{coreAgeDelta > 0 ? `+${coreAgeDelta}` : coreAgeDelta}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>平均★</div>
            <div className="tabular" style={{ fontWeight: 900, fontSize: '14px', color: '#D97706' }}>
              ★{analysis.avgStar}
            </div>
            <div className="tabular" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
              総合 {report.overallScore}点
            </div>
          </div>
        </div>
      </div>

      {/* 2. League Comparison: 6 Axes + Strengths & Weaknesses */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: '8px' }}>
          <h3 className="card-title">他球団比較 ＆ 長所・短所</h3>
          <span className="section-sub">黒縦線＝12球団平均</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {report.axes.map((ax) => {
            const fillColor =
              ax.category === 'strength'
                ? '#16A34A'
                : ax.category === 'weakness'
                  ? '#DC2626'
                  : '#2563EB';
            const rankBg =
              ax.category === 'strength'
                ? '#DCFCE7'
                : ax.category === 'weakness'
                  ? '#FEE2E2'
                  : '#F1F5F9';
            const rankFg =
              ax.category === 'strength'
                ? '#166534'
                : ax.category === 'weakness'
                  ? '#B91C1C'
                  : '#475569';
            return (
              <div key={ax.key} className="axis-bar-row">
                <span style={{ fontWeight: 800, color: 'var(--text-secondary)' }}>{ax.label}</span>
                <div className="axis-bar-track">
                  <div
                    className="axis-bar-fill"
                    style={{ width: `${Math.min(100, Math.max(8, ax.score))}%`, background: fillColor }}
                  />
                  <div
                    className="axis-avg-marker"
                    style={{ left: `${Math.min(98, Math.max(2, ax.leagueAvg))}%` }}
                    title={`12球団平均: ${ax.leagueAvg}`}
                  />
                </div>
                <span className="tabular" style={{ textAlign: 'right', fontWeight: 800 }}>
                  {ax.score}
                  <span
                    style={{
                      fontSize: '9px',
                      marginLeft: '2px',
                      color: ax.diff >= 0 ? '#16A34A' : '#DC2626',
                    }}
                  >
                    ({ax.diff >= 0 ? `+${ax.diff.toFixed(0)}` : ax.diff.toFixed(0)})
                  </span>
                </span>
                <span
                  className="memo-tag tabular"
                  style={{ justifyContent: 'center', background: rankBg, color: rankFg }}
                >
                  {ax.rank}位
                </span>
              </div>
            );
          })}
        </div>

        <div className="strength-weakness-grid">
          <div className="sw-box sw-box-strength">
            <div style={{ fontSize: '11px', fontWeight: 900, color: '#065F46' }}>
              長所（他球団に対する強み）
            </div>
            {report.strengths.map((txt, idx) => (
              <div key={idx} style={{ fontSize: '11.5px', fontWeight: 700, color: '#064E3B' }}>
                ・{txt}
              </div>
            ))}
          </div>
          <div className="sw-box sw-box-weakness">
            <div style={{ fontSize: '11px', fontWeight: 900, color: '#991B1B' }}>
              短所（課題・ウィークポイント）
            </div>
            {report.weaknesses.map((txt, idx) => (
              <div key={idx} style={{ fontSize: '11.5px', fontWeight: 700, color: '#7F1D1D' }}>
                ・{txt}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Reinforcement Points, Surplus Positions, & Trade Candidates */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h3 className="card-title">補強ポイント・余剰・トレード候補</h3>
          <span className="section-sub">他球団との層比較</span>
        </div>

        {/* Needs */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#B91C1C' }}>
            補強ポイント（ドラフト・FA・トレード優先）
          </div>
          {report.reinforcementNeeds.length === 0 ? (
            <div className="section-sub">全部門でリーグ平均水準以上の層を確保できています。</div>
          ) : (
            report.reinforcementNeeds.map((item) => (
              <div
                key={item.key}
                className="gm-chip-card"
                style={{
                  borderColor: item.priority === 'high' ? '#FCA5A5' : '#FCD34D',
                  background: item.priority === 'high' ? '#FEF2F2' : '#FFFBEB',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span
                    className="memo-tag"
                    style={{
                      background: item.priority === 'high' ? '#DC2626' : '#D97706',
                      color: '#FFFFFF',
                    }}
                  >
                    {item.tag}
                  </span>
                  <span style={{ fontWeight: 900, fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                    {item.label}
                  </span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-primary)', lineHeight: 1.4 }}>
                  {item.reason}
                </div>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  → {item.route}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Surplus / Congested */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#1D4ED8' }}>
            人員余剰・ポジション渋滞（放出余地あり）
          </div>
          {report.surplusPositions.length === 0 ? (
            <div className="section-sub">現在大きく余剰・渋滞しているポジションはありません。</div>
          ) : (
            report.surplusPositions.map((item) => (
              <div
                key={item.key}
                className="gm-chip-card"
                style={{ borderColor: '#93C5FD', background: '#EFF6FF' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <span className="memo-tag" style={{ background: '#2563EB', color: '#FFFFFF' }}>
                    {item.tag}
                  </span>
                  <span style={{ fontWeight: 900, fontSize: '12px' }}>{item.label}</span>
                </div>
                <div style={{ fontSize: '11px', color: '#1E3A8A' }}>
                  {item.reason}（{item.route}）
                </div>
              </div>
            ))
          )}
        </div>

        {/* Trade Candidates */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 900, color: 'var(--bg-navy)' }}>
            トレード候補ピックアップ（タップで詳細メモへ）
          </div>
          {report.tradeCandidates.length === 0 ? (
            <div className="section-sub">現時点で優先度の高い放出候補は見当たりません。</div>
          ) : (
            report.tradeCandidates.map((tc) => {
              const p = state.players[tc.playerId];
              if (!p) return null;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="player-row"
                  style={{ width: '100%', textAlign: 'left', flexDirection: 'column', alignItems: 'stretch', gap: '4px' }}
                  onClick={() => onSelectPlayer(p.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0, flexWrap: 'wrap' }}>
                      <PlayerAvatar
                        player={p}
                        teamColor={team.color}
                        secondaryColor={team.secondaryColor}
                        size={26}
                      />
                      <PosPill pos={p.primaryPos} />
                      <span style={{ fontWeight: 800, fontSize: '12.5px' }}>{p.name}</span>
                      <AgeBadge age={p.age} />
                      <StarBadge player={p} />
                    </div>
                    <span className="memo-tag" style={{ background: '#FEF3C7', color: '#B45309' }}>
                      {tc.reasonTag}
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {tc.reasonDetail}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 4. Position × Age Heatmap Matrix + Drill-Down */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: '6px' }}>
          <h3 className="card-title">ポジション × 年齢層 マトリクス</h3>
          <span className="section-sub">行タップで選手表示</span>
        </div>

        <table className="analysis-matrix">
          <thead>
            <tr>
              <th>守備</th>
              <th>〜22</th>
              <th>23-28</th>
              <th>29-33</th>
              <th>34〜</th>
              <th>計</th>
              <th>平均</th>
              <th>診断</th>
            </tr>
          </thead>
          <tbody>
            {analysis.buckets.map((b) => {
              const isSelected = b.key === activeBucket.key;
              const statusBg =
                b.status === 'short'
                  ? '#FEE2E2'
                  : b.status === 'aging'
                    ? '#FEF3C7'
                    : b.status === 'surplus'
                      ? '#DBEAFE'
                      : '#ECFDF5';
              const statusColor =
                b.status === 'short'
                  ? '#B91C1C'
                  : b.status === 'aging'
                    ? '#B45309'
                    : b.status === 'surplus'
                      ? '#1D4ED8'
                      : '#047857';

              return (
                <tr
                  key={b.key}
                  className={isSelected ? 'selected-matrix-row' : ''}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedPosKey(b.key)}
                >
                  <td>
                    <span style={{ color: isSelected ? 'var(--accent-blue)' : 'var(--text-primary)' }}>
                      {b.label.replace('投手', '').replace('手', '')}
                    </span>
                  </td>
                  <td>
                    <span className="heat-cell" style={{ background: heatBg(b.young, 'young'), color: b.young === 0 ? '#CBD5E1' : '#0369A1' }}>
                      {b.young}
                    </span>
                  </td>
                  <td>
                    <span className="heat-cell" style={{ background: heatBg(b.prime, 'prime'), color: b.prime === 0 ? '#CBD5E1' : '#047857' }}>
                      {b.prime}
                    </span>
                  </td>
                  <td>
                    <span className="heat-cell" style={{ background: heatBg(b.mid, 'mid'), color: b.mid === 0 ? '#CBD5E1' : '#B45309' }}>
                      {b.mid}
                    </span>
                  </td>
                  <td>
                    <span className="heat-cell" style={{ background: heatBg(b.vet, 'vet'), color: b.vet === 0 ? '#CBD5E1' : '#B91C1C' }}>
                      {b.vet}
                    </span>
                  </td>
                  <td style={{ fontWeight: 900 }}>{b.count}</td>
                  <td>{b.count > 0 ? `${b.avgAge}` : '-'}</td>
                  <td>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '1px 5px',
                        borderRadius: '4px',
                        fontSize: '10px',
                        fontWeight: 800,
                        background: statusBg,
                        color: statusColor,
                      }}
                    >
                      {b.statusLabel}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Selected Position Player Drill-down */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            {activeBucket.label} 一覧（{activeBucket.count}名 / 目安 {activeBucket.minTarget}〜{activeBucket.maxIdeal}名）
          </h3>
          <span className="section-sub">平均 {activeBucket.avgAge}歳</span>
        </div>

        {activeBucket.players.length === 0 ? (
          <div className="section-sub">該当ポジションの選手はいません。</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {activeBucket.players.map((p) => (
              <button
                key={p.id}
                type="button"
                className="player-row"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => onSelectPlayer(p.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                  <PlayerAvatar
                    player={p}
                    teamColor={team.color}
                    secondaryColor={team.secondaryColor}
                    size={30}
                  />
                  <PosPill pos={p.primaryPos} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 800 }}>{p.name}</span>
                      <AgeBadge age={p.age} />
                      <StarBadge player={p} />
                      <ConditionBadge condition={p.condition} />
                      <InjuryPill player={p} />
                    </div>
                    <div className="tabular section-sub">
                      {p.rosterStatus === 'ichigun' ? '1軍' : '2軍'} / {formatSalary(p.contract.salary)}
                    </div>
                  </div>
                </div>
                <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: 800 }}>›</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5. 5-Band Age Distribution Chart */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">年代別 選手層グラフ</h3>
          <span className="section-sub">
            <span style={{ color: '#2563EB', fontWeight: 800 }}>■ 投手</span>{' '}
            <span style={{ color: '#16A34A', fontWeight: 800 }}>■ 野手</span>
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
          {analysis.ageBands.map((band) => {
            const pWidth = (band.pitchers / maxBandTotal) * 100;
            const bWidth = (band.batters / maxBandTotal) * 100;
            return (
              <div key={band.label} className="age-bar-row">
                <span style={{ fontWeight: 800, color: 'var(--text-secondary)' }}>{band.label}</span>
                <div
                  style={{
                    height: '14px',
                    background: '#F1F5F9',
                    borderRadius: '999px',
                    overflow: 'hidden',
                    display: 'flex',
                  }}
                >
                  <div style={{ width: `${pWidth}%`, background: '#3B82F6', height: '100%' }} />
                  <div style={{ width: `${bWidth}%`, background: '#22C55E', height: '100%' }} />
                </div>
                <span className="tabular" style={{ textAlign: 'right', fontWeight: 800 }}>
                  {band.total}人
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
